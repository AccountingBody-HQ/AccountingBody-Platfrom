-- ============================================================================
-- 0055_scholarships_delete_right.sql
-- Date: 21 Dec 2026 (SC-5c; owner decisions D745, D746; adviser calls D750, D751)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved SC-5c database step, after a fresh backup and BEFORE the
-- SC-5c release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if the right is already there or
-- the address part was already corrected.
--
-- Why:
--  1. The admin Scholarships screen may delete an ARCHIVED listing for good
--     (a listing added by mistake). Until now the server could only read,
--     add and change rows of public.scholarships.
--  2. One published listing got an address part with a letter missing
--     ("sk-odowska" for "Sklodowska"); the admin never changes the address
--     part of a published listing, so it is corrected here, once. The
--     release forwards the old address to the new one for good.
--
-- What changes:
--  1. service_role gains DELETE on public.scholarships (it then holds
--     DELETE, INSERT, SELECT, UPDATE). The browser roles anon and
--     authenticated keep no right at all; row level security stays on with
--     no policy.
--  2. Exactly one row: slug and updated_at. No other row, column, policy,
--     constraint or trigger changes. No personal data.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, and only after the code of
-- this release is rolled back (the admin delete needs the right; the forward
-- expects the corrected address part).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|old_address|' || count(*) FILTER (WHERE slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships') || '|new_address|' || count(*) FILTER (WHERE slug = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships') FROM public.scholarships;
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
-- SELECT 'a|policies|' || count(*) || '|row_security|' || (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.scholarships'::regclass) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scholarships';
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
  server_rights text;
BEGIN
  IF to_regclass('public.scholarships') IS NULL THEN RAISE EXCEPTION 'sc5c_stop: public.scholarships does not exist'; END IF;
  SELECT coalesce(string_agg(a.privilege_type, ',' ORDER BY a.privilege_type), 'none') INTO server_rights FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  IF server_rights <> 'INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'sc5c_stop: server data rights %, expected INSERT,SELECT,UPDATE', server_rights; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n <> 0 THEN RAISE EXCEPTION 'sc5c_stop: % browser rights on scholarships, expected 0', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'scholarships';
  IF n <> 35 THEN RAISE EXCEPTION 'sc5c_stop: % columns on scholarships, expected 35', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.scholarships'::regclass AND NOT tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'sc5c_stop: % triggers on scholarships, expected 0', n; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships';
  IF n <> 1 THEN RAISE EXCEPTION 'sc5c_stop: % rows with the old address part, expected 1', n; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE slug = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships';
  IF n <> 0 THEN RAISE EXCEPTION 'sc5c_stop: % rows with the new address part, expected 0', n; END IF;
  CREATE TEMP TABLE sc5c_before ON COMMIT DROP AS
    SELECT count(*) AS n,
           coalesce(sum(hashtext(id::text || '|' || slug || '|' || status || '|' || coalesce(updated_at::text, ''))::bigint) FILTER (WHERE slug <> 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships'), 0) AS h,
           (array_agg(id) FILTER (WHERE slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships'))[1] AS moved_id
      FROM public.scholarships;
END $$;

GRANT DELETE ON TABLE public.scholarships TO service_role;

UPDATE public.scholarships
   SET slug = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships', updated_at = now()
 WHERE slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships';

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  n_before bigint;
  h_before bigint;
  id_before uuid;
  server_rights text;
BEGIN
  SELECT coalesce(string_agg(a.privilege_type, ',' ORDER BY a.privilege_type), 'none') INTO server_rights FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  IF server_rights <> 'DELETE,INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'sc5c_check_failed: server data rights %', server_rights; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.scholarships'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n <> 0 OR has_table_privilege('anon', 'public.scholarships', 'DELETE') OR has_table_privilege('authenticated', 'public.scholarships', 'DELETE')
     OR has_table_privilege('anon', 'public.scholarships', 'SELECT') OR has_table_privilege('authenticated', 'public.scholarships', 'SELECT') THEN
    RAISE EXCEPTION 'sc5c_check_failed: a browser role holds a right on scholarships';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.scholarships'::regclass) THEN RAISE EXCEPTION 'sc5c_check_failed: row level security is off'; END IF;
  SELECT b.n, b.h, b.moved_id INTO n_before, h_before, id_before FROM sc5c_before b;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || slug || '|' || status || '|' || coalesce(updated_at::text, ''))::bigint) FILTER (WHERE slug <> 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships'), 0)
    INTO n_rows, h_rows FROM public.scholarships;
  IF n_rows <> n_before OR h_rows <> h_before THEN RAISE EXCEPTION 'sc5c_check_failed: rows % (before %), another row changed', n_rows, n_before; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships';
  IF n <> 0 THEN RAISE EXCEPTION 'sc5c_check_failed: % rows still have the old address part', n; END IF;
  SELECT count(*) INTO n FROM public.scholarships WHERE slug = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships' AND id = id_before;
  IF n <> 1 THEN RAISE EXCEPTION 'sc5c_check_failed: the corrected row is not the same listing'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|delete_right|granted|address_corrected|1|other_rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- REVOKE DELETE ON TABLE public.scholarships FROM service_role;
-- UPDATE public.scholarships SET slug = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships', updated_at = now() WHERE slug = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships';
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
