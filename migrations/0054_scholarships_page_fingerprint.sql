-- ============================================================================
-- 0054_scholarships_page_fingerprint.sql
-- Date: 21 Dec 2026 (SC-5; owner decisions D722, D723, D724)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved SC-5 database step, after a fresh backup and BEFORE the
-- SC-5 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if either column already exists.
--
-- Why: the daily check of the published scholarships also reads each
-- listing's official page and keeps a short fingerprint of its visible text
-- (never the text itself). When the page changes after the admin's last
-- approved review, the admin screen shows that the official page changed.
--
-- What changes:
--  1. public.scholarships gains two columns:
--       page_fingerprint           text, NULL (the page at the latest check)
--       page_fingerprint_reviewed  text, NULL (the page at the last approved review)
--     each NULL or exactly 32 lower-case hex characters. No existing value,
--     row, policy, grant or trigger changes. No personal data. The API's
--     schema cache is told to reload.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, and only after the code of
-- this release is rolled back (the admin screen and the daily check read the
-- two columns).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|new_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships' AND column_name IN ('page_fingerprint', 'page_fingerprint_reviewed');
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
-- SELECT 'a|rows_total|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') || '|link_checked|' || count(*) FILTER (WHERE link_checked_at IS NOT NULL) FROM public.scholarships;
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.scholarships'::regclass AND NOT tgisinternal;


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
  IF to_regclass('public.scholarships') IS NULL THEN RAISE EXCEPTION 'sc5_stop: public.scholarships does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships' AND column_name IN ('page_fingerprint', 'page_fingerprint_reviewed');
  IF n <> 0 THEN RAISE EXCEPTION 'sc5_stop: % of the two new columns already exist, expected 0', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
  IF n <> 33 THEN RAISE EXCEPTION 'sc5_stop: % columns on scholarships, expected 33', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.scholarships'::regclass AND NOT tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'sc5_stop: % triggers on scholarships, expected 0', n; END IF;
  CREATE TEMP TABLE sc5_before ON COMMIT DROP AS SELECT count(*) AS n, coalesce(sum(hashtext(id::text || '|' || status || '|' || coalesce(updated_at::text, '') || '|' || coalesce(link_checked_at::text, ''))::bigint), 0) AS h FROM public.scholarships;
END $$;

ALTER TABLE public.scholarships
  ADD COLUMN page_fingerprint text,
  ADD COLUMN page_fingerprint_reviewed text,
  ADD CONSTRAINT scholarships_page_fingerprint CHECK (page_fingerprint IS NULL OR page_fingerprint ~ '^[0-9a-f]{32}$'),
  ADD CONSTRAINT scholarships_page_fingerprint_reviewed CHECK (page_fingerprint_reviewed IS NULL OR page_fingerprint_reviewed ~ '^[0-9a-f]{32}$');

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  n_before bigint;
  h_before bigint;
  server_rights text;
  n_browser integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships'
    AND column_name IN ('page_fingerprint', 'page_fingerprint_reviewed') AND data_type = 'text' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 2 THEN RAISE EXCEPTION 'sc5_check_failed: % of the two new columns are as designed, expected 2', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
  IF n <> 35 THEN RAISE EXCEPTION 'sc5_check_failed: % columns on scholarships, expected 35', n; END IF;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || status || '|' || coalesce(updated_at::text, '') || '|' || coalesce(link_checked_at::text, ''))::bigint), 0) INTO n_rows, h_rows FROM public.scholarships;
  SELECT b.n, b.h INTO n_before, h_before FROM sc5_before b;
  IF n_rows <> n_before OR h_rows <> h_before THEN RAISE EXCEPTION 'sc5_check_failed: rows % (before %), a row changed', n_rows, n_before; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE page_fingerprint IS NOT NULL OR page_fingerprint_reviewed IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'sc5_check_failed: % rows with a fingerprint, expected 0', n; END IF;
  SELECT coalesce(string_agg(a.privilege_type, ',' ORDER BY a.privilege_type), 'none') INTO server_rights FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF server_rights <> 'INSERT,SELECT,UPDATE' OR n_browser <> 0 THEN RAISE EXCEPTION 'sc5_check_failed: server data rights %, browser rights %', server_rights, n_browser; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|columns_added|2|columns_total|35|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- ALTER TABLE public.scholarships DROP CONSTRAINT scholarships_page_fingerprint_reviewed, DROP CONSTRAINT scholarships_page_fingerprint, DROP COLUMN page_fingerprint_reviewed, DROP COLUMN page_fingerprint;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
