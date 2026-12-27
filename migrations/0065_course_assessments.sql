-- ============================================================================
-- 0065_course_assessments.sql
-- Date: 27 Dec 2026 (the course system, release B3b: the assessments of a
-- planned course are kept as question sets tied to their course; adviser
-- study prework/s87/ecosystem/b3b/STUDY-B3B.md Part 6 in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: an assessment item of an approved course design (a quiz, a case, an
-- exercise) is made as a question set. A set could be tied to a note only;
-- nothing said which course, design version and item a set belongs to, which
-- lesson and outcome a question tests, or stopped two makings of one
-- course's assessments at the same moment.
--
-- What changes:
--   1. question_sets: three new columns (course_id, design_version, item_key),
--      empty for every existing row; their rules and two ties that RESTRICT a
--      delete; one set an item and design version; a rule on status (draft or
--      published: every existing row is published).
--   2. questions: two new columns (lesson_key, outcome_key), empty for every
--      existing row, and their rules.
--   3. The index that lets one making of a kind run for a course is made
--      again with the kind course-assessment beside the two it has.
--   4. Three new functions: course_assessment_store (a set, its questions and
--      its case saved and the making's record closed in one step),
--      course_requests (the count of a course's AI requests) and
--      course_lesson_store with eight parameters (the cost is no longer
--      passed: it is added by job_cost_add when it is paid). The
--      nine-parameter course_lesson_store of migration 0064 stays for the
--      code that is live until this release is merged; a later migration
--      drops it with course_lesson_save.
--   5. course_design_keep refuses a cost that is no cost (below 0, above
--      1,000,000,000 or missing), as its sister functions do.
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the new
-- functions, columns, rules and index go, the making index of 0064 is made
-- again and course_design_keep of migrations/0064 is put back. It stops when
-- a set tied to a course exists.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  t text;
BEGIN
  IF to_regclass('public.production_jobs_one_course_making') IS NULL OR to_regprocedure('public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)') IS NULL THEN
    RAISE EXCEPTION 'c65_stop: migration 0064 is not applied (0064 first)';
  END IF;
  FOREACH t IN ARRAY ARRAY['question_sets', 'questions', 'question_cases', 'question_explainers', 'courses', 'course_designs', 'course_lessons', 'course_lesson_articles'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c65_stop: the table % is not there', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND ((table_name = 'question_sets' AND column_name IN ('course_id', 'design_version', 'item_key')) OR (table_name = 'questions' AND column_name IN ('lesson_key', 'outcome_key')));
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: % of the new columns already exist (already applied)', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('course_assessment_store', 'course_requests');
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: a new function already exists (% found)', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'course_lesson_store';
  IF n <> 1 THEN RAISE EXCEPTION 'c65_stop: course_lesson_store exists % times, expected once', n; END IF;
  IF to_regclass('public.question_sets_one_course_item') IS NOT NULL THEN RAISE EXCEPTION 'c65_stop: the index question_sets_one_course_item already exists'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)'))) IS DISTINCT FROM '44b8d4d22cc1c49aec0937a92240cc34' THEN
    RAISE EXCEPTION 'c65_stop: the function course_design_keep is not the one migration 0064 made (0064 first, or already applied)';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'))) IS DISTINCT FROM '7fa0a1ba34962c60233bbea87446e856' THEN
    RAISE EXCEPTION 'c65_stop: the function course_lesson_store is not the one migration 0064 made';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.job_cost_add(uuid, bigint)'))) IS DISTINCT FROM '2d7437e65246983c7e5acd0be57262b7' THEN
    RAISE EXCEPTION 'c65_stop: the function job_cost_add is not the one migration 0063 made';
  END IF;
  IF (SELECT count(*) FROM pg_index i WHERE i.indexrelid = 'public.production_jobs_one_course_making'::regclass AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL AND i.indnatts = 2) <> 1 THEN
    RAISE EXCEPTION 'c65_stop: the making index is not the one migration 0064 made';
  END IF;
  SELECT count(*) INTO n FROM public.question_sets WHERE status IS NOT NULL AND status NOT IN ('draft', 'published');
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: % question sets hold a status that is neither draft nor published: the rule cannot be made', n; END IF;
  SELECT (SELECT count(*) FROM (SELECT subject_id, kind FROM public.production_jobs WHERE kind IN ('course-lesson', 'course-design', 'course-assessment') AND subject_kind = 'course' AND state = 'running' GROUP BY subject_id, kind HAVING count(*) > 1) x) INTO n;
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: % courses hold two running records of one kind of making: the index cannot be made', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('question_sets', 'questions', 'question_cases', 'production_jobs');
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: % policies on the question tables or production_jobs, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('question_sets', 'questions', 'question_cases', 'production_jobs') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c65_stop: a browser role holds % rights on the question tables or production_jobs', n; END IF;
  FOREACH t IN ARRAY ARRAY['question_sets', 'questions', 'question_cases'] LOOP
    IF NOT (has_table_privilege('service_role', 'public.' || t, 'SELECT') AND has_table_privilege('service_role', 'public.' || t, 'INSERT') AND has_table_privilege('service_role', 'public.' || t, 'UPDATE') AND has_table_privilege('service_role', 'public.' || t, 'DELETE')) THEN
      RAISE EXCEPTION 'c65_stop: the site''s role lacks a data right on %', t;
    END IF;
  END LOOP;
  CREATE TEMP TABLE c65_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.question_sets) AS sets,
           (SELECT coalesce(sum(hashtext(to_jsonb(s)::text)::bigint), 0) FROM public.question_sets s) AS sets_hash,
           (SELECT count(*) FROM public.questions) AS questions,
           (SELECT coalesce(sum(hashtext(to_jsonb(q)::text)::bigint), 0) FROM public.questions q) AS questions_hash,
           (SELECT count(*) FROM public.question_cases) AS cases,
           (SELECT count(*) FROM public.question_explainers) AS explainers,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash,
           (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.articles) AS articles;
END $$;

-- 1. A question set may belong to ONE item of ONE version of a course's design. The three columns are empty for every set that is tied to a note.
ALTER TABLE public.question_sets
  ADD COLUMN course_id uuid,
  ADD COLUMN design_version integer,
  ADD COLUMN item_key text,
  ADD CONSTRAINT question_sets_status_value CHECK (status IN ('draft', 'published')),
  ADD CONSTRAINT question_sets_course_tie_whole CHECK ((course_id IS NULL) = (design_version IS NULL) AND (course_id IS NULL) = (item_key IS NULL)),
  ADD CONSTRAINT question_sets_design_version_range CHECK (design_version IS NULL OR design_version BETWEEN 1 AND 500),
  ADD CONSTRAINT question_sets_item_key_format CHECK (item_key IS NULL OR item_key ~ '^a[1-9][0-9]?$'),
  ADD CONSTRAINT question_sets_course_set_no_note CHECK (course_id IS NULL OR article_slug IS NULL),
  ADD CONSTRAINT question_sets_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT,
  ADD CONSTRAINT question_sets_course_design_fkey FOREIGN KEY (course_id, design_version) REFERENCES public.course_designs(course_id, version) ON DELETE RESTRICT;
CREATE UNIQUE INDEX question_sets_one_course_item ON public.question_sets (course_id, design_version, item_key) WHERE course_id IS NOT NULL;

-- 2. A question of a course's set keeps the lesson it tests and the outcome it proves (the chapter tests and the final assessment are drawn by them).
ALTER TABLE public.questions
  ADD COLUMN lesson_key text,
  ADD COLUMN outcome_key text,
  ADD CONSTRAINT questions_course_tie_whole CHECK ((lesson_key IS NULL) = (outcome_key IS NULL)),
  ADD CONSTRAINT questions_lesson_key_format CHECK (lesson_key IS NULL OR lesson_key ~ '^l[1-9][0-9]?$'),
  ADD CONSTRAINT questions_outcome_key_format CHECK (outcome_key IS NULL OR outcome_key ~ '^o[1-9][0-9]?$');

-- 3. One RUNNING making of each kind for a course: the index of 0064 with the assessments' kind beside the lesson's and the design's.
DROP INDEX public.production_jobs_one_course_making;
CREATE UNIQUE INDEX production_jobs_one_course_making ON public.production_jobs (subject_id, kind) WHERE kind IN ('course-lesson', 'course-design', 'course-assessment') AND subject_kind = 'course' AND state = 'running';

-- 4a. An assessment item is saved as ONE draft question set with its questions and its case, and its making's record is closed, in one transaction.
CREATE FUNCTION public.course_assessment_store(p_course uuid, p_version integer, p_key text, p_set jsonb, p_case jsonb, p_questions jsonb, p_job uuid, p_claim text, p_steps jsonb) RETURNS uuid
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

-- 4b. The AI requests of a course's makings, counted by the database: one row for each kind and for each design version (a lesson's or an
--     assessment's making) or prompt text (a design's making). A record whose numbers cannot be read counts as a making with no request and is said.
CREATE FUNCTION public.course_requests(p_course uuid) RETURNS TABLE (kind text, version integer, prompt text, makings bigint, requests bigint, failed bigint, unread bigint)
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
   WHERE j.subject_kind = 'course' AND j.subject_id = p_course AND j.kind IN ('course-lesson', 'course-design', 'course-assessment')
   GROUP BY 1, 2, 3
   ORDER BY 1, 2, 3
$fn$;

-- 4c. A lesson is saved as by course_lesson_store of migration 0064, without the cost parameter (a cost is added by job_cost_add when it is paid).
CREATE FUNCTION public.course_lesson_store(p_course uuid, p_version integer, p_key text, p_item jsonb, p_cited jsonb, p_job uuid, p_claim text, p_steps jsonb) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  course   public.courses%ROWTYPE;
  design   jsonb;
  lessons  jsonb;
  n        integer;      -- the place of p_key in the design, from 1
  total    integer;
  written  integer;      -- how many lessons of the course are written (they are the first ones, in order)
  les      record;
  ch       record;
  chapter  uuid;
  place    integer;
  v_base   text;
  v_slug   text;
  row_id   uuid;
  item     uuid;
  cite     jsonb;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  SELECT * INTO course FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT d.design -> 'courseDesign' INTO design FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  lessons := design -> 'lessons';
  IF jsonb_typeof(lessons) IS DISTINCT FROM 'array' OR jsonb_typeof(design -> 'chapters') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the approved design cannot be read' USING ERRCODE = 'CS003';
  END IF;
  total := jsonb_array_length(lessons);
  SELECT x.ord INTO n FROM jsonb_array_elements(lessons) WITH ORDINALITY AS x(l, ord) WHERE x.l ->> 'id' = p_key;
  IF n IS NULL OR p_key IS DISTINCT FROM 'l' || n THEN RAISE EXCEPTION 'not a lesson of the approved design' USING ERRCODE = 'CS003'; END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' OR coalesce(btrim(p_item ->> 'title'), '') = '' OR coalesce(p_item ->> 'content', '') = ''
     OR jsonb_typeof(p_item -> 'content_blocks') IS DISTINCT FROM 'object' OR jsonb_typeof(coalesce(p_cited, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'not a lesson item' USING ERRCODE = 'CS003';
  END IF;

  -- The first lesson makes the course's chapters and lesson rows, exactly as the approved design plans them.
  IF NOT EXISTS (SELECT 1 FROM public.course_chapters c WHERE c.course_id = p_course) THEN
    IF EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.course_id = p_course) THEN RAISE EXCEPTION 'the course holds lessons without chapters' USING ERRCODE = 'CS003'; END IF;
    -- A lesson's address is unique over ALL courses: one first lesson at a time picks addresses (the lock ends with the transaction).
    PERFORM pg_advisory_xact_lock(hashtext('public.course_lessons.slug'));
    FOR ch IN SELECT x.c ->> 'id' AS id, x.c ->> 'title' AS title, x.ord FROM jsonb_array_elements(design -> 'chapters') WITH ORDINALITY AS x(c, ord) ORDER BY x.ord LOOP
      INSERT INTO public.course_chapters (course_id, chapter_title, chapter_order) VALUES (p_course, ch.title, ch.ord) RETURNING id INTO chapter;
      place := 0;
      FOR les IN SELECT x.l ->> 'id' AS key, x.l ->> 'title' AS title FROM jsonb_array_elements(lessons) WITH ORDINALITY AS x(l, ord) WHERE x.l ->> 'chapter' = ch.id ORDER BY x.ord LOOP
        place := place + 1;
        -- The lesson's own address: from its title; the course's address is put before it when that one is taken.
        v_base := left(btrim(regexp_replace(lower(les.title), '[^a-z0-9]+', '-', 'g'), '-'), 80);
        v_slug := v_base;
        IF v_slug = '' OR EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.slug = v_slug) THEN v_slug := btrim(course.slug || '-' || v_base, '-'); END IF;
        IF EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.slug = v_slug) THEN v_slug := btrim(course.slug || '-' || les.key || '-' || v_base, '-'); END IF;
        INSERT INTO public.course_lessons (chapter_id, course_id, title, slug, lesson_order, lesson_key) VALUES (chapter, p_course, les.title, v_slug, place, les.key);
      END LOOP;
    END LOOP;
    IF (SELECT count(*) FROM public.course_lessons l WHERE l.course_id = p_course AND l.lesson_key IS NOT NULL) <> total THEN
      RAISE EXCEPTION 'the approved design names a chapter that is not there' USING ERRCODE = 'CS003';
    END IF;
  END IF;

  SELECT l.id INTO row_id FROM public.course_lessons l WHERE l.course_id = p_course AND l.lesson_key = p_key;
  IF row_id IS NULL THEN RAISE EXCEPTION 'the course has no row for that lesson' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) INTO written FROM public.course_lessons l WHERE l.course_id = p_course AND EXISTS (SELECT 1 FROM public.course_lesson_articles la WHERE la.lesson_id = l.id);
  -- In order: the next lesson, or the last written one again.
  IF n <> written + 1 AND NOT (n = written AND written > 0) THEN RAISE EXCEPTION 'lessons are written in order' USING ERRCODE = 'CS003'; END IF;

  IF n = written THEN
    SELECT la.article_id INTO item FROM public.course_lesson_articles la WHERE la.lesson_id = row_id;
    UPDATE public.articles a SET
        title = btrim(p_item ->> 'title'), content = p_item ->> 'content', excerpt = p_item ->> 'excerpt', content_blocks = p_item -> 'content_blocks',
        read_time = (p_item ->> 'read_time')::integer, ai_summary = p_item ->> 'ai_summary',
        ai_key_terms = CASE WHEN jsonb_typeof(p_item -> 'ai_key_terms') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(p_item -> 'ai_key_terms')) ELSE NULL END,
        blueprint = p_item ->> 'blueprint', prompt_id = p_item ->> 'prompt_id', prompt_version = p_item ->> 'prompt_version', model = p_item ->> 'model',
        quality_score = (p_item ->> 'quality_score')::smallint, valid_as_at = (p_item ->> 'valid_as_at')::date, difficulty = p_item ->> 'difficulty',
        updated_at = now()
      WHERE a.id = item AND a.status = 'lesson-draft';
    IF NOT FOUND THEN RAISE EXCEPTION 'the written lesson is not a draft' USING ERRCODE = 'CS003'; END IF;
    DELETE FROM public.content_source_uses u WHERE u.article_id = item;
  ELSE
    INSERT INTO public.articles (title, slug, content, excerpt, category, category_title, status, content_type, content_id, ai_searchable, published_at,
                                 show_on_sites, platform, canonical_owner, content_blocks, read_time, ai_summary, ai_key_terms,
                                 blueprint, prompt_id, prompt_version, model, quality_score, valid_as_at, difficulty)
      VALUES (btrim(p_item ->> 'title'), 'lesson-' || course.slug || '-' || p_key, p_item ->> 'content', p_item ->> 'excerpt', 'course-lesson', 'Course lesson',
              'lesson-draft', 'course-lesson', NULL, false, NULL,
              coalesce(course.show_on_sites, ARRAY['ab']), coalesce(course.platform, 'ab'), coalesce(course.canonical_owner, 'accountingbody'),
              p_item -> 'content_blocks', (p_item ->> 'read_time')::integer, p_item ->> 'ai_summary',
              CASE WHEN jsonb_typeof(p_item -> 'ai_key_terms') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(p_item -> 'ai_key_terms')) ELSE NULL END,
              p_item ->> 'blueprint', p_item ->> 'prompt_id', p_item ->> 'prompt_version', p_item ->> 'model',
              (p_item ->> 'quality_score')::smallint, (p_item ->> 'valid_as_at')::date, p_item ->> 'difficulty')
      RETURNING id INTO item;
    INSERT INTO public.course_lesson_articles (lesson_id, article_id, article_order) VALUES (row_id, item, 1);
  END IF;

  -- What the lesson cites: each source is one the course keeps; its mark ("s1") is kept with the use (D-B3-8).
  FOR cite IN SELECT x.c FROM jsonb_array_elements(coalesce(p_cited, '[]'::jsonb)) AS x(c) LOOP
    IF coalesce(cite ->> 'mark', '') !~ '^s[1-9][0-9]?$' OR NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.course_id = p_course AND cs.source_id::text = lower(cite ->> 'source')) THEN
      RAISE EXCEPTION 'a cited source is not kept for this course' USING ERRCODE = 'CS003';
    END IF;
    INSERT INTO public.content_source_uses (source_id, article_id, used_for) VALUES ((cite ->> 'source')::uuid, item, cite ->> 'mark');
  END LOOP;

  IF p_job IS NOT NULL THEN
    UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, steps = p_steps
      WHERE id = p_job AND kind = 'course-lesson' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
    IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN item;
END;
$fn$;

-- 5. A design kept together with its making's record: as migration 0064 made it, and a cost that is no cost is refused.
CREATE OR REPLACE FUNCTION public.course_design_keep(p_course uuid, p_design jsonb, p_job uuid, p_claim text, p_steps jsonb, p_cost bigint) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  next_version integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  IF p_cost IS NULL OR p_cost < 0 OR p_cost > 1000000000 THEN RAISE EXCEPTION 'not a cost' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT coalesce(max(d.version), 0) + 1 INTO next_version FROM public.course_designs d WHERE d.course_id = p_course;
  -- The record is closed under the claim the caller holds; it keeps the version this design becomes.
  UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, cost_micros = cost_micros + p_cost,
      steps = CASE WHEN jsonb_typeof(p_steps -> 0) = 'object' THEN jsonb_set(p_steps, '{0,version}', to_jsonb(next_version)) ELSE p_steps END
    WHERE id = p_job AND kind = 'course-design' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'draft';
  INSERT INTO public.course_designs (course_id, version, state, design) VALUES (p_course, next_version, 'draft', p_design);
  RETURN next_version;
END;
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)', 'public.course_requests(uuid)', 'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

DO $$
DECLARE
  n integer;
  f text;
  b record;
  a record;
BEGIN
  SELECT * INTO b FROM c65_before;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid = 'public.production_jobs_one_course_making'::regclass AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL AND i.indnatts = 2
    AND pg_get_expr(i.indpred, i.indrelid) LIKE '%course-assessment%';
  IF n <> 1 THEN RAISE EXCEPTION 'c65_check_failed: the making index is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid = 'public.question_sets_one_course_item'::regclass AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL AND i.indnatts = 3;
  IF n <> 1 THEN RAISE EXCEPTION 'c65_check_failed: the index of one set an item is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_constraint c WHERE c.conrelid IN ('public.question_sets'::regclass, 'public.questions'::regclass) AND c.convalidated AND c.conname IN (
    'question_sets_status_value', 'question_sets_course_tie_whole', 'question_sets_design_version_range', 'question_sets_item_key_format', 'question_sets_course_set_no_note', 'question_sets_course_id_fkey',
    'question_sets_course_design_fkey', 'questions_course_tie_whole', 'questions_lesson_key_format', 'questions_outcome_key_format');
  IF n <> 10 THEN RAISE EXCEPTION 'c65_check_failed: % of the ten new rules are in force, expected 10', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint c WHERE c.conrelid = 'public.question_sets'::regclass AND c.contype = 'f' AND c.confdeltype = 'r' AND c.conname IN ('question_sets_course_id_fkey', 'question_sets_course_design_fkey');
  IF n <> 2 THEN RAISE EXCEPTION 'c65_check_failed: the two ties of a set to its course do not RESTRICT a delete'; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)', 'public.course_requests(uuid)',
                           'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb)', 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)',
                           'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c65_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c65_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_assessment_store(uuid, integer, text, jsonb, jsonb, jsonb, uuid, text, jsonb)'::regprocedure)) IS DISTINCT FROM '4105b32347d719fe962b158faae03f55' THEN RAISE EXCEPTION 'c65_check_failed: the function course_assessment_store is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_requests(uuid)'::regprocedure)) IS DISTINCT FROM '01def48be60eb2d64020df2079edfc54' THEN RAISE EXCEPTION 'c65_check_failed: the function course_requests is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb)'::regprocedure)) IS DISTINCT FROM '7d14707bc89cbea01d7dd209560bfcac' THEN RAISE EXCEPTION 'c65_check_failed: the eight-parameter course_lesson_store is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM 'bf6a70b533a729b8af304e2de5df0a83' THEN RAISE EXCEPTION 'c65_check_failed: the function course_design_keep is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '7fa0a1ba34962c60233bbea87446e856' THEN RAISE EXCEPTION 'c65_check_failed: the nine-parameter course_lesson_store changed'; END IF;
  -- No row changed: the same counts, and the same rows once the new (empty) columns are left out.
  SELECT (SELECT count(*) FROM public.question_sets) AS sets,
           (SELECT coalesce(sum(hashtext((to_jsonb(s) - 'course_id' - 'design_version' - 'item_key')::text)::bigint), 0) FROM public.question_sets s) AS sets_hash,
           (SELECT count(*) FROM public.questions) AS questions,
           (SELECT coalesce(sum(hashtext((to_jsonb(q) - 'lesson_key' - 'outcome_key')::text)::bigint), 0) FROM public.questions q) AS questions_hash,
           (SELECT count(*) FROM public.question_cases) AS cases,
           (SELECT count(*) FROM public.question_explainers) AS explainers,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash,
           (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.articles) AS articles INTO a;
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'c65_check_failed: a row of a question table, a record of a making or a row count changed'; END IF;
  SELECT count(*) INTO n FROM public.question_sets WHERE course_id IS NOT NULL OR design_version IS NOT NULL OR item_key IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c65_check_failed: % sets hold a course tie straight after the migration', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
