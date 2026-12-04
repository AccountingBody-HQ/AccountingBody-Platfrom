-- ============================================================================
-- 0040_question_explainers_server_rights.sql
-- Date: 4 Dec 2026 (E4b-1; owner decisions D231, D401, D404)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved E4b-1 database step, after a fresh backup and BEFORE the
-- E4b-1 release is merged. The outcome is recorded in ab-control. Do not run
-- it again: Part B stops itself when the server role already has a right.
--
-- Why: migration 0039 created public.question_explainers with no rights for
-- anyone but its owner. Since D231 the Supabase Data API does not expose new
-- tables automatically, so the site's server role (service_role, the secret
-- key) could not read or write the new table, and the explainer pages and the
-- pages sitemap answered 500 on the E4b-1 Preview. Every new table needs its
-- rights given explicitly.
--
-- Found live (E4b-1G FILE G1, 4 Dec 14:40 UTC): on a new table the platform
-- still gives service_role the four non-data rights MAINTAIN, REFERENCES,
-- TRIGGER and TRUNCATE, but none of SELECT, INSERT, UPDATE or DELETE. Those
-- four are left exactly as they are; this file checks and changes only the
-- four data rights.
--
-- What changes: service_role gets SELECT and INSERT on public.question_explainers
-- (the public page, the sitemaps and the Studio's reads; the Studio's publish
-- route inserts). Nothing else: no UPDATE or DELETE (no code changes or deletes
-- an explainer yet), no right for anon or authenticated (the browser keys), no
-- row, column, policy or other table changes. The Data API is told to reload
-- its schema at COMMIT.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> the E4b-1 Preview proof -> the E4b-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the E4b-1 release (the release reads this table).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|table|' || count(*) FROM pg_class WHERE oid = to_regclass('public.question_explainers');
-- SELECT 'a|owner|' || coalesce((SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = to_regclass('public.question_explainers')), 'none');
-- SELECT 'a|server_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.question_explainers') AND a.grantee = 'service_role'::regrole::oid), 'none');
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.question_explainers') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.question_explainers') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|rls|' || coalesce((SELECT relrowsecurity::text FROM pg_class WHERE oid = to_regclass('public.question_explainers')), 'none');
-- SELECT 'a|current_user|' || current_user;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n_server  integer;
  n_browser integer;
BEGIN
  IF to_regclass('public.question_explainers') IS NULL THEN
    RAISE EXCEPTION 'e4b1g_stop: public.question_explainers does not exist (migration 0039 first)';
  END IF;
  SELECT count(*) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.question_explainers'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.question_explainers'::regclass
     AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n_server <> 0 OR n_browser <> 0 THEN
    RAISE EXCEPTION 'e4b1g_stop: server data rights %, browser rights % (expected 0 and 0)', n_server, n_browser;
  END IF;
END $$;

GRANT SELECT, INSERT ON TABLE public.question_explainers TO service_role;

DO $$
DECLARE
  server_rights text;
  n_browser     integer;
BEGIN
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO server_rights
    FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.question_explainers'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.question_explainers'::regclass
     AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF server_rights IS DISTINCT FROM 'INSERT,SELECT' OR n_browser <> 0
     OR NOT has_table_privilege('service_role', 'public.question_explainers', 'SELECT')
     OR has_table_privilege('anon', 'public.question_explainers', 'SELECT')
     OR has_table_privilege('authenticated', 'public.question_explainers', 'SELECT') THEN
    RAISE EXCEPTION 'e4b1g_check_failed: server data rights %, browser rights %', server_rights, n_browser;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|granted|question_explainers|service_role_data|INSERT,SELECT|browser_rights|0';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the E4b-1 release)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- REVOKE SELECT, INSERT ON TABLE public.question_explainers FROM service_role;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
