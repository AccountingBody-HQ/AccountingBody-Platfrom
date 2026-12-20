-- ============================================================================
-- 0050_scholarships.sql
-- Date: 20 Dec 2026 (SC-1; owner decisions D678, D679, D680, D686, D691, D692)
--
-- NOT APPLIED when this file is committed. It is run ONCE (Part B) by the
-- owner-approved SC-1 database step, after a fresh backup and BEFORE the SC-1
-- release is merged. The outcome is recorded in ab-control. Do not run it
-- again: Part B stops itself when the table already exists.
--
-- Why: the scholarships directory (D678, D691). Every listing is drafted from
-- the provider's OFFICIAL page, checked and published by the admin in the new
-- admin "Scholarships" screen; a monthly re-check hides ended ones. SC-1 only
-- creates the table and the admin screen; no public page reads it until SC-3,
-- so nothing changes for visitors with this file.
--
-- What changes: ONE new table public.scholarships, EMPTY. No personal data:
-- it holds facts about scholarships, never about visitors. Row level security
-- on with NO policy, no right for the browser roles anon and authenticated,
-- and for the site's server role (service_role) exactly SELECT, INSERT and
-- UPDATE (no DELETE: a listing is archived, never deleted) (D404, D405). No
-- existing table, row, column, policy, grant or trigger is changed. The Data
-- API is told to reload its schema at COMMIT.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> the SC-1 Preview proof -> the SC-1 release is merged.
-- Undo: Part C, only with the owner's approval and together with a rollback of
-- the SC-1 release.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|table|' || count(*) FROM pg_class WHERE oid = to_regclass('public.scholarships');
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.scholarships') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|rls|' || coalesce((SELECT relrowsecurity::text FROM pg_class WHERE oid = to_regclass('public.scholarships')), 'none');
-- SELECT 'a|policies|' || count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scholarships';
-- SELECT 'a|rows|' || CASE WHEN to_regclass('public.scholarships') IS NULL THEN 'none' ELSE (xpath('/table/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.scholarships', false, false, '')))[1]::text END;
-- SELECT 'a|current_user|' || current_user;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.scholarships') IS NOT NULL THEN
    RAISE EXCEPTION 'sc1_stop: public.scholarships already exists';
  END IF;
END $$;

CREATE TABLE public.scholarships (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                  text        NOT NULL UNIQUE,
  title                 text        NOT NULL,
  provider              text        NOT NULL,
  kind                  text        NOT NULL DEFAULT 'scholarship',
  status                text        NOT NULL DEFAULT 'draft',
  levels                text[]      NOT NULL DEFAULT '{}',
  fields                text[]      NOT NULL DEFAULT '{}',
  funding               text        NOT NULL,
  summary               text        NOT NULL DEFAULT '',
  benefits              text        NOT NULL DEFAULT '',
  eligibility           text        NOT NULL DEFAULT '',
  how_to_apply          text        NOT NULL DEFAULT '',
  destination_region    text        NOT NULL,
  destination_countries text[]      NOT NULL DEFAULT '{}',
  eligible_all          boolean     NOT NULL DEFAULT false,
  eligible_countries    text[]      NOT NULL DEFAULT '{}',
  eligibility_note      text        NOT NULL DEFAULT '',
  opens_on              date,
  deadline              date,
  deadline_note         text        NOT NULL DEFAULT '',
  recurring             boolean     NOT NULL DEFAULT false,
  usual_open_month      smallint,
  official_url          text        NOT NULL,
  apply_url             text        NOT NULL DEFAULT '',
  sources               jsonb       NOT NULL DEFAULT '[]'::jsonb,
  last_checked_at       timestamptz,
  link_ok               boolean,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  published_at          timestamptz,
  CONSTRAINT scholarships_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 90),
  CONSTRAINT scholarships_title CHECK (char_length(title) BETWEEN 3 AND 160 AND title = btrim(title)),
  CONSTRAINT scholarships_provider CHECK (char_length(provider) BETWEEN 2 AND 160 AND provider = btrim(provider)),
  CONSTRAINT scholarships_kind CHECK (kind IN ('scholarship', 'funded_programme')),
  CONSTRAINT scholarships_status CHECK (status IN ('draft', 'pending_review', 'published', 'closed', 'archived')),
  CONSTRAINT scholarships_levels CHECK (levels <@ ARRAY['bachelor', 'master', 'phd', 'postdoc', 'diploma', 'professional']::text[]),
  CONSTRAINT scholarships_fields CHECK (fields <@ ARRAY['accounting', 'finance', 'business', 'economics', 'any']::text[]),
  CONSTRAINT scholarships_funding CHECK (funding IN ('full', 'partial', 'tuition', 'stipend')),
  CONSTRAINT scholarships_texts CHECK (char_length(summary) <= 1200 AND char_length(benefits) <= 2000 AND char_length(eligibility) <= 3000
                                       AND char_length(how_to_apply) <= 2000 AND char_length(eligibility_note) <= 300 AND char_length(deadline_note) <= 300),
  CONSTRAINT scholarships_region CHECK (destination_region IN ('europe', 'united-states', 'canada', 'australia', 'new-zealand', 'china', 'hong-kong', 'south-korea', 'singapore', 'japan')),
  CONSTRAINT scholarships_countries CHECK (coalesce(array_ndims(destination_countries), 1) = 1 AND coalesce(array_ndims(eligible_countries), 1) = 1
                                          AND array_to_string(destination_countries, ',', '*') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
                                          AND char_length(array_to_string(destination_countries, ',', '*')) = greatest(3 * cardinality(destination_countries) - 1, 0)
                                          AND array_to_string(eligible_countries, ',', '*') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
                                          AND char_length(array_to_string(eligible_countries, ',', '*')) = greatest(3 * cardinality(eligible_countries) - 1, 0)),
  CONSTRAINT scholarships_open_month CHECK (usual_open_month IS NULL OR usual_open_month BETWEEN 1 AND 12),
  CONSTRAINT scholarships_urls CHECK (official_url ~ '^https://' AND (apply_url = '' OR apply_url ~ '^https://')),
  CONSTRAINT scholarships_sources CHECK (jsonb_typeof(sources) = 'array'),
  CONSTRAINT scholarships_published CHECK (status <> 'published' OR (published_at IS NOT NULL AND jsonb_array_length(sources) > 0 AND char_length(summary) > 0))
);
CREATE INDEX scholarships_status_deadline ON public.scholarships (status, deadline);
CREATE INDEX scholarships_destination ON public.scholarships USING gin (destination_countries);
CREATE INDEX scholarships_eligible ON public.scholarships USING gin (eligible_countries);
CREATE INDEX scholarships_levels_idx ON public.scholarships USING gin (levels);
ALTER TABLE public.scholarships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.scholarships FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.scholarships TO service_role;

DO $$
DECLARE
  server_rights text;
  n_browser     integer;
  n_policies    integer;
  n_rows        integer;
BEGIN
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO server_rights
    FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.scholarships'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.scholarships'::regclass
     AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  SELECT count(*) INTO n_policies FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scholarships';
  SELECT count(*) INTO n_rows FROM public.scholarships;
  IF server_rights IS DISTINCT FROM 'INSERT,SELECT,UPDATE' OR n_browser <> 0 OR n_policies <> 0 OR n_rows <> 0
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.scholarships'::regclass)
     OR has_table_privilege('anon', 'public.scholarships', 'SELECT')
     OR has_table_privilege('authenticated', 'public.scholarships', 'SELECT') THEN
    RAISE EXCEPTION 'sc1_check_failed: server data rights %, browser rights %, policies %, rows %', server_rights, n_browser, n_policies, n_rows;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|created|scholarships|rows|0|service_role_data|INSERT,SELECT,UPDATE|browser_rights|0|rls|true';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the SC-1 release; listings added in the admin are lost with it, so export
-- them first)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP TABLE public.scholarships;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
