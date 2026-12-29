-- ============================================================================
-- 0073_job_search_qualifications.sql
-- Date: 29 Dec 2026 (the qualification filter of the job list, release WK-3)
--
-- NOT APPLIED when this file was committed. It is run ONCE (from BEGIN to
-- COMMIT) by the database step of its release, after a fresh backup and
-- BEFORE the release (this file) is merged. The outcome is recorded in
-- ab-control. Do not run it again: it stops itself when it has already run.
--
-- Why: an employer who posts a job ticks the qualifications it asks for, and
-- the job shows them (jobs.qualifications_required). A visitor who filters
-- the list by "ACCA" got only the jobs that say ACCA in the title or in the
-- description: a job whose employer had only ticked it was left out.
--
-- What changes: in public.search_jobs_ranked and in
-- public.search_jobs_ranked_primary the test of p_qualifications also looks
-- in j.qualifications_required (capital letters, as they are stored). One
-- piece of text is changed in each live body; everything else of the two
-- functions stays: inputs, output, rights, owner and comment. No row changes.
-- The app sends the same call before and after.
--
-- It stops, changing nothing, unless both live bodies are the ones on record
-- (0010 v2 and 0021 Part B, with either kind of line ending).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $do$
DECLARE
  f record;
  v_def text;
  old_text constant text := 'OR j.description ILIKE ''''%%'''' || q || ''''%%'''')';
  new_text constant text := 'OR j.description ILIKE ''''%%'''' || q || ''''%%'''' OR j.qualifications_required @> ARRAY[upper(q)])';
  args constant text := '(text, text, text, text, text[], text[], boolean, integer, integer, integer, text[], text[], text, integer, integer)';
  n integer := 0;
BEGIN
  IF (SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a WHERE a.attrelid = to_regclass('public.jobs') AND a.attname = 'qualifications_required' AND NOT a.attisdropped) IS DISTINCT FROM 'text[]' THEN
    RAISE EXCEPTION 'c73_stop: jobs.qualifications_required is not a list of texts';
  END IF;
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, w.md5s
    FROM (VALUES
      ('public.search_jobs_ranked', ARRAY['562f61be14d4f61b16bb023067641559', 'a5bc6944b543e9b322ad41cdd6e1b91d']),
      ('public.search_jobs_ranked_primary', ARRAY['2082c3161c4bfb3a1d5c7f67be4566ba', '29cc00fd0901be8e52aa188b36a20450'])
    ) AS w(name, md5s)
    JOIN pg_proc p ON p.oid = to_regprocedure(w.name || args)::oid
  LOOP
    IF NOT (md5(f.prosrc) = ANY (f.md5s)) THEN
      RAISE EXCEPTION 'c73_stop: the body of % is not the one on record (md5 %)', f.proname, md5(f.prosrc);
    END IF;
    v_def := pg_get_functiondef(f.oid);
    IF (length(v_def) - length(replace(v_def, old_text, ''))) <> length(old_text) THEN
      RAISE EXCEPTION 'c73_stop: the text to change does not stand once in %', f.proname;
    END IF;
    EXECUTE replace(v_def, old_text, new_text);
    n := n + 1;
  END LOOP;
  IF n <> 2 THEN RAISE EXCEPTION 'c73_stop: % of the two functions found', n; END IF;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
