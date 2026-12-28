-- ============================================================================
-- 0067_course_publish.sql
-- Date: 28 Dec 2026 (the course system, release B5: publishing a planned
-- course; adviser study prework/s87/ecosystem/b5/STUDY-B5.md in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: migration 0062 made it impossible to publish a planned course, until
-- the checks and the sign-off exist (0066). They do. A sign-off kept only the
-- numbers of what the checks found, and a check made again replaced the
-- findings the person had read.
--
-- What changes:
--   1. course_signoffs gets the column findings: what each check said that
--      was worth a look, as it stood when the person signed. course_sign
--      writes it, and the numbers kept with it now count the sentences that a
--      check left out or set aside.
--   2. courses gets the column published_signoff. The rule "a planned course
--      is never published" becomes "a planned course is published exactly
--      when it names the sign-off it was published under". No row changes.
--   3. Two new functions: course_publish (refused unless a sign-off is in
--      force for exactly the course as it stands; the lessons' items and the
--      course change in one step) and course_unpublish (the way back).
--   4. A published course stands still: course_system_stop refuses every
--      change of it, its chapters, its lessons and their items, and a new
--      function and trigger refuse a change of its assessments, until it is
--      taken back. course_sign_withdraw refuses the sign-off a published
--      course rests on.
-- The assessments of a course stay "draft": the practice library lists
-- published sets, and a course's sets belong to the course alone.
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the new
-- functions, trigger and columns go, the first rule is made again and the
-- three changed functions are put back. It stops while a planned course is
-- published or a sign-off with findings is kept.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('public.course_signoffs') IS NULL OR to_regclass('public.course_checks') IS NULL THEN RAISE EXCEPTION 'c67_stop: migration 0066 is not applied (0066 first)'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND ((table_name = 'courses' AND column_name = 'published_signoff') OR (table_name = 'course_signoffs' AND column_name = 'findings'));
  IF n <> 0 THEN RAISE EXCEPTION 'c67_stop: a new column already exists (already applied)'; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('course_publish', 'course_unpublish', 'course_set_stop', 'course_findings');
  IF n <> 0 THEN RAISE EXCEPTION 'c67_stop: a new function already exists (% found)', n; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_system_stop()'))) IS DISTINCT FROM '0628f12d974c702d98ce93828d4f3cae' THEN RAISE EXCEPTION 'c67_stop: the function course_system_stop is not the one migration 0062 made'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_sign(uuid, integer, text, text)'))) IS DISTINCT FROM '717ddf766f65aacee437f5b060ad7f03' THEN RAISE EXCEPTION 'c67_stop: the function course_sign is not the one migration 0066 made'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_sign_withdraw(uuid, uuid)'))) IS DISTINCT FROM '6b00b423fac2dacb8a836fcbafbdd81e' THEN RAISE EXCEPTION 'c67_stop: the function course_sign_withdraw is not the one migration 0066 made'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_planned_not_published' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c67_stop: the rule of migration 0062 is not there'; END IF;
  SELECT count(*) INTO n FROM public.courses WHERE kind IS NOT NULL AND status IS NOT DISTINCT FROM 'published';
  IF n <> 0 THEN RAISE EXCEPTION 'c67_stop: % planned courses are published already', n; END IF;
  SELECT count(*) INTO n FROM public.articles WHERE status = 'lesson';
  IF n <> 0 THEN RAISE EXCEPTION 'c67_stop: % lesson items are published already', n; END IF;
  CREATE TEMP TABLE c67_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_signoffs) AS signoffs,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.question_sets) AS sets,
           (SELECT count(*) FROM public.questions) AS questions;
END $$;

-- 1. What the checks found, as the person who signed read it.
ALTER TABLE public.course_signoffs
  ADD COLUMN findings jsonb CONSTRAINT course_signoffs_findings_list CHECK (findings IS NULL OR (jsonb_typeof(findings) = 'array' AND octet_length(findings::text) <= 3000000));

-- 2. The lock, with its key. "Published" and "names its sign-off" are one thing for a planned course; an ordinary course names none.
ALTER TABLE public.courses
  ADD COLUMN published_signoff uuid CONSTRAINT courses_published_signoff_fkey REFERENCES public.course_signoffs(id) ON DELETE RESTRICT;
ALTER TABLE public.courses DROP CONSTRAINT courses_planned_not_published;
ALTER TABLE public.courses
  ADD CONSTRAINT courses_planned_published_signed CHECK (CASE WHEN kind IS NULL THEN published_signoff IS NULL ELSE (status IS NOT DISTINCT FROM 'published') = (published_signoff IS NOT NULL) END);

-- 3a. What each check of the current text says that is worth a look: the sentences not borne out, without a source or wrongly calculated, those left out or set aside, and the review whole.
CREATE FUNCTION public.course_findings(p_course uuid) RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', k.kind, 'key', k.subject_key, 'model', k.model, 'prompt_version', k.prompt_version, 'checked_at', k.checked_at,
           'result', CASE WHEN k.kind = 'academic' THEN k.result ELSE jsonb_build_object(
             'counts', k.result -> 'counts',
             'statements', (SELECT coalesce(jsonb_agg(x.s ORDER BY x.ord), '[]'::jsonb) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(k.result -> 'statements') = 'array' THEN k.result -> 'statements' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(s, ord)
                             WHERE x.s ->> 'verdict' IN ('not-supported', 'no-source', 'calculation-wrong')),
             'missed', coalesce(k.result -> 'missed', '[]'::jsonb), 'aside', coalesce(k.result -> 'aside', '[]'::jsonb)) END)
           ORDER BY q.kind, q.place), '[]'::jsonb)
    FROM public.course_quality_state(p_course) q JOIN public.course_checks k ON k.id = q.check_id WHERE q.state = 'fresh'
$fn$;

-- 3b. The sign-off, with what was found and with the sentences that were left out or set aside.
CREATE OR REPLACE FUNCTION public.course_sign(p_course uuid, p_version integer, p_state text, p_signer text) RETURNS uuid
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
      'missed', coalesce(sum(CASE WHEN jsonb_typeof(k.result -> 'missed') = 'array' THEN jsonb_array_length(k.result -> 'missed') ELSE 0 END) FILTER (WHERE k.kind = 'claims'), 0),
      'aside', coalesce(sum(CASE WHEN jsonb_typeof(k.result -> 'aside') = 'array' THEN jsonb_array_length(k.result -> 'aside') ELSE 0 END) FILTER (WHERE k.kind = 'claims'), 0),
      'lowestScore', max((k.result ->> 'lowest')::integer) FILTER (WHERE k.kind = 'academic'),
      'uncited', (SELECT count(*) FROM public.course_quality_state(p_course) q WHERE q.state = 'uncited'))
    INTO facts FROM public.course_checks k WHERE k.id IN (SELECT q.check_id FROM public.course_quality_state(p_course) q WHERE q.state = 'fresh');
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE course_id = p_course AND withdrawn_at IS NULL;
  INSERT INTO public.course_signoffs (course_id, design_version, signer, state_stamp, summary, findings) VALUES (p_course, p_version, btrim(p_signer), now_state, facts, public.course_findings(p_course)) RETURNING id INTO signed;
  RETURN signed;
END;
$fn$;

-- 3c. The course goes live. p_state is the fingerprint the screen showed: the sign-off in force must speak of exactly this course as it stands now.
CREATE FUNCTION public.course_publish(p_course uuid, p_version integer, p_state text) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  now_state text;
  signed    uuid;
  lessons   integer;
  changed   integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM set_config('ab.course_publish', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' AND c.published_signoff IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course that waits to be published' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  now_state := public.course_state_stamp(p_course);
  IF now_state IS NULL OR p_state IS DISTINCT FROM now_state THEN RAISE EXCEPTION 'the course changed since it was shown' USING ERRCODE = 'CS003'; END IF;
  SELECT s.id INTO signed FROM public.course_signoffs s WHERE s.course_id = p_course AND s.withdrawn_at IS NULL AND s.design_version = p_version AND s.state_stamp = now_state AND s.findings IS NOT NULL;
  IF signed IS NULL THEN RAISE EXCEPTION 'no sign-off is in force for the course as it stands' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) INTO lessons FROM public.course_lessons l WHERE l.course_id = p_course;
  UPDATE public.articles a SET status = 'lesson', published_at = coalesce(a.published_at, now())
    FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
   WHERE l.course_id = p_course AND a.id = la.article_id AND a.status = 'lesson-draft';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF lessons = 0 OR changed <> lessons THEN RAISE EXCEPTION 'a lesson of this course has no text to publish' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET status = 'published', published_signoff = signed, updated_at = now() WHERE id = p_course;
  PERFORM set_config('ab.course_publish', '', true);
END;
$fn$;

-- 3d. The way back: visitors no longer find the course, and it can be changed again. The record of the sign-off stays.
CREATE FUNCTION public.course_unpublish(p_course uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM set_config('ab.course_publish', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' AND c.published_signoff IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a published planned course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.articles a SET status = 'lesson-draft'
    FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
   WHERE l.course_id = p_course AND a.id = la.article_id AND a.status = 'lesson';
  UPDATE public.courses SET status = 'draft', published_signoff = NULL, updated_at = now() WHERE id = p_course;
  PERFORM set_config('ab.course_publish', '', true);
END;
$fn$;

-- 3e. The sign-off a published course rests on is not taken back from under it.
CREATE OR REPLACE FUNCTION public.course_sign_withdraw(p_course uuid, p_signoff uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF EXISTS (SELECT 1 FROM public.courses c WHERE c.id = p_course AND c.published_signoff = p_signoff) THEN RAISE EXCEPTION 'the course is published under this sign-off: take the course back first' USING ERRCODE = 'CS004'; END IF;
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE id = p_signoff AND course_id = p_course AND withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such sign-off is in force' USING ERRCODE = 'CS003'; END IF;
END;
$fn$;

-- 4a. A published course stands still, for the course system's own functions too: only the two functions above set the second mark.
CREATE OR REPLACE FUNCTION public.course_system_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  inside boolean := coalesce(current_setting('ab.course_system', true), '') = 'on';
  planned boolean;
BEGIN
  -- A published course stands still, for the course system's own functions too; only course_publish and course_unpublish set this mark.
  IF coalesce(current_setting('ab.course_publish', true), '') <> 'on' THEN
    IF TG_TABLE_NAME = 'courses' THEN
      IF TG_OP <> 'INSERT' THEN IF OLD.published_signoff IS NOT NULL THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF; END IF;
      IF TG_OP <> 'DELETE' THEN IF NEW.published_signoff IS NOT NULL THEN RAISE EXCEPTION 'a planned course is published by the course system only' USING ERRCODE = 'CS004'; END IF; END IF;
    ELSIF TG_TABLE_NAME = 'articles' THEN
      IF TG_OP <> 'INSERT' THEN IF OLD.status = 'lesson' THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF; END IF;
      IF TG_OP <> 'DELETE' THEN IF NEW.status = 'lesson' THEN RAISE EXCEPTION 'a lesson is published with its course only' USING ERRCODE = 'CS004'; END IF; END IF;
    ELSIF TG_TABLE_NAME = 'course_lesson_articles' THEN
      IF EXISTS (SELECT 1 FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id
                  WHERE c.published_signoff IS NOT NULL AND l.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.lesson_id ELSE OLD.lesson_id END) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.courses c WHERE c.published_signoff IS NOT NULL AND c.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.course_id ELSE OLD.course_id END) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
    END IF;
  END IF;
  -- The course system's own functions set the mark for their transaction and
  -- pass every stop but one: a lesson item is never linked into a course that
  -- is not planned, by anyone.
  IF TG_TABLE_NAME = 'courses' THEN
    IF NOT inside THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is made by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.kind = 'planned' OR NEW.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSE
        IF OLD.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is deleted by the course system only' USING ERRCODE = 'CS001'; END IF;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'articles' THEN
    IF NOT inside THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.status IN ('lesson-draft', 'lesson') THEN RAISE EXCEPTION 'a lesson item is made by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status IN ('lesson-draft', 'lesson') OR NEW.status IN ('lesson-draft', 'lesson') THEN
          RAISE EXCEPTION 'a lesson item is changed by the course system only' USING ERRCODE = 'CS001';
        END IF;
      ELSE
        IF OLD.status IN ('lesson-draft', 'lesson') THEN RAISE EXCEPTION 'a lesson item is deleted by the course system only' USING ERRCODE = 'CS001'; END IF;
        IF EXISTS (SELECT 1 FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
                   JOIN public.courses c ON c.id = l.course_id WHERE la.article_id = OLD.id AND c.kind = 'planned') THEN
          RAISE EXCEPTION 'an article used by a planned course is deleted by the course system only' USING ERRCODE = 'CS001';
        END IF;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'course_lesson_articles' THEN
    IF TG_OP = 'DELETE' THEN
      SELECT c.kind = 'planned' INTO planned FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE l.id = OLD.lesson_id;
      IF coalesce(planned, false) AND NOT inside THEN RAISE EXCEPTION 'a link of a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
    ELSE
      SELECT c.kind = 'planned' INTO planned FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE l.id = NEW.lesson_id;
      IF coalesce(planned, false) AND NOT inside THEN RAISE EXCEPTION 'a link of a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
      IF NOT coalesce(planned, false) AND EXISTS (SELECT 1 FROM public.articles a WHERE a.id = NEW.article_id AND a.status IN ('lesson-draft', 'lesson')) THEN
        RAISE EXCEPTION 'a lesson item is linked into a planned course only' USING ERRCODE = 'CS001';
      END IF;
    END IF;
  ELSE
    -- course_chapters and course_lessons: both hold course_id.
    IF NOT inside THEN
      IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = OLD.course_id AND c.kind = 'planned') THEN
        RAISE EXCEPTION 'a row of a planned course is changed by the course system only' USING ERRCODE = 'CS001';
      END IF;
      IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = NEW.course_id AND c.kind = 'planned') THEN
        RAISE EXCEPTION 'a row of a planned course is changed by the course system only' USING ERRCODE = 'CS001';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;

-- 4b. The same for its assessments, their questions and exhibits.
CREATE FUNCTION public.course_set_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_course uuid;
BEGIN
  IF TG_TABLE_NAME = 'question_sets' THEN
    v_course := CASE WHEN TG_OP = 'INSERT' THEN NEW.course_id ELSE OLD.course_id END;
    IF v_course IS NULL AND TG_OP = 'UPDATE' THEN v_course := NEW.course_id; END IF;
  ELSE
    SELECT s.course_id INTO v_course FROM public.question_sets s WHERE s.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.set_id ELSE OLD.set_id END;
  END IF;
  IF v_course IS NOT NULL AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = v_course AND c.published_signoff IS NOT NULL) THEN
    RAISE EXCEPTION 'an assessment of a published course stands still' USING ERRCODE = 'CS004';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;
CREATE TRIGGER course_set_stop BEFORE INSERT OR UPDATE OR DELETE ON public.question_sets FOR EACH ROW EXECUTE FUNCTION public.course_set_stop();
CREATE TRIGGER course_set_stop BEFORE INSERT OR UPDATE OR DELETE ON public.questions FOR EACH ROW EXECUTE FUNCTION public.course_set_stop();
CREATE TRIGGER course_set_stop BEFORE INSERT OR UPDATE OR DELETE ON public.question_cases FOR EACH ROW EXECUTE FUNCTION public.course_set_stop();

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_findings(uuid)', 'public.course_publish(uuid, integer, text)', 'public.course_unpublish(uuid)', 'public.course_set_stop()', 'public.course_system_stop()', 'public.course_sign(uuid, integer, text, text)', 'public.course_sign_withdraw(uuid, uuid)'] LOOP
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
  SELECT * INTO b FROM c67_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND is_nullable = 'YES' AND ((table_name = 'courses' AND column_name = 'published_signoff' AND data_type = 'uuid') OR (table_name = 'course_signoffs' AND column_name = 'findings' AND data_type = 'jsonb'));
  IF n <> 2 THEN RAISE EXCEPTION 'c67_check_failed: % of the two columns are as designed', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname IN ('courses_planned_published_signed', 'courses_published_signoff_fkey') AND convalidated;
  IF n <> 2 OR EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_planned_not_published') THEN RAISE EXCEPTION 'c67_check_failed: the rules of courses are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgenabled = 'O' AND g.tgname = 'course_set_stop' AND g.tgrelid IN ('public.question_sets'::regclass, 'public.questions'::regclass, 'public.question_cases'::regclass);
  IF n <> 3 THEN RAISE EXCEPTION 'c67_check_failed: % of the three triggers stand', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgenabled = 'O' AND g.tgname = 'course_system_stop';
  IF n <> 5 THEN RAISE EXCEPTION 'c67_check_failed: % of the five triggers of 0062 stand', n; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_findings(uuid)', 'public.course_publish(uuid, integer, text)', 'public.course_unpublish(uuid)', 'public.course_set_stop()', 'public.course_system_stop()', 'public.course_sign(uuid, integer, text, text)', 'public.course_sign_withdraw(uuid, uuid)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c67_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c67_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_findings(uuid)'::regprocedure)) IS DISTINCT FROM 'acaff37baf6326ffa410ff7bef7d5551' THEN RAISE EXCEPTION 'c67_check_failed: the function course_findings is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_publish(uuid, integer, text)'::regprocedure)) IS DISTINCT FROM 'd525902dc59c23f28d2b6b13c9edd4f5' THEN RAISE EXCEPTION 'c67_check_failed: the function course_publish is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_unpublish(uuid)'::regprocedure)) IS DISTINCT FROM 'd971386ddda597fc2c3016ba07e0babf' THEN RAISE EXCEPTION 'c67_check_failed: the function course_unpublish is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_set_stop()'::regprocedure)) IS DISTINCT FROM 'dab36a5221e43cd2d3a9fa09e23f9af3' THEN RAISE EXCEPTION 'c67_check_failed: the function course_set_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_system_stop()'::regprocedure)) IS DISTINCT FROM 'cc86f9c1ba88eae0165ee3e82433bda3' THEN RAISE EXCEPTION 'c67_check_failed: the function course_system_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_sign(uuid, integer, text, text)'::regprocedure)) IS DISTINCT FROM 'f76441927d690c5e8d5e02cadbe5fcbc' THEN RAISE EXCEPTION 'c67_check_failed: the function course_sign is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_sign_withdraw(uuid, uuid)'::regprocedure)) IS DISTINCT FROM '2104216d69517de58ede9956edbb1099' THEN RAISE EXCEPTION 'c67_check_failed: the function course_sign_withdraw is not as designed'; END IF;
  SELECT (SELECT count(*) FROM public.courses) AS courses,
         (SELECT count(*) FROM public.course_signoffs) AS signoffs,
         (SELECT count(*) FROM public.articles) AS articles,
         (SELECT count(*) FROM public.question_sets) AS sets,
         (SELECT count(*) FROM public.questions) AS questions INTO a;
  IF (a.courses, a.signoffs, a.articles, a.sets, a.questions) IS DISTINCT FROM (b.courses, b.signoffs, b.articles, b.sets, b.questions) THEN RAISE EXCEPTION 'c67_check_failed: a row count changed'; END IF;
  SELECT count(*) INTO n FROM public.courses WHERE published_signoff IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c67_check_failed: % courses name a sign-off straight after the migration', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
