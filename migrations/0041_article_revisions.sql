-- ============================================================================
-- 0041_article_revisions.sql
-- Date: 4 Dec 2026 (UP-1; owner decisions D231, D404, D405, D410)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved UP-1 database step, after a fresh backup and BEFORE the UP-1
-- release is merged. The outcome is recorded in ab-control. Do not run it
-- again: Part B stops itself when the table already exists.
--
-- Why: the Content Studio can now upgrade an existing study note (D410): the
-- engine rewrites it and the same articles row is updated (address, ID,
-- title, subject, owner, sites and publish date kept). Before each upgrade
-- the note's old values are saved here, so every version can be restored.
--
-- What changes: ONE new, empty table public.article_revisions (one row per
-- upgrade: the note's ID and address, the reason, and the old values of the
-- columns the upgrade overwrites as one JSON object), row level security on
-- with NO policy, no right for the browser roles anon and authenticated, and
-- for the site's server role (service_role) exactly the two DATA rights the
-- code needs: SELECT and INSERT (no UPDATE or DELETE). Since D231 the Data API
-- exposes no new table by itself, so the rights are given here (D404, D405);
-- the platform's four non-data rights for service_role are left as they are.
-- No existing table, row, column, policy, grant or trigger is changed. The
-- Data API is told to reload its schema at COMMIT.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> the UP-1 Preview proof -> the UP-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the UP-1 release (the release writes this table).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|table|' || count(*) FROM pg_class WHERE oid = to_regclass('public.article_revisions');
-- SELECT 'a|articles|' || count(*) FROM pg_class WHERE oid = to_regclass('public.articles');
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.article_revisions') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.article_revisions') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|rls|' || coalesce((SELECT relrowsecurity::text FROM pg_class WHERE oid = to_regclass('public.article_revisions')), 'none');
-- SELECT 'a|policies|' || count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'article_revisions';
-- SELECT 'a|current_user|' || current_user;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.article_revisions') IS NOT NULL THEN
    RAISE EXCEPTION 'up1_stop: public.article_revisions already exists';
  END IF;
  IF to_regclass('public.articles') IS NULL THEN
    RAISE EXCEPTION 'up1_stop: public.articles does not exist';
  END IF;
END $$;

CREATE TABLE public.article_revisions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id   text        NOT NULL,
  article_slug text        NOT NULL,
  reason       text        NOT NULL,
  previous     jsonb       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT article_revisions_content_id_format CHECK (content_id ~ '^AB-ART-[0-9]{1,10}$'),
  CONSTRAINT article_revisions_slug_format CHECK (article_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(article_slug) <= 300),
  CONSTRAINT article_revisions_reason CHECK (reason = 'upgrade'),
  CONSTRAINT article_revisions_previous_object CHECK (jsonb_typeof(previous) = 'object')
);
CREATE INDEX article_revisions_content_id_created_at ON public.article_revisions (content_id, created_at);
ALTER TABLE public.article_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.article_revisions FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.article_revisions TO service_role;

DO $$
DECLARE
  server_rights text;
  n_browser     integer;
  n_policies    integer;
BEGIN
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO server_rights
    FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.article_revisions'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.article_revisions'::regclass
     AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  SELECT count(*) INTO n_policies FROM pg_policies WHERE schemaname = 'public' AND tablename = 'article_revisions';
  IF server_rights IS DISTINCT FROM 'INSERT,SELECT' OR n_browser <> 0 OR n_policies <> 0
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.article_revisions'::regclass)
     OR has_table_privilege('anon', 'public.article_revisions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.article_revisions', 'SELECT') THEN
    RAISE EXCEPTION 'up1_check_failed: server data rights %, browser rights %, policies %', server_rights, n_browser, n_policies;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|created|article_revisions|service_role_data|INSERT,SELECT|browser_rights|0|rls|true';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the UP-1 release; the saved old versions are lost with it, so export them
-- first)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP TABLE public.article_revisions;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
