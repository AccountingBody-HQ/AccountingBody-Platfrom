-- ============================================================================
-- 0059_help_request_consent.sql
-- Date: 25 Dec 2026 (the consent release; adviser study
-- prework/s87/area2/consent/STUDY-CONSENT.md in ab-control, section 4 point 4;
-- written from the live shape of the table read on 25 Dec 2026)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved database step of the consent release, after a fresh backup
-- and BEFORE the release (this file) is merged. The outcome is recorded in
-- ab-control. Do not run it again: Part B stops itself if a column exists.
--
-- Why: when a customer asks to be introduced to a member of the network, the
-- form asks for two confirmations: that the customer has read the Customer
-- Introduction Terms, and that the customer agrees that the request may be
-- passed to a member. This migration gives the request a place to keep that
-- record: both confirmations, the time (the server's clock) and the code of
-- the wording the customer saw. Nothing here is shown on any public page.
--
-- What changes on public.help_requests:
--   consent_read   boolean      new, nullable, no default
--   consent_share  boolean      new, nullable, no default
--   consent_at     timestamptz  new, nullable, no default
--   consent_code   text         new, nullable, no default
--   one new CHECK help_requests_consent_check: either all four are empty
--   (a request for one of the company's own services, and every request made
--   before the release), or both confirmations are true and the time and a
--   code of 1 to 64 characters are present. A half-filled record is refused.
-- No existing value or row changes (no UPDATE runs, so no updated_at moves);
-- no policy, grant, trigger or index changes. The table-level rights of
-- service_role cover the new columns; the browser roles keep no right.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, after the code is rolled
-- back and only while no request holds a consent record (it stops itself
-- otherwise: a consent record is never dropped by an undo).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|consent_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests' AND column_name IN ('consent_read', 'consent_share', 'consent_at', 'consent_code');
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
-- SELECT 'a|column_names|' || md5(string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY ordinal_position)) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
-- SELECT 'a|consent_check|' || count(*) FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass AND conname = 'help_requests_consent_check';
-- SELECT 'a|constraints_total|' || count(*) FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass;
-- SELECT 'a|triggers|' || coalesce(string_agg(tgname, ',' ORDER BY tgname), '-') FROM pg_trigger WHERE tgrelid = 'public.help_requests'::regclass AND NOT tgisinternal;
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.help_requests') AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid)));
-- SELECT 'a|service_role_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.help_requests') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE'));
-- SELECT 'a|row_security|' || (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.help_requests'::regclass) || '|policies|' || (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.help_requests'::regclass);
-- SELECT 'a|rows_total|' || count(*) || '|with_consent|' || count(*) FILTER (WHERE to_jsonb(h) ->> 'consent_at' IS NOT NULL) FROM public.help_requests h;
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
  s text;
BEGIN
  IF to_regclass('public.help_requests') IS NULL THEN RAISE EXCEPTION 'c59_stop: public.help_requests does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests' AND column_name IN ('consent_read', 'consent_share', 'consent_at', 'consent_code');
  IF n <> 0 THEN RAISE EXCEPTION 'c59_stop: % of the four consent columns already exist', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass AND conname = 'help_requests_consent_check';
  IF n <> 0 THEN RAISE EXCEPTION 'c59_stop: the consent check already exists'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
  IF n <> 17 THEN RAISE EXCEPTION 'c59_stop: % columns before the change, expected 17', n; END IF;
  SELECT string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY ordinal_position) INTO s FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
  IF s IS DISTINCT FROM 'id:uuid:NO,platform:text:NO,user_id:text:YES,title:text:NO,description:text:NO,category:text:YES,priority:text:YES,status:text:YES,resolved_at:timestamptz:YES,created_at:timestamptz:NO,updated_at:timestamptz:NO,name:text:YES,email:text:YES,phone:text:YES,service_type:text:YES,message:text:YES,notes:text:YES' THEN
    RAISE EXCEPTION 'c59_stop: the columns are not the expected seventeen';
  END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass;
  IF n <> 4 THEN RAISE EXCEPTION 'c59_stop: % constraints before the change, expected 4', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.help_requests'::regclass AND NOT tgisinternal;
  IF n <> 1 THEN RAISE EXCEPTION 'c59_stop: % triggers, expected 1', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.help_requests'::regclass) THEN RAISE EXCEPTION 'c59_stop: row level security is off'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.help_requests'::regclass AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid));
  IF n <> 0 THEN RAISE EXCEPTION 'c59_stop: a browser role holds % rights on the table', n; END IF;
  CREATE TEMP TABLE c59_before ON COMMIT DROP AS
    SELECT count(*) AS n, coalesce(sum(hashtext(to_jsonb(h)::text)::bigint), 0) AS h
      FROM public.help_requests h;
END $$;

ALTER TABLE public.help_requests
  ADD COLUMN consent_read boolean,
  ADD COLUMN consent_share boolean,
  ADD COLUMN consent_at timestamptz,
  ADD COLUMN consent_code text,
  ADD CONSTRAINT help_requests_consent_check
    CHECK (
      (consent_read IS NULL AND consent_share IS NULL AND consent_at IS NULL AND consent_code IS NULL)
      OR
      (consent_read IS TRUE AND consent_share IS TRUE AND consent_at IS NOT NULL AND consent_code IS NOT NULL AND char_length(consent_code) BETWEEN 1 AND 64)
    );

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  b record;
BEGIN
  SELECT * INTO b FROM c59_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
  IF n <> 21 THEN RAISE EXCEPTION 'c59_check_failed: % columns, expected 21', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests'
    AND is_nullable = 'YES' AND column_default IS NULL
    AND ((column_name IN ('consent_read', 'consent_share') AND data_type = 'boolean')
      OR (column_name = 'consent_at' AND data_type = 'timestamp with time zone')
      OR (column_name = 'consent_code' AND data_type = 'text'));
  IF n <> 4 THEN RAISE EXCEPTION 'c59_check_failed: the new columns are not as designed (% of 4)', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass AND conname = 'help_requests_consent_check' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c59_check_failed: the consent check is missing'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.help_requests'::regclass;
  IF n <> 5 THEN RAISE EXCEPTION 'c59_check_failed: % constraints, expected 5', n; END IF;
  SELECT count(*), coalesce(sum(hashtext((to_jsonb(h) - 'consent_read' - 'consent_share' - 'consent_at' - 'consent_code')::text)::bigint), 0) INTO n_rows, h_rows FROM public.help_requests h;
  IF n_rows <> b.n OR h_rows <> b.h THEN RAISE EXCEPTION 'c59_check_failed: rows % (before %), a row changed', n_rows, b.n; END IF;
  SELECT count(*) INTO n FROM public.help_requests WHERE consent_read IS NOT NULL OR consent_share IS NOT NULL OR consent_at IS NOT NULL OR consent_code IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c59_check_failed: % rows already hold a new value', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.help_requests'::regclass AND NOT tgisinternal;
  IF n <> 1 THEN RAISE EXCEPTION 'c59_check_failed: % triggers, expected 1', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.help_requests'::regclass) THEN RAISE EXCEPTION 'c59_check_failed: row level security is off'; END IF;
  IF has_table_privilege('anon', 'public.help_requests', 'SELECT') OR has_table_privilege('authenticated', 'public.help_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.help_requests', 'INSERT') OR has_table_privilege('authenticated', 'public.help_requests', 'INSERT')
     OR has_table_privilege('anon', 'public.help_requests', 'UPDATE') OR has_table_privilege('authenticated', 'public.help_requests', 'UPDATE')
     OR has_table_privilege('anon', 'public.help_requests', 'DELETE') OR has_table_privilege('authenticated', 'public.help_requests', 'DELETE') THEN
    RAISE EXCEPTION 'c59_check_failed: a browser role can read or change requests';
  END IF;
  IF NOT (has_table_privilege('service_role', 'public.help_requests', 'SELECT') AND has_table_privilege('service_role', 'public.help_requests', 'INSERT')
     AND has_table_privilege('service_role', 'public.help_requests', 'UPDATE') AND has_table_privilege('service_role', 'public.help_requests', 'DELETE')) THEN
    RAISE EXCEPTION 'c59_check_failed: service_role lost a data right';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|columns_added|4|consent_check_added|1|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back;
-- it stops by itself if any request holds a consent record)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.help_requests WHERE consent_read IS NOT NULL OR consent_share IS NOT NULL OR consent_at IS NOT NULL OR consent_code IS NOT NULL) THEN RAISE EXCEPTION 'c59_stop: a request holds a consent record; the undo does not drop it'; END IF; END $$;
-- ALTER TABLE public.help_requests DROP CONSTRAINT help_requests_consent_check, DROP COLUMN consent_read, DROP COLUMN consent_share, DROP COLUMN consent_at, DROP COLUMN consent_code;
-- NOTIFY pgrst, 'reload schema';
-- SELECT 'c|columns_dropped|4|consent_check_dropped|1';
-- COMMIT;
