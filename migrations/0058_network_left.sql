-- ============================================================================
-- 0058_network_left.sql
-- Date: 24 Dec 2026 (A1-3; owner decisions D959, D966; adviser study
-- prework/s87/area1/job3/STUDY-A1-3.md in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved A1-3 database step, after a fresh backup and BEFORE the
-- A1-3 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if the column exists.
--
-- Why: the Privacy Policy says that a member's or contributor's details are
-- kept for as long as they are a member of the network or a contributor,
-- and then for 12 months after they leave or ask to be removed. To make
-- that true the admin must be able to record that a member has left, and
-- when. Admin only; nothing here is shown on any public page.
--
-- What changes on public.firms_applications:
--   left_at  timestamptz  new, nullable, no default: the day the member left
--   status   the existing check firms_applications_status_check allows one
--            more value, 'left' (beside pending, approved, rejected,
--            under_review)
--   one new CHECK firms_applications_left_check: status is 'left' exactly
--   when left_at is set.
-- No existing value or row changes (no UPDATE runs, so no updated_at moves);
-- no policy, grant, trigger or index changes. The code sets status 'left'
-- and left_at together, only for an approved member; rule R8 of
-- lib/data-retention.ts deletes the row 12 calendar months after left_at.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, after the code is rolled
-- back and only while no row has the status 'left'.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|left_column|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications' AND column_name = 'left_at';
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
-- SELECT 'a|left_check|' || count(*) FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_left_check';
-- SELECT 'a|status_values|' || (SELECT count(*) FROM regexp_matches(pg_get_constraintdef(oid), '''[a-z_]+''', 'g')) || '|left_allowed|' || (pg_get_constraintdef(oid) LIKE '%''left''%') FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_status_check';
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.firms_applications') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0) AND a.privilege_type IN ('SELECT', 'UPDATE', 'DELETE'));
-- SELECT 'a|row_security|' || (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass);
-- SELECT 'a|rows_total|' || count(*) || '|approved|' || count(*) FILTER (WHERE status = 'approved') || '|left|' || count(*) FILTER (WHERE status = 'left') FROM public.firms_applications;
-- SELECT 'a|current_user|' || current_user;


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  d text;
BEGIN
  IF to_regclass('public.firms_applications') IS NULL THEN RAISE EXCEPTION 'a13_stop: public.firms_applications does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications' AND column_name = 'left_at';
  IF n <> 0 THEN RAISE EXCEPTION 'a13_stop: the column left_at already exists'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_left_check';
  IF n <> 0 THEN RAISE EXCEPTION 'a13_stop: the left check already exists'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> 33 THEN RAISE EXCEPTION 'a13_stop: % columns before the change, expected 33', n; END IF;
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_status_check' AND contype = 'c';
  IF d IS NULL THEN RAISE EXCEPTION 'a13_stop: the status check does not exist'; END IF;
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z_]+''', 'g');
  IF n <> 4 OR d NOT LIKE '%''pending''%' OR d NOT LIKE '%''approved''%' OR d NOT LIKE '%''rejected''%' OR d NOT LIKE '%''under_review''%' THEN
    RAISE EXCEPTION 'a13_stop: the status check is not the expected one (% values)', n;
  END IF;
  CREATE TEMP TABLE a13_before ON COMMIT DROP AS
    SELECT count(*) AS n, coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) AS h
      FROM public.firms_applications;
END $$;

ALTER TABLE public.firms_applications
  ADD COLUMN left_at timestamptz,
  DROP CONSTRAINT firms_applications_status_check,
  ADD CONSTRAINT firms_applications_status_check
    CHECK (status = ANY (ARRAY['pending','approved','rejected','under_review','left']::text[])),
  ADD CONSTRAINT firms_applications_left_check
    CHECK ((status IS NOT DISTINCT FROM 'left') = (left_at IS NOT NULL));

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  d text;
  b record;
BEGIN
  SELECT * INTO b FROM a13_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> 34 THEN RAISE EXCEPTION 'a13_check_failed: % columns, expected 34', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications'
    AND column_name = 'left_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'a13_check_failed: the new column is not as designed'; END IF;
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_status_check' AND contype = 'c';
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z_]+''', 'g');
  IF n <> 5 OR d NOT LIKE '%''left''%' THEN RAISE EXCEPTION 'a13_check_failed: the status check does not hold the five values'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_left_check' AND contype = 'c';
  IF n <> 1 THEN RAISE EXCEPTION 'a13_check_failed: the left check is missing'; END IF;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) INTO n_rows, h_rows FROM public.firms_applications;
  IF n_rows <> b.n OR h_rows <> b.h THEN RAISE EXCEPTION 'a13_check_failed: rows % (before %), a row changed', n_rows, b.n; END IF;
  SELECT count(*) INTO n FROM public.firms_applications WHERE left_at IS NOT NULL OR status = 'left';
  IF n <> 0 THEN RAISE EXCEPTION 'a13_check_failed: % rows already hold a new value', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass) THEN RAISE EXCEPTION 'a13_check_failed: row level security is off'; END IF;
  IF has_table_privilege('anon', 'public.firms_applications', 'SELECT') OR has_table_privilege('authenticated', 'public.firms_applications', 'SELECT')
     OR has_table_privilege('anon', 'public.firms_applications', 'UPDATE') OR has_table_privilege('authenticated', 'public.firms_applications', 'UPDATE') THEN
    RAISE EXCEPTION 'a13_check_failed: a browser role can read or change applications';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|column_added|1|status_values|5|left_check_added|1|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back;
-- it stops by itself if a row has the status 'left': the old check would refuse it)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- ALTER TABLE public.firms_applications DROP CONSTRAINT firms_applications_left_check, DROP CONSTRAINT firms_applications_status_check, ADD CONSTRAINT firms_applications_status_check CHECK (status = ANY (ARRAY['pending','approved','rejected','under_review']::text[])), DROP COLUMN left_at;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
