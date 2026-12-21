-- ============================================================================
-- 0056_network_verification.sql
-- Date: 21 Dec 2026 (VP-1; owner decision D761; adviser design D762)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved VP-1 database step, after a fresh backup and BEFORE the
-- VP-1 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if any of the columns exists.
--
-- Why: the admin can approve a firm or freelancer application, but nothing
-- records WHAT was checked about the member, or when. These three columns
-- hold that record. Admin only; nothing here is shown on any public page.
--
-- What changes: public.firms_applications gains
--   verified_on        date  - the day of the check (NULL = not verified)
--   verified_body      text  - the professional body or register (1-120)
--   verified_evidence  text  - what was seen (up to 300), may be NULL
-- and one CHECK: all three NULL, or a day and a body. No existing value,
-- row, policy, grant or trigger changes. No new kind of personal data: the
-- record belongs to the application and is erased or deleted with it.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, after the code is rolled back.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|new_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications' AND column_name IN ('verified_on', 'verified_body', 'verified_evidence');
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
-- SELECT 'a|check|' || count(*) FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_verification_check';
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.firms_applications') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0) AND a.privilege_type IN ('SELECT', 'UPDATE', 'DELETE'));
-- SELECT 'a|row_security|' || (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass);
-- SELECT 'a|rows_total|' || count(*) || '|approved|' || count(*) FILTER (WHERE status = 'approved') FROM public.firms_applications;


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('public.firms_applications') IS NULL THEN RAISE EXCEPTION 'vp1_stop: public.firms_applications does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications'
    AND column_name IN ('verified_on', 'verified_body', 'verified_evidence');
  IF n <> 0 THEN RAISE EXCEPTION 'vp1_stop: % of the three new columns already exist, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_verification_check';
  IF n <> 0 THEN RAISE EXCEPTION 'vp1_stop: the verification check already exists'; END IF;
  CREATE TEMP TABLE vp1_before ON COMMIT DROP AS
    SELECT count(*) AS n, coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) AS h,
           (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications') AS cols
      FROM public.firms_applications;
END $$;

ALTER TABLE public.firms_applications
  ADD COLUMN verified_on date,
  ADD COLUMN verified_body text,
  ADD COLUMN verified_evidence text,
  ADD CONSTRAINT firms_applications_verification_check CHECK (
    (verified_on IS NULL AND verified_body IS NULL AND verified_evidence IS NULL)
    OR (verified_on IS NOT NULL AND verified_body IS NOT NULL AND char_length(verified_body) BETWEEN 1 AND 120
        AND (verified_evidence IS NULL OR char_length(verified_evidence) BETWEEN 1 AND 300))
  );

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  b record;
BEGIN
  SELECT * INTO b FROM vp1_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> b.cols + 3 THEN RAISE EXCEPTION 'vp1_check_failed: % columns, expected %', n, b.cols + 3; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications'
    AND ((column_name = 'verified_on' AND data_type = 'date') OR (column_name IN ('verified_body', 'verified_evidence') AND data_type = 'text'))
    AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 3 THEN RAISE EXCEPTION 'vp1_check_failed: the new columns are not as designed'; END IF;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) INTO n_rows, h_rows FROM public.firms_applications;
  IF n_rows <> b.n OR h_rows <> b.h THEN RAISE EXCEPTION 'vp1_check_failed: rows % (before %), a row changed', n_rows, b.n; END IF;
  SELECT count(*) INTO n FROM public.firms_applications WHERE verified_on IS NOT NULL OR verified_body IS NOT NULL OR verified_evidence IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'vp1_check_failed: % rows already hold a verification', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass) THEN RAISE EXCEPTION 'vp1_check_failed: row level security is off'; END IF;
  IF has_table_privilege('anon', 'public.firms_applications', 'SELECT') OR has_table_privilege('authenticated', 'public.firms_applications', 'SELECT')
     OR has_table_privilege('anon', 'public.firms_applications', 'UPDATE') OR has_table_privilege('authenticated', 'public.firms_applications', 'UPDATE') THEN
    RAISE EXCEPTION 'vp1_check_failed: a browser role can read or change applications';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|columns_added|3|check_added|1|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- ALTER TABLE public.firms_applications DROP CONSTRAINT firms_applications_verification_check, DROP COLUMN verified_on, DROP COLUMN verified_body, DROP COLUMN verified_evidence;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
