-- ============================================================================
-- 0066_course_quality.sql
-- Date: 28 Dec 2026 (the course system, release B4: the quality checks and
-- the sign-off of a planned course are kept; adviser study
-- prework/s87/ecosystem/b4/STUDY-B4.md Parts 8, 10 and 11 in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: before a planned course may be published, each lesson's facts are
-- checked against its kept sources, the whole course is reviewed once, and a
-- named person signs it. Nothing kept any of the three, and nothing could
-- tell whether a check still speaks of the text as it stands now.
--
-- What changes:
--   1. Two new tables, for the site's own role only: course_checks (the
--      newest claims check of each lesson and the newest academic review of
--      each course) and course_signoffs (who signed a course, when, and the
--      fingerprint of what was signed). No row of either is made here.
--   2. The index that lets one making of a kind run for a course is made
--      again with the kind course-check beside the three it has.
--   3. Seven new functions: course_lesson_stamp and course_review_stamp (the
--      fingerprint of what a check reads, as it stands now),
--      course_quality_state (every check the course needs, and whether the
--      kept one is of the text as it stands), course_state_stamp (one
--      fingerprint of all of that), course_check_store (a check
--      kept and its making's record closed in one step, refused when the
--      text changed meanwhile), course_sign (refused unless every check is
--      of the current text and every assessment is made) and
--      course_sign_withdraw.
--   4. course_requests counts the checks' requests too; course_plan_delete
--      also deletes a course's checks and sign-offs; course_assessment_store
--      refuses a set whose lesson was written again while the set was made
--      (only when the caller says when it read the lessons).
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the new
-- functions, tables and index go, the making index of 0065 is made again and
-- the three changed functions are put back. It stops when a sign-off exists.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  t text;
BEGIN
  IF to_regprocedure('public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'c66_stop: migration 0065 is not applied (0065 first)';
  END IF;
  FOREACH t IN ARRAY ARRAY['courses', 'course_plans', 'course_designs', 'course_lessons', 'course_lesson_articles', 'articles', 'content_sources', 'content_source_uses', 'question_sets', 'questions', 'question_cases', 'production_jobs'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c66_stop: the table % is not there', t; END IF;
  END LOOP;
  IF to_regclass('public.course_checks') IS NOT NULL OR to_regclass('public.course_signoffs') IS NOT NULL THEN RAISE EXCEPTION 'c66_stop: a new table already exists (already applied)'; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('course_lesson_stamp', 'course_review_stamp', 'course_quality_state', 'course_state_stamp', 'course_check_store', 'course_sign', 'course_sign_withdraw');
  IF n <> 0 THEN RAISE EXCEPTION 'c66_stop: a new function already exists (% found)', n; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)'))) IS DISTINCT FROM '4105b32347d719fe962b158faae03f55' THEN
    RAISE EXCEPTION 'c66_stop: the function course_assessment_store is not the one migration 0065 made';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_requests(uuid)'))) IS DISTINCT FROM '01def48be60eb2d64020df2079edfc54' THEN
    RAISE EXCEPTION 'c66_stop: the function course_requests is not the one migration 0065 made';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_plan_delete(uuid)'))) IS DISTINCT FROM 'a142f12ec413cbcb743bb24bc11f326b' THEN
    RAISE EXCEPTION 'c66_stop: the function course_plan_delete is not the one migration 0062 made';
  END IF;
  IF (SELECT count(*) FROM pg_index i WHERE i.indexrelid = to_regclass('public.production_jobs_one_course_making') AND i.indisvalid AND i.indisunique AND i.indnatts = 2 AND pg_get_expr(i.indpred, i.indrelid) LIKE '%course-assessment%') <> 1 THEN
    RAISE EXCEPTION 'c66_stop: the making index is not the one migration 0065 made';
  END IF;
  SELECT count(*) INTO n FROM public.production_jobs WHERE kind = 'course-check';
  IF n <> 0 THEN RAISE EXCEPTION 'c66_stop: % records of a check exist before the checks do', n; END IF;
  CREATE TEMP TABLE c66_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.question_sets) AS sets,
           (SELECT count(*) FROM public.questions) AS questions,
           (SELECT count(*) FROM public.content_sources) AS sources,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash;
END $$;

-- 1. The records. One row a check: the newest replaces the one before it (what an earlier one cost stays in its making's record).
CREATE TABLE public.course_checks (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      uuid        NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  design_version integer     NOT NULL,
  kind           text        NOT NULL CONSTRAINT course_checks_kind_known CHECK (kind IN ('claims', 'academic')),
  subject_key    text        NOT NULL,
  stamp          text        NOT NULL CONSTRAINT course_checks_stamp_format CHECK (stamp ~ '^[0-9a-f]{32}$'),
  prompt_id      text        NOT NULL CONSTRAINT course_checks_prompt_id_format CHECK (prompt_id ~ '^[0-9a-f]{16}$'),
  prompt_version text        NOT NULL CONSTRAINT course_checks_prompt_version_length CHECK (char_length(prompt_version) BETWEEN 1 AND 200),
  model          text        NOT NULL CONSTRAINT course_checks_model_length CHECK (char_length(model) BETWEEN 1 AND 100),
  result         jsonb       NOT NULL CONSTRAINT course_checks_result_object CHECK (jsonb_typeof(result) = 'object' AND octet_length(result::text) <= 500000),
  checked_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_checks_subject_of_kind CHECK (CASE WHEN kind = 'academic' THEN subject_key = 'course' ELSE subject_key ~ '^l[1-9][0-9]?$' END),
  CONSTRAINT course_checks_one_a_subject UNIQUE (course_id, kind, subject_key),
  CONSTRAINT course_checks_design_fkey FOREIGN KEY (course_id, design_version) REFERENCES public.course_designs(course_id, version) ON DELETE RESTRICT
);

-- Who signed a course. The name is typed by the person who signs and is kept on purpose: it is the record of who answers for the course.
CREATE TABLE public.course_signoffs (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      uuid        NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  design_version integer     NOT NULL,
  signer         text        NOT NULL CONSTRAINT course_signoffs_signer_length CHECK (char_length(btrim(signer)) BETWEEN 2 AND 120 AND signer = btrim(signer)),
  state_stamp    text        NOT NULL CONSTRAINT course_signoffs_stamp_format CHECK (state_stamp ~ '^[0-9a-f]{32}$'),
  summary        jsonb       NOT NULL CONSTRAINT course_signoffs_summary_object CHECK (jsonb_typeof(summary) = 'object' AND octet_length(summary::text) <= 20000),
  signed_at      timestamptz NOT NULL DEFAULT now(),
  withdrawn_at   timestamptz,
  CONSTRAINT course_signoffs_design_fkey FOREIGN KEY (course_id, design_version) REFERENCES public.course_designs(course_id, version) ON DELETE RESTRICT
);
-- One sign-off in force a course: signing again withdraws the one before it.
CREATE UNIQUE INDEX course_signoffs_one_in_force ON public.course_signoffs (course_id) WHERE withdrawn_at IS NULL;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['course_checks', 'course_signoffs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- 2. One RUNNING making of each kind for a course: the index of 0065 with the checks' kind beside the others.
DROP INDEX public.production_jobs_one_course_making;
CREATE UNIQUE INDEX production_jobs_one_course_making ON public.production_jobs (subject_id, kind) WHERE kind IN ('course-lesson', 'course-design', 'course-assessment', 'course-check') AND subject_kind = 'course' AND state = 'running';

-- 3a. What a claims check of one lesson reads, as it stands now: the lesson's title and blocks, and each source it cites with its passage. NULL when the lesson is not written.
CREATE FUNCTION public.course_lesson_stamp(p_course uuid, p_key text) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT md5(jsonb_build_array(a.title, a.content_blocks, (
           SELECT coalesce(jsonb_agg(jsonb_build_array(u.used_for, s.id, s.title, s.publisher, s.read_on, s.passage) ORDER BY u.used_for, s.id), '[]'::jsonb)
             FROM public.content_source_uses u JOIN public.content_sources s ON s.id = u.source_id WHERE u.article_id = a.id))::text)
    FROM public.course_lessons l
    JOIN public.course_lesson_articles la ON la.lesson_id = l.id
    JOIN public.articles a ON a.id = la.article_id
   WHERE l.course_id = p_course AND l.lesson_key = p_key
   ORDER BY la.article_order
   LIMIT 1
$fn$;

-- 3b. What an academic review reads, as it stands now: the course's title and brief, the approved design, every lesson's text and every assessment's questions. NULL while a lesson of the design is not written.
CREATE FUNCTION public.course_review_stamp(p_course uuid) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'lessons') = 'array'
              AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(d.design -> 'courseDesign' -> 'lessons') AS x(l)
                              WHERE NOT EXISTS (SELECT 1 FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id WHERE cl.course_id = c.id AND cl.lesson_key = x.l ->> 'id'))
         THEN md5(jsonb_build_array(c.title, (SELECT p.brief FROM public.course_plans p WHERE p.course_id = c.id), d.version, d.design -> 'courseDesign',
           (SELECT jsonb_agg(jsonb_build_array(cl.lesson_key, a.title, a.content_blocks) ORDER BY cl.lesson_key, la.article_order)
              FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.articles a ON a.id = la.article_id WHERE cl.course_id = c.id),
           (SELECT coalesce(jsonb_agg(jsonb_build_array(s.item_key, s.title,
                     (SELECT coalesce(jsonb_agg(jsonb_build_array(k.case_id, k.title, k.exhibit_html) ORDER BY k.case_id), '[]'::jsonb) FROM public.question_cases k WHERE k.set_id = s.id),
                     (SELECT coalesce(jsonb_agg(jsonb_build_array(q.question_order, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_index, q.explanation, q.writing_model_answer, q.writing_explanation, q.lesson_key, q.outcome_key) ORDER BY q.question_order, q.id), '[]'::jsonb) FROM public.questions q WHERE q.set_id = s.id)
                   ) ORDER BY s.item_key), '[]'::jsonb)
              FROM public.question_sets s WHERE s.course_id = c.id AND s.design_version = d.version))::text) END
    FROM public.courses c JOIN public.course_designs d ON d.course_id = c.id AND d.state = 'approved'
   WHERE c.id = p_course AND c.kind = 'planned'
$fn$;

-- 3c. Everything the sign-off of a course rests on, one row each, in order: every lesson of the approved design (kind claims), every assessment item (kind item), the course itself (kind academic).
--     state: 'missing' (the lesson or the item is not made), 'uncited' (a written lesson that cites no source: nothing to check it against), 'unchecked', 'old' (the kept check is of an earlier text), 'fresh' or, for an item, 'made'.
CREATE FUNCTION public.course_quality_state(p_course uuid) RETURNS TABLE (kind text, key text, place integer, state text, stamp text, check_id uuid)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  WITH d AS (
    SELECT dd.course_id, dd.version, dd.design -> 'courseDesign' AS design FROM public.course_designs dd JOIN public.courses c ON c.id = dd.course_id
     WHERE dd.course_id = p_course AND dd.state = 'approved' AND c.kind = 'planned'
  ), lessons AS (
    SELECT x.l ->> 'id' AS key, x.ord::integer AS place, public.course_lesson_stamp(p_course, x.l ->> 'id') AS stamp,
           EXISTS (SELECT 1 FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.content_source_uses u ON u.article_id = la.article_id
                    WHERE cl.course_id = p_course AND cl.lesson_key = x.l ->> 'id') AS cites
      FROM d, jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'lessons') = 'array' THEN d.design -> 'lessons' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(l, ord)
  ), review AS (
    SELECT public.course_review_stamp(p_course) AS stamp FROM d
  )
  SELECT * FROM (
    SELECT 'claims'::text AS kind, l.key, l.place, CASE WHEN l.stamp IS NULL THEN 'missing' WHEN NOT l.cites THEN 'uncited' WHEN k.id IS NULL THEN 'unchecked' WHEN k.stamp <> l.stamp THEN 'old' ELSE 'fresh' END AS state, l.stamp, k.id AS check_id
      FROM lessons l LEFT JOIN public.course_checks k ON k.course_id = p_course AND k.kind = 'claims' AND k.subject_key = l.key
    UNION ALL
    SELECT 'item', x.a ->> 'id', x.ord::integer, CASE WHEN EXISTS (SELECT 1 FROM public.question_sets s WHERE s.course_id = p_course AND s.design_version = d.version AND s.item_key = x.a ->> 'id') THEN 'made' ELSE 'missing' END, NULL, NULL
      FROM d, jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'assessment') = 'array' THEN d.design -> 'assessment' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(a, ord)
    UNION ALL
    SELECT 'academic', 'course', 1, CASE WHEN r.stamp IS NULL THEN 'missing' WHEN k.id IS NULL THEN 'unchecked' WHEN k.stamp <> r.stamp THEN 'old' ELSE 'fresh' END, r.stamp, k.id
      FROM review r LEFT JOIN public.course_checks k ON k.course_id = p_course AND k.kind = 'academic' AND k.subject_key = 'course'
  ) z
  ORDER BY CASE z.kind WHEN 'claims' THEN 1 WHEN 'item' THEN 2 ELSE 3 END, z.place
$fn$;

-- 3d. ONE fingerprint of everything a sign-off rests on: each text, and which check of it stands since when. It changes when a text changes and when a check is made again.
CREATE FUNCTION public.course_state_stamp(p_course uuid) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT md5(jsonb_agg(jsonb_build_array(q.kind, q.key, q.state, q.stamp, k.id, extract(epoch FROM k.checked_at)) ORDER BY q.kind, q.place, q.key)::text)
    FROM public.course_quality_state(p_course) q LEFT JOIN public.course_checks k ON k.id = q.check_id
$fn$;

-- 3e. A check is kept (it replaces the one before it) and its making's record is closed, in one transaction. p_stamp is the fingerprint the caller read BEFORE it built the prompt: a text changed since is refused.
CREATE FUNCTION public.course_check_store(p_course uuid, p_version integer, p_kind text, p_key text, p_stamp text, p_check jsonb, p_job uuid, p_claim text, p_steps jsonb) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  now_stamp text;
  kept      uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  IF p_kind = 'claims' THEN
    SELECT q.stamp INTO now_stamp FROM public.course_quality_state(p_course) q WHERE q.kind = 'claims' AND q.key = p_key AND q.state NOT IN ('missing', 'uncited');
  ELSIF p_kind = 'academic' AND p_key = 'course' THEN
    now_stamp := public.course_review_stamp(p_course);
  END IF;
  IF now_stamp IS NULL THEN RAISE EXCEPTION 'there is nothing of that name to check' USING ERRCODE = 'CS003'; END IF;
  IF p_stamp IS DISTINCT FROM now_stamp THEN RAISE EXCEPTION 'the text was changed while it was checked' USING ERRCODE = 'CS003'; END IF;
  IF jsonb_typeof(p_check) IS DISTINCT FROM 'object' OR jsonb_typeof(p_check -> 'result') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'not a check' USING ERRCODE = 'CS003'; END IF;
  INSERT INTO public.course_checks (course_id, design_version, kind, subject_key, stamp, prompt_id, prompt_version, model, result)
    VALUES (p_course, p_version, p_kind, p_key, now_stamp, p_check ->> 'prompt_id', p_check ->> 'prompt_version', p_check ->> 'model', p_check -> 'result')
    ON CONFLICT ON CONSTRAINT course_checks_one_a_subject DO UPDATE SET design_version = EXCLUDED.design_version, stamp = EXCLUDED.stamp, prompt_id = EXCLUDED.prompt_id,
      prompt_version = EXCLUDED.prompt_version, model = EXCLUDED.model, result = EXCLUDED.result, checked_at = now()
    RETURNING id INTO kept;
  UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, steps = p_steps
    WHERE id = p_job AND kind = 'course-check' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  RETURN kept;
END;
$fn$;

-- 3f. The sign-off. Refused unless every lesson is written, every lesson that cites a source has a check of its current text, every assessment item is made and the review is of the course as it stands.
--     p_state is the fingerprint the screen showed the person: a course that changed since is refused. What the checks found does not refuse: the person signing has read it and answers for it; the counts are kept with the name.
CREATE FUNCTION public.course_sign(p_course uuid, p_version integer, p_state text, p_signer text) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  waiting   integer;
  now_state text;
  facts     jsonb;
  signed    uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) FILTER (WHERE q.state NOT IN ('fresh', 'uncited', 'made')) INTO waiting FROM public.course_quality_state(p_course) q;
  now_state := public.course_state_stamp(p_course);
  IF waiting <> 0 OR now_state IS NULL THEN RAISE EXCEPTION 'a check of this course is missing or of an earlier text' USING ERRCODE = 'CS003'; END IF;
  IF p_state IS DISTINCT FROM now_state THEN RAISE EXCEPTION 'the course changed since it was shown' USING ERRCODE = 'CS003'; END IF;
  IF char_length(btrim(coalesce(p_signer, ''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'the sign-off needs a name' USING ERRCODE = 'CS003'; END IF;
  SELECT jsonb_build_object(
      'notSupported', coalesce(sum((k.result -> 'counts' ->> 'not-supported')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'noSource', coalesce(sum((k.result -> 'counts' ->> 'no-source')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'calculationWrong', coalesce(sum((k.result -> 'counts' ->> 'calculation-wrong')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'lowestScore', max((k.result ->> 'lowest')::integer) FILTER (WHERE k.kind = 'academic'),
      'uncited', (SELECT count(*) FROM public.course_quality_state(p_course) q WHERE q.state = 'uncited'))
    INTO facts FROM public.course_checks k WHERE k.id IN (SELECT q.check_id FROM public.course_quality_state(p_course) q WHERE q.state = 'fresh');
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE course_id = p_course AND withdrawn_at IS NULL;
  INSERT INTO public.course_signoffs (course_id, design_version, signer, state_stamp, summary) VALUES (p_course, p_version, btrim(p_signer), now_state, facts) RETURNING id INTO signed;
  RETURN signed;
END;
$fn$;

-- 3g. The sign-off in force is taken back; the record of it stays.
CREATE FUNCTION public.course_sign_withdraw(p_course uuid, p_signoff uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE id = p_signoff AND course_id = p_course AND withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such sign-off is in force' USING ERRCODE = 'CS003'; END IF;
END;
$fn$;

-- 4a. The count of a course's AI requests, with the checks' kind beside the others.
CREATE OR REPLACE FUNCTION public.course_requests(p_course uuid) RETURNS TABLE (kind text, version integer, prompt text, makings bigint, requests bigint, failed bigint, unread bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT j.kind,
         CASE WHEN j.kind <> 'course-design' AND jsonb_typeof(j.steps -> 0 -> 'version') = 'number' AND (j.steps -> 0 ->> 'version') ~ '^[0-9]{1,3}$' THEN (j.steps -> 0 ->> 'version')::integer END,
         CASE WHEN j.kind = 'course-design' THEN j.steps -> 0 ->> 'promptSha' END,
         count(*),
         coalesce(sum(CASE WHEN jsonb_typeof(j.steps -> 0 -> 'requests') = 'number' AND (j.steps -> 0 ->> 'requests') ~ '^[0-9]{1,9}$' THEN (j.steps -> 0 ->> 'requests')::bigint ELSE 0 END), 0)::bigint,
         coalesce(sum(CASE WHEN jsonb_typeof(j.steps -> 0 -> 'failed') = 'number' AND (j.steps -> 0 ->> 'failed') ~ '^[0-9]{1,9}$' THEN (j.steps -> 0 ->> 'failed')::bigint ELSE 0 END), 0)::bigint,
         count(*) FILTER (WHERE (jsonb_typeof(j.steps -> 0 -> 'requests') = 'number' AND (j.steps -> 0 ->> 'requests') ~ '^[0-9]{1,9}$') IS NOT TRUE)
    FROM public.production_jobs j
   WHERE j.subject_kind = 'course' AND j.subject_id = p_course AND j.kind IN ('course-lesson', 'course-design', 'course-assessment', 'course-check')
   GROUP BY 1, 2, 3
   ORDER BY 1, 2, 3
$fn$;

-- 4b. A planned course that holds no lesson is deleted with its checks and its sign-offs.
CREATE OR REPLACE FUNCTION public.course_plan_delete(p_course uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  -- A planned course that already holds chapters or lessons is taken apart by
  -- the release that makes them, not here.
  IF EXISTS (SELECT 1 FROM public.course_chapters ch WHERE ch.course_id = p_course)
     OR EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.course_id = p_course) THEN
    RAISE EXCEPTION 'the planned course holds lessons' USING ERRCODE = 'CS003';
  END IF;
  DELETE FROM public.course_sources WHERE course_id = p_course;
  DELETE FROM public.content_sources s
    WHERE NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM public.content_source_uses u WHERE u.source_id = s.id);
  DELETE FROM public.course_signoffs WHERE course_id = p_course;
  DELETE FROM public.course_checks WHERE course_id = p_course;
  DELETE FROM public.course_designs WHERE course_id = p_course;
  DELETE FROM public.course_plans WHERE course_id = p_course;
  DELETE FROM public.content_family_links WHERE item_kind = 'course' AND item_id = p_course;
  DELETE FROM public.production_jobs WHERE subject_kind = 'course' AND subject_id = p_course;
  DELETE FROM public.courses WHERE id = p_course;
END;
$fn$;

-- 4c. An assessment set is refused when a lesson it is set on was written again after the caller read it (p_set.lessons_at says when; without it nothing changes).
CREATE OR REPLACE FUNCTION public.course_assessment_store(p_course uuid, p_version integer, p_key text, p_set jsonb, p_case jsonb, p_questions jsonb, p_job uuid, p_claim text, p_steps jsonb) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  course   public.courses%ROWTYPE;
  design   jsonb;
  item     jsonb;
  v_kind   text;
  qtype    text;
  proven   text[];       -- the outcomes the item proves
  n        integer;
  missing  integer;
  v_set    uuid;
  q        jsonb;
  place    integer := 0;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  SELECT * INTO course FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT d.design -> 'courseDesign' INTO design FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  IF jsonb_typeof(design -> 'assessment') IS DISTINCT FROM 'array' OR jsonb_typeof(design -> 'lessons') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the approved design cannot be read' USING ERRCODE = 'CS003';
  END IF;
  SELECT x.a INTO item FROM jsonb_array_elements(design -> 'assessment') AS x(a) WHERE x.a ->> 'id' = p_key;
  IF item IS NULL OR coalesce(p_key, '') !~ '^a[1-9][0-9]?$' OR jsonb_typeof(item -> 'outcomes') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'not an assessment item of the approved design' USING ERRCODE = 'CS003';
  END IF;
  v_kind := item ->> 'kind';
  qtype := CASE v_kind WHEN 'quiz' THEN 'multiple-choice' WHEN 'case' THEN 'scenario' WHEN 'exercise' THEN 'writing' END;
  IF qtype IS NULL THEN RAISE EXCEPTION 'the item has no kind this function knows' USING ERRCODE = 'CS003'; END IF;
  proven := ARRAY(SELECT jsonb_array_elements_text(item -> 'outcomes'));

  -- Every lesson of the design that serves an outcome of the item is WRITTEN: an item is set on lessons, never on the plan alone.
  SELECT count(*) INTO missing FROM jsonb_array_elements(design -> 'lessons') AS x(l)
    WHERE jsonb_typeof(x.l -> 'outcomes') = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(x.l -> 'outcomes') AS o(id) WHERE o.id = ANY (proven))
      AND NOT EXISTS (SELECT 1 FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id WHERE cl.course_id = p_course AND cl.lesson_key = x.l ->> 'id');
  IF missing <> 0 THEN RAISE EXCEPTION 'a lesson that serves this item is not written yet' USING ERRCODE = 'CS003'; END IF;
  -- The caller says when the newest of those lessons was written as it read them: one written again since is a text the item was not set on.
  IF jsonb_typeof(p_set) = 'object' AND p_set ? 'lessons_at' AND EXISTS (
       SELECT 1 FROM jsonb_array_elements(design -> 'lessons') AS x(l) JOIN public.course_lessons cl ON cl.course_id = p_course AND cl.lesson_key = x.l ->> 'id'
         JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.articles a ON a.id = la.article_id
        WHERE jsonb_typeof(x.l -> 'outcomes') = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(x.l -> 'outcomes') AS o(id) WHERE o.id = ANY (proven))
          AND a.updated_at > (p_set ->> 'lessons_at')::timestamptz) THEN
    RAISE EXCEPTION 'a lesson was written again while the item was made' USING ERRCODE = 'CS003';
  END IF;

  IF jsonb_typeof(p_set) IS DISTINCT FROM 'object' OR coalesce(btrim(p_set ->> 'title'), '') = '' OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'not an assessment set' USING ERRCODE = 'CS003';
  END IF;
  n := jsonb_array_length(p_questions);
  IF n < 1 OR n > 20 THEN RAISE EXCEPTION 'not an assessment set' USING ERRCODE = 'CS003'; END IF;
  IF (v_kind = 'case') <> (jsonb_typeof(p_case) IS NOT DISTINCT FROM 'object') THEN RAISE EXCEPTION 'a case has one exhibit, and only a case has one' USING ERRCODE = 'CS003'; END IF;
  IF v_kind = 'case' AND (p_case ->> 'caseId' IS DISTINCT FROM 'c1' OR coalesce(btrim(p_case ->> 'title'), '') = '' OR coalesce(p_case ->> 'exhibit_html', '') = '') THEN
    RAISE EXCEPTION 'not a case exhibit' USING ERRCODE = 'CS003';
  END IF;
  -- Each question is of the item's type, tests a WRITTEN lesson that serves its outcome, and proves an outcome of the item.
  FOR q IN SELECT x.q FROM jsonb_array_elements(p_questions) AS x(q) LOOP
    IF jsonb_typeof(q) IS DISTINCT FROM 'object' OR q ->> 'type' IS DISTINCT FROM qtype OR coalesce(btrim(q ->> 'questionText'), '') = ''
       OR NOT (coalesce(q ->> 'outcome', '') = ANY (proven))
       OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(design -> 'lessons') AS x(l)
                      WHERE x.l ->> 'id' = q ->> 'lesson' AND jsonb_typeof(x.l -> 'outcomes') = 'array' AND (x.l -> 'outcomes') ? (q ->> 'outcome'))
       OR (q ->> 'caseId') IS DISTINCT FROM (CASE WHEN v_kind = 'case' THEN 'c1' END) THEN
      RAISE EXCEPTION 'a question does not belong to this item' USING ERRCODE = 'CS003';
    END IF;
    IF v_kind = 'exercise' THEN
      IF jsonb_typeof(q -> 'options') IS DISTINCT FROM 'array' OR jsonb_array_length(q -> 'options') <> 0 OR jsonb_typeof(q -> 'correctIndex') IS DISTINCT FROM 'null'
         OR coalesce(q ->> 'writingModelAnswer', '') = '' OR coalesce(q ->> 'writingExplanation', '') = '' THEN
        RAISE EXCEPTION 'not a written question' USING ERRCODE = 'CS003';
      END IF;
    ELSIF jsonb_typeof(q -> 'options') IS DISTINCT FROM 'array' OR jsonb_array_length(q -> 'options') <> 4 OR jsonb_typeof(q -> 'correctIndex') IS DISTINCT FROM 'number'
       OR (q ->> 'correctIndex') !~ '^[0-3]$' OR coalesce(q ->> 'explanation', '') = '' THEN
      RAISE EXCEPTION 'not a question with four options' USING ERRCODE = 'CS003';
    END IF;
  END LOOP;
  -- Every outcome the item proves is tested by a question.
  IF EXISTS (SELECT 1 FROM unnest(proven) AS o(id) WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_questions) AS x(q) WHERE x.q ->> 'outcome' = o.id)) THEN
    RAISE EXCEPTION 'an outcome of the item is not tested' USING ERRCODE = 'CS003';
  END IF;

  SELECT s.id INTO v_set FROM public.question_sets s WHERE s.course_id = p_course AND s.design_version = p_version AND s.item_key = p_key FOR UPDATE;
  IF v_set IS NOT NULL THEN
    -- The item's set is made again: only while it is a draft that no explainer hangs on. Its questions and its case are replaced whole.
    IF NOT EXISTS (SELECT 1 FROM public.question_sets s WHERE s.id = v_set AND s.status = 'draft') OR EXISTS (SELECT 1 FROM public.question_explainers e WHERE e.set_id = v_set) THEN
      RAISE EXCEPTION 'the written set is not a draft that can be replaced' USING ERRCODE = 'CS003';
    END IF;
    DELETE FROM public.questions x WHERE x.set_id = v_set;
    DELETE FROM public.question_cases x WHERE x.set_id = v_set;
    UPDATE public.question_sets s SET
        title = btrim(p_set ->> 'title'), excerpt = p_set ->> 'excerpt', difficulty = p_set ->> 'difficulty', topic = p_set ->> 'topic', question_type = qtype,
        prompt_id = p_set ->> 'prompt_id', prompt_version = p_set ->> 'prompt_version', model = p_set ->> 'model', quality_score = (p_set ->> 'quality_score')::smallint,
        updated_at = now()
      WHERE s.id = v_set;
  ELSE
    INSERT INTO public.question_sets (title, slug, excerpt, difficulty, topic, question_type, show_on_sites, canonical_owner, platform, status, published_at,
                                      article_slug, content_id, prompt_id, prompt_version, model, quality_score, course_id, design_version, item_key, updated_at)
      VALUES (btrim(p_set ->> 'title'), 'assessment-' || course.slug || '-v' || p_version || '-' || p_key, p_set ->> 'excerpt', p_set ->> 'difficulty', p_set ->> 'topic', qtype,
              coalesce(course.show_on_sites, ARRAY['ab']), coalesce(course.canonical_owner, 'accountingbody'), coalesce(course.platform, 'ab'), 'draft', NULL,
              NULL, NULL, p_set ->> 'prompt_id', p_set ->> 'prompt_version', p_set ->> 'model', (p_set ->> 'quality_score')::smallint, p_course, p_version, p_key, now())
      RETURNING id INTO v_set;
  END IF;

  IF v_kind = 'case' THEN
    INSERT INTO public.question_cases (set_id, case_id, title, exhibit_html) VALUES (v_set, 'c1', btrim(p_case ->> 'title'), p_case ->> 'exhibit_html');
  END IF;
  FOR q IN SELECT x.q FROM jsonb_array_elements(p_questions) WITH ORDINALITY AS x(q, ord) ORDER BY x.ord LOOP
    place := place + 1;
    INSERT INTO public.questions (set_id, question_order, type, question_text, option_a, option_b, option_c, option_d, correct_index, explanation,
                                  writing_model_answer, writing_explanation, case_id, primary_topic, difficulty, time_target_minutes, points, lesson_key, outcome_key)
      VALUES (v_set, place, qtype, q ->> 'questionText', q -> 'options' ->> 0, q -> 'options' ->> 1, q -> 'options' ->> 2, q -> 'options' ->> 3,
              (q ->> 'correctIndex')::integer, q ->> 'explanation', q ->> 'writingModelAnswer', q ->> 'writingExplanation', q ->> 'caseId', q ->> 'primaryTopic', q ->> 'difficulty',
              (q ->> 'timeTargetMinutes')::numeric::integer, (q ->> 'points')::numeric::integer, q ->> 'lesson', q ->> 'outcome');
  END LOOP;

  -- The making's record is closed under the claim the caller holds. What the answers cost was added when each was paid (job_cost_add).
  UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, steps = p_steps
    WHERE id = p_job AND kind = 'course-assessment' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN v_set;
END;
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_lesson_stamp(uuid, text)', 'public.course_review_stamp(uuid)', 'public.course_quality_state(uuid)', 'public.course_state_stamp(uuid)', 'public.course_check_store(uuid, integer, text, text, text, jsonb, uuid, text, jsonb)', 'public.course_sign(uuid, integer, text, text)', 'public.course_sign_withdraw(uuid, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

DO $$
DECLARE
  n integer;
  f text;
  t text;
  b record;
  a record;
BEGIN
  SELECT * INTO b FROM c66_before;
  FOREACH t IN ARRAY ARRAY['course_checks', 'course_signoffs'] LOOP
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || t)::regclass) THEN RAISE EXCEPTION 'c66_check_failed: row security is off on %', t; END IF;
    SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename = t;
    IF n <> 0 THEN RAISE EXCEPTION 'c66_check_failed: % holds a policy', t; END IF;
    SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) x WHERE c.oid = ('public.' || t)::regclass AND (x.grantee = 0 OR x.grantee::regrole::text IN ('anon', 'authenticated'));
    IF n <> 0 THEN RAISE EXCEPTION 'c66_check_failed: a browser role holds % rights on %', n, t; END IF;
    IF NOT (has_table_privilege('service_role', 'public.' || t, 'SELECT') AND has_table_privilege('service_role', 'public.' || t, 'INSERT') AND has_table_privilege('service_role', 'public.' || t, 'UPDATE') AND has_table_privilege('service_role', 'public.' || t, 'DELETE')) THEN
      RAISE EXCEPTION 'c66_check_failed: the site''s role lacks a data right on %', t;
    END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c66_check_failed: % holds rows straight after the migration', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM pg_constraint c WHERE c.conrelid IN ('public.course_checks'::regclass, 'public.course_signoffs'::regclass) AND c.contype = 'f' AND c.confdeltype = 'r';
  IF n <> 4 THEN RAISE EXCEPTION 'c66_check_failed: % of the four ties restrict a delete', n; END IF;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid = 'public.course_signoffs_one_in_force'::regclass AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c66_check_failed: the index of one sign-off in force is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid = 'public.production_jobs_one_course_making'::regclass AND i.indisvalid AND i.indisunique AND i.indnatts = 2 AND pg_get_expr(i.indpred, i.indrelid) LIKE '%course-check%' AND pg_get_expr(i.indpred, i.indrelid) LIKE '%course-assessment%';
  IF n <> 1 THEN RAISE EXCEPTION 'c66_check_failed: the making index is not as designed'; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_lesson_stamp(uuid, text)', 'public.course_review_stamp(uuid)', 'public.course_quality_state(uuid)', 'public.course_state_stamp(uuid)', 'public.course_check_store(uuid, integer, text, text, text, jsonb, uuid, text, jsonb)', 'public.course_sign(uuid, integer, text, text)', 'public.course_sign_withdraw(uuid, uuid)', 'public.course_requests(uuid)', 'public.course_plan_delete(uuid)', 'public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c66_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c66_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_stamp(uuid, text)'::regprocedure)) IS DISTINCT FROM 'e17776d1035c1f81218e6dbfb33c4ab2' THEN RAISE EXCEPTION 'c66_check_failed: the function course_lesson_stamp is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_review_stamp(uuid)'::regprocedure)) IS DISTINCT FROM '3ff2c424f422f85192cb27875ea6f707' THEN RAISE EXCEPTION 'c66_check_failed: the function course_review_stamp is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_quality_state(uuid)'::regprocedure)) IS DISTINCT FROM '87844f5e473d2289ac0041e35cab54ed' THEN RAISE EXCEPTION 'c66_check_failed: the function course_quality_state is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_state_stamp(uuid)'::regprocedure)) IS DISTINCT FROM '7c7a1999f837bfd5e3af18d49cebb903' THEN RAISE EXCEPTION 'c66_check_failed: the function course_state_stamp is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_check_store(uuid, integer, text, text, text, jsonb, uuid, text, jsonb)'::regprocedure)) IS DISTINCT FROM '9a65188aa772b614f18eff3e5fa7e650' THEN RAISE EXCEPTION 'c66_check_failed: the function course_check_store is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_sign(uuid, integer, text, text)'::regprocedure)) IS DISTINCT FROM '717ddf766f65aacee437f5b060ad7f03' THEN RAISE EXCEPTION 'c66_check_failed: the function course_sign is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_sign_withdraw(uuid, uuid)'::regprocedure)) IS DISTINCT FROM '6b00b423fac2dacb8a836fcbafbdd81e' THEN RAISE EXCEPTION 'c66_check_failed: the function course_sign_withdraw is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_requests(uuid)'::regprocedure)) IS DISTINCT FROM 'd969020c29eb4c138b4a44525ced2f06' THEN RAISE EXCEPTION 'c66_check_failed: the function course_requests is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_plan_delete(uuid)'::regprocedure)) IS DISTINCT FROM '9819d66b0596a9d499993e0accd9f4dc' THEN RAISE EXCEPTION 'c66_check_failed: the function course_plan_delete is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)'::regprocedure)) IS DISTINCT FROM '2ae424b4e7b674b2ffc9633beec09135' THEN RAISE EXCEPTION 'c66_check_failed: the function course_assessment_store is not as designed'; END IF;
  SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.question_sets) AS sets,
           (SELECT count(*) FROM public.questions) AS questions,
           (SELECT count(*) FROM public.content_sources) AS sources,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash INTO a;
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'c66_check_failed: a row count or a record of a making changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
