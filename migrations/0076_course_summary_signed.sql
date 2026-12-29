-- ============================================================================
-- 0076_course_summary_signed.sql
-- Date: 29 Dec 2026 (the course system, release CS7: what a sign-off stands on
-- holds the short summaries, too; FINDINGS NZZZZZZZZZL in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: since migration 0075 a person can correct the short summary of a
-- written lesson, the text that search results show. The fingerprint that a
-- sign-off keeps (course_state_stamp, migration 0066) did not hold it, so a
-- signed course could be published with a summary that nobody had signed.
--
-- What changes: ONE function, course_state_stamp, is replaced. It now also
-- holds the short summary of every lesson of the course. The fingerprints of
-- the checks do not change: a check does not read the short summary.
-- A sign-off that stands when this runs is of the earlier fingerprint and has
-- to be given again before the course can be published; a course that is
-- published stays published. Its rights and its settings stay as they are.
-- No existing row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the
-- function of migration 0066 comes back.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regprocedure('public.course_lesson_correct(uuid, text, jsonb, text, jsonb)') IS NULL THEN RAISE EXCEPTION 'c76_stop: migration 0075 is not applied (it comes first)'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_state_stamp(uuid)'::regprocedure)) IS DISTINCT FROM '7c7a1999f837bfd5e3af18d49cebb903' THEN RAISE EXCEPTION 'c76_stop: the function course_state_stamp is not the one of migration 0066 (already applied, or changed)'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.course_state_stamp(p_course uuid) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT md5((jsonb_agg(jsonb_build_array(q.kind, q.key, q.state, q.stamp, k.id, extract(epoch FROM k.checked_at)) ORDER BY q.kind, q.place, q.key)
              || (SELECT coalesce(jsonb_agg(jsonb_build_array(cl.lesson_key, a.excerpt, a.ai_summary) ORDER BY cl.lesson_key, la.article_order), '[]'::jsonb)
                    FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.articles a ON a.id = la.article_id WHERE cl.course_id = p_course))::text)
    FROM public.course_quality_state(p_course) q LEFT JOIN public.course_checks k ON k.id = q.check_id
$fn$;

DO $$
DECLARE
  f constant text := 'public.course_state_stamp(uuid)';
  n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND provolatile = 's' AND proconfig = ARRAY['search_path=public, pg_temp'];
  IF n <> 1 THEN RAISE EXCEPTION 'c76_check_failed: the function is not SECURITY INVOKER and STABLE with its search path'; END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
     OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
    RAISE EXCEPTION 'c76_check_failed: the rights on the function are not as designed';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = f::regprocedure)) IS DISTINCT FROM 'd70859c078aec36684081d483c77d32b' THEN RAISE EXCEPTION 'c76_check_failed: the function is not as designed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
