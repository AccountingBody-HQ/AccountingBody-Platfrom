-- ============================================================================
-- 0068_course_stands_still.sql
-- Date: 28 Dec 2026 (the course system, release B5: a second lock behind the
-- first; the reading of the MB5A job, FINDINGS NZZZZZZZU in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: migration 0067 says that a published course stands still. Its text
-- did; its proof did not. The database let a published course be checked or
-- signed again, which withdrew the sign-off it was published under (the
-- site's own route already refuses both). A row moved INTO a published
-- course from elsewhere passed, and a set deleted in the very moment of a
-- publishing could have passed too.
--
-- What changes:
--   1. A new function, course_proof_stop, with a trigger on course_checks and
--      on course_signoffs: while a course is published no check and no
--      sign-off of it is made, changed, withdrawn or deleted.
--   2. course_set_stop holds the course while it looks at it, and looks at
--      the course a moved row goes to as well.
--   3. course_system_stop looks at the course or lesson a moved row goes to.
-- With this, two sentences of 0067 (its items 4 and 3e) are true as written.
-- What still may change while a course is published, because no visitor reads
-- it: a new draft design, and a source nobody cites.
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the new
-- function and its triggers go, the two changed functions are put back.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regprocedure('public.course_publish(uuid, integer, text)') IS NULL THEN RAISE EXCEPTION 'c68_stop: migration 0067 is not applied (0067 first)'; END IF;
  IF to_regprocedure('public.course_proof_stop()') IS NOT NULL THEN RAISE EXCEPTION 'c68_stop: the function course_proof_stop already exists (already applied)'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_system_stop()'))) IS DISTINCT FROM 'cc86f9c1ba88eae0165ee3e82433bda3' THEN RAISE EXCEPTION 'c68_stop: the function course_system_stop is not the one migration 0067 made'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_set_stop()'))) IS DISTINCT FROM 'dab36a5221e43cd2d3a9fa09e23f9af3' THEN RAISE EXCEPTION 'c68_stop: the function course_set_stop is not the one migration 0067 made'; END IF;
  CREATE TEMP TABLE c68_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_signoffs) AS course_signoffs,
           (SELECT count(*) FROM public.course_checks) AS course_checks,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.question_sets) AS question_sets,
           (SELECT count(*) FROM public.questions) AS questions;
END $$;

-- 1. What a course was published on: its checks and its sign-off.
CREATE FUNCTION public.course_proof_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF EXISTS (SELECT 1 FROM public.courses c WHERE c.published_signoff IS NOT NULL AND c.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END)) THEN
    RAISE EXCEPTION 'a published course keeps the checks and the sign-off it went live with: take it back first' USING ERRCODE = 'CS004';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;
CREATE TRIGGER course_proof_stop BEFORE INSERT OR UPDATE OR DELETE ON public.course_checks FOR EACH ROW EXECUTE FUNCTION public.course_proof_stop();
CREATE TRIGGER course_proof_stop BEFORE INSERT OR UPDATE OR DELETE ON public.course_signoffs FOR EACH ROW EXECUTE FUNCTION public.course_proof_stop();

-- 2. Its assessments, their questions and exhibits.
CREATE OR REPLACE FUNCTION public.course_set_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_courses uuid[];
BEGIN
  -- The course the row belongs to and, when the row is moved, the one it goes to.
  IF TG_TABLE_NAME = 'question_sets' THEN
    v_courses := ARRAY[CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END];
  ELSE
    SELECT array_agg(s.course_id) INTO v_courses FROM public.question_sets s WHERE s.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.set_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.set_id END);
  END IF;
  IF array_length(array_remove(v_courses, NULL), 1) > 0 THEN
    -- The course is held while it is looked at: a publishing in the same moment is waited for, and then seen.
    PERFORM 1 FROM public.courses c WHERE c.id = ANY (v_courses) ORDER BY c.id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.courses c WHERE c.id = ANY (v_courses) AND c.published_signoff IS NOT NULL) THEN
      RAISE EXCEPTION 'an assessment of a published course stands still' USING ERRCODE = 'CS004';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;

-- 3. The course, its chapters, its lessons and their items. Only the two lines that look for the parent of a row differ from 0067.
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
                  WHERE c.published_signoff IS NOT NULL AND l.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.lesson_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.lesson_id END)) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.courses c WHERE c.published_signoff IS NOT NULL AND c.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END)) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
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

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_proof_stop()', 'public.course_set_stop()', 'public.course_system_stop()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

DO $$
DECLARE
  n integer;
  f text;
BEGIN
  SELECT count(*) INTO n FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgenabled = 'O' AND ((g.tgname = 'course_proof_stop' AND g.tgrelid IN ('public.course_checks'::regclass, 'public.course_signoffs'::regclass)) OR g.tgname IN ('course_set_stop', 'course_system_stop'));
  IF n <> 10 THEN RAISE EXCEPTION 'c68_check_failed: % of the ten triggers stand', n; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_proof_stop()', 'public.course_set_stop()', 'public.course_system_stop()'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c68_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c68_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_proof_stop()'::regprocedure)) IS DISTINCT FROM '7258ec5979514483cec850fc2020e994' THEN RAISE EXCEPTION 'c68_check_failed: the function course_proof_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_set_stop()'::regprocedure)) IS DISTINCT FROM '2f447567ad92bae4235a590b3a001d33' THEN RAISE EXCEPTION 'c68_check_failed: the function course_set_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_system_stop()'::regprocedure)) IS DISTINCT FROM '9de23636d0721ec12c2aee10bf0263f2' THEN RAISE EXCEPTION 'c68_check_failed: the function course_system_stop is not as designed'; END IF;
  IF (SELECT (b.courses, b.course_signoffs, b.course_checks, b.articles, b.question_sets, b.questions) IS DISTINCT FROM ((SELECT count(*) FROM public.courses), (SELECT count(*) FROM public.course_signoffs), (SELECT count(*) FROM public.course_checks), (SELECT count(*) FROM public.articles), (SELECT count(*) FROM public.question_sets), (SELECT count(*) FROM public.questions)) FROM c68_before b) THEN RAISE EXCEPTION 'c68_check_failed: a row count changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
