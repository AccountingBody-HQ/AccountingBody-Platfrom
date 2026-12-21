-- ============================================================================
-- 0053_scholarships_link_check.sql
-- Date: 21 Dec 2026 (SC-4; owner decisions D691, D714, D715)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved SC-4 database step, after a fresh backup and BEFORE the
-- SC-4 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if either column already exists.
--
-- Why: the published scholarships get an automatic link check (each
-- listing's official and application links are tried about once a month).
-- The check needs to record when it last ran for a listing and how many
-- checks in a row found a link broken. The existing column link_ok keeps
-- the last result; last_checked_at stays the day a person checked the facts.
--
-- What changes:
--  1. public.scholarships gains two columns:
--       link_checked_at  timestamptz, NULL (never checked yet)
--       link_fail_count  smallint NOT NULL DEFAULT 0, between 0 and 100
--     No existing value, row, policy, grant or trigger changes. No personal
--     data. The API's schema cache is told to reload.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, and only after the code of
-- this release is rolled back (the admin screen reads the two columns).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|new_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships' AND column_name IN ('link_checked_at', 'link_fail_count');
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
-- SELECT 'a|rows_total|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') || '|link_ok_set|' || count(*) FILTER (WHERE link_ok IS NOT NULL) FROM public.scholarships;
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
  IF to_regclass('public.scholarships') IS NULL THEN RAISE EXCEPTION 'sc4_stop: public.scholarships does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships' AND column_name IN ('link_checked_at', 'link_fail_count');
  IF n <> 0 THEN RAISE EXCEPTION 'sc4_stop: % of the two new columns already exist, expected 0', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
  IF n <> 31 THEN RAISE EXCEPTION 'sc4_stop: % columns on scholarships, expected 31', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.scholarships'::regclass AND NOT tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'sc4_stop: % triggers on scholarships, expected 0', n; END IF;
  CREATE TEMP TABLE sc4_before ON COMMIT DROP AS SELECT count(*) AS n, coalesce(sum(hashtext(id::text || '|' || status || '|' || coalesce(updated_at::text, ''))::bigint), 0) AS h FROM public.scholarships;
END $$;

ALTER TABLE public.scholarships
  ADD COLUMN link_checked_at timestamptz,
  ADD COLUMN link_fail_count smallint NOT NULL DEFAULT 0,
  ADD CONSTRAINT scholarships_link_fail_count CHECK (link_fail_count BETWEEN 0 AND 100);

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
    AND ((column_name = 'link_checked_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL)
      OR (column_name = 'link_fail_count' AND data_type = 'smallint' AND is_nullable = 'NO' AND column_default = '0'));
  IF n <> 2 THEN RAISE EXCEPTION 'sc4_check_failed: % of the two new columns are as designed, expected 2', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
  IF n <> 33 THEN RAISE EXCEPTION 'sc4_check_failed: % columns on scholarships, expected 33', n; END IF;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || status || '|' || coalesce(updated_at::text, ''))::bigint), 0) INTO n_rows, h_rows FROM public.scholarships;
  SELECT b.n, b.h INTO n_before, h_before FROM sc4_before b;
  IF n_rows <> n_before OR h_rows <> h_before THEN RAISE EXCEPTION 'sc4_check_failed: rows % (before %), a row changed', n_rows, n_before; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE link_checked_at IS NOT NULL OR link_fail_count <> 0;
  IF n <> 0 THEN RAISE EXCEPTION 'sc4_check_failed: % rows with a link-check record, expected 0', n; END IF;
  SELECT coalesce(string_agg(a.privilege_type, ',' ORDER BY a.privilege_type), 'none') INTO server_rights FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF server_rights <> 'INSERT,SELECT,UPDATE' OR n_browser <> 0 THEN RAISE EXCEPTION 'sc4_check_failed: server data rights %, browser rights %', server_rights, n_browser; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|columns_added|2|columns_total|33|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- ALTER TABLE public.scholarships DROP CONSTRAINT scholarships_link_fail_count, DROP COLUMN link_fail_count, DROP COLUMN link_checked_at;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
