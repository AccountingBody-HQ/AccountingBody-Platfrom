-- ============================================================================
-- 0079_employer_told.sql
-- Date: 30 Dec 2026 (part 2, the admin: release PA2, providers and jobs)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: when the e-mail that tells an employer about a decision fails, nobody
-- sees it. The screen can only say so when the listing remembers it.
--
-- What changes: public.jobs gains ONE column, empty for every row that
-- stands: decision_emailed_at, when the employer was told of the decision.
-- An empty column without a default is only an entry in the catalogue: no row
-- is rewritten, however many there are. No UPDATE, INSERT or DELETE runs. The
-- rights stay as they are: the server alone reads and writes this table.
--
-- Undo (kept in ab-control, never run without the owner): the column.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'jobs' AND column_name = 'status';
  IF n <> 1 THEN RAISE EXCEPTION 'c79_stop: public.jobs is not the table this change was designed against'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'jobs' AND column_name = 'decision_emailed_at';
  IF n <> 0 THEN RAISE EXCEPTION 'c79_stop: the column stands already'; END IF;
END $$;

ALTER TABLE public.jobs ADD COLUMN decision_emailed_at timestamptz;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'jobs' AND column_name = 'decision_emailed_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c79_check_failed: the column is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.jobs'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c79_check_failed: a browser role holds % rights on public.jobs', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.jobs'::regclass) THEN RAISE EXCEPTION 'c79_check_failed: row level security is off'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
