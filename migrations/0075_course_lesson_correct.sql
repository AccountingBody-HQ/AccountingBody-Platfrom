-- ============================================================================
-- 0075_course_lesson_correct.sql
-- Date: 29 Dec 2026 (the course system, release CS5: a sentence of a written
-- lesson can be put right by a person; FINDINGS NZZZZZZZZZF in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: the check of a lesson's facts names the sentences to put right, and
-- there was no way to put them right but to take every later lesson away and
-- to write the lesson again.
--
-- What changes: ONE new function, course_lesson_correct. It puts a corrected
-- text in the place of a written lesson's text, when the text it was
-- corrected from is still the one that is kept, and only while the lesson is
-- a draft (a published course stands still: migrations 0067 and 0068).
-- Nothing else of the lesson changes: not its title, its place, its sources
-- or its address. The kept check of the lesson, the review of the course and
-- a sign-off are of the earlier text from then on (the fingerprints of
-- migration 0066 say so by themselves), so a corrected course is checked and
-- signed again before it can be published.
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the new
-- function goes.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regprocedure('public.course_proof_stop()') IS NULL OR to_regprocedure('public.course_lesson_stamp(uuid, text)') IS NULL THEN RAISE EXCEPTION 'c75_stop: migrations 0066 and 0068 are not applied (they come first)'; END IF;
  IF to_regprocedure('public.course_lesson_correct(uuid, text, jsonb, text, jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'c75_stop: the function course_lesson_correct already exists (already applied)'; END IF;
END $$;

-- p_was and p_was_summary: the text and the short summary the correction was made from; p_item: content, content_blocks, excerpt, ai_summary, read_time, quality_score.
CREATE FUNCTION public.course_lesson_correct(p_course uuid, p_key text, p_was jsonb, p_was_summary text, p_item jsonb) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  live uuid;
  item uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  SELECT c.published_signoff INTO live FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF live IS NOT NULL THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' OR coalesce(p_item ->> 'content', '') = '' OR coalesce(btrim(p_item ->> 'excerpt'), '') = '' OR coalesce(btrim(p_item ->> 'ai_summary'), '') = ''
     OR jsonb_typeof(p_item -> 'content_blocks' -> 'sections') IS DISTINCT FROM 'array' OR jsonb_array_length(p_item -> 'content_blocks' -> 'sections') = 0
     OR coalesce(p_item ->> 'read_time', '') !~ '^[1-9][0-9]{0,2}$' OR coalesce(p_item ->> 'quality_score', '') !~ '^(100|[1-9]?[0-9])$' THEN
    RAISE EXCEPTION 'not a corrected lesson' USING ERRCODE = 'CS003';
  END IF;
  SELECT a.id INTO item
    FROM public.course_lessons l JOIN public.course_lesson_articles la ON la.lesson_id = l.id JOIN public.articles a ON a.id = la.article_id
   WHERE l.course_id = p_course AND l.lesson_key = p_key AND la.article_order = 1 AND a.status = 'lesson-draft'
     FOR UPDATE OF a;
  IF item IS NULL THEN RAISE EXCEPTION 'that lesson is not written, or not a draft' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.articles a SET content = p_item ->> 'content', content_blocks = p_item -> 'content_blocks', excerpt = p_item ->> 'excerpt', ai_summary = p_item ->> 'ai_summary',
         read_time = (p_item ->> 'read_time')::integer, quality_score = (p_item ->> 'quality_score')::smallint, updated_at = now()
   WHERE a.id = item AND a.content_blocks = p_was AND a.ai_summary IS NOT DISTINCT FROM p_was_summary;
  IF NOT FOUND THEN RAISE EXCEPTION 'the lesson changed after it was read' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN public.course_lesson_stamp(p_course, p_key);
END;
$fn$;

REVOKE ALL ON FUNCTION public.course_lesson_correct(uuid, text, jsonb, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.course_lesson_correct(uuid, text, jsonb, text, jsonb) TO service_role;

DO $$
DECLARE
  f constant text := 'public.course_lesson_correct(uuid, text, jsonb, text, jsonb)';
  n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
  IF n <> 1 THEN RAISE EXCEPTION 'c75_check_failed: the function is not SECURITY INVOKER with its search path'; END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
     OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
    RAISE EXCEPTION 'c75_check_failed: the rights on the function are not as designed';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = f::regprocedure)) IS DISTINCT FROM 'a5297e376a23b4ea7972e5fff5613a8f' THEN RAISE EXCEPTION 'c75_check_failed: the function is not as designed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
