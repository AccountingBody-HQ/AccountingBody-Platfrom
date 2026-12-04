-- ============================================================================
-- 0039_question_explainers.sql
-- Date: 4 Dec 2026 (E4b-1; owner decisions D394, D401)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved E4b-1 database step, after a fresh backup and BEFORE the
-- E4b-1 release is merged. The outcome is recorded in ab-control. Do not run
-- it again: Part B stops itself when the table already exists.
--
-- Why: a question explainer is a full teaching page for ONE practice
-- question (D401): its own public address, its own AI-written title, the
-- blocks it was written in, the safe page HTML made from them on the server,
-- and its quality record (blueprint, prompt id and version, AI model, the
-- quality gate's score), like a Content Studio note (0036). It lives in its
-- own table so the quiz pages, which read public.questions, stay as light as
-- today. Its home site is not stored: it follows its practice set, which
-- follows its study note (D396).
--
-- What changes: ONE new, empty table public.question_explainers, with its
-- rules (CHECKs, one explainer per question, one address per set), row level
-- security switched on with NO policy, and no rights for the browser roles
-- anon and authenticated (the site reads and writes it only on the server
-- with the secret key, like public.questions; migration 0031). No existing
-- table, row, column, policy, grant or trigger is changed.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the E4b-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the E4b-1 release (the release reads this table).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|table|' || count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'question_explainers';
-- SELECT 'a|questions|' || count(*) FROM public.questions;
-- SELECT 'a|question_sets|' || count(*) FROM public.question_sets;
-- SELECT 'a|published_sets|' || count(*) FROM public.question_sets WHERE status = 'published';
-- SELECT 'a|pk_questions_id|' || count(*) FROM pg_index i JOIN pg_attribute t ON t.attrelid = i.indrelid AND t.attnum = i.indkey[0] WHERE i.indrelid = 'public.questions'::regclass AND i.indisprimary AND i.indnatts = 1 AND t.attname = 'id';
-- SELECT 'a|pk_question_sets_id|' || count(*) FROM pg_index i JOIN pg_attribute t ON t.attrelid = i.indrelid AND t.attnum = i.indkey[0] WHERE i.indrelid = 'public.question_sets'::regclass AND i.indisprimary AND i.indnatts = 1 AND t.attname = 'id';
-- SELECT 'a|default_browser_rights|' || count(*) FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace WHERE n.nspname = 'public' AND d.defaclobjtype = 'r' AND (array_to_string(d.defaclacl, ',') ~ '(^|,)(anon|authenticated)=');
-- SELECT 'a|browser_table_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'question_explainers' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|rls|' || coalesce((SELECT relrowsecurity::text FROM pg_class WHERE oid = to_regclass('public.question_explainers')), 'none');
-- SELECT 'a|policies|' || count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'question_explainers';
-- SELECT 'a|rows|' || coalesce((SELECT (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.question_explainers', false, true, '')))[1]::text WHERE to_regclass('public.question_explainers') IS NOT NULL), 'none');


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n_table integer;
  n_pk    integer;
BEGIN
  SELECT count(*) INTO n_table FROM information_schema.tables
   WHERE table_schema = 'public' AND table_name = 'question_explainers';
  IF n_table <> 0 THEN
    RAISE EXCEPTION 'e4b1_stop: public.question_explainers already exists';
  END IF;
  SELECT count(*) INTO n_pk FROM pg_index i
    JOIN pg_attribute t ON t.attrelid = i.indrelid AND t.attnum = i.indkey[0]
   WHERE i.indisprimary AND i.indnatts = 1 AND t.attname = 'id'
     AND i.indrelid IN ('public.questions'::regclass, 'public.question_sets'::regclass);
  IF n_pk <> 2 THEN
    RAISE EXCEPTION 'e4b1_stop: % of the two primary keys (questions.id, question_sets.id) found, expected 2', n_pk;
  END IF;
END $$;

CREATE TABLE public.question_explainers (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id    uuid        NOT NULL REFERENCES public.questions (id) ON DELETE CASCADE,
  set_id         uuid        NOT NULL REFERENCES public.question_sets (id) ON DELETE CASCADE,
  slug           text        NOT NULL,
  title          text        NOT NULL,
  summary        text        NOT NULL,
  content        text        NOT NULL,
  content_blocks jsonb       NOT NULL,
  blueprint      text        NOT NULL,
  prompt_id      text        NOT NULL,
  prompt_version text        NOT NULL,
  model          text        NOT NULL,
  quality_score  smallint    NOT NULL,
  status         text        NOT NULL DEFAULT 'draft',
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_explainers_one_per_question UNIQUE (question_id),
  CONSTRAINT question_explainers_one_address_per_set UNIQUE (set_id, slug),
  CONSTRAINT question_explainers_slug_format
    CHECK (char_length(slug) BETWEEN 1 AND 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT question_explainers_title_length
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 90),
  CONSTRAINT question_explainers_summary_length
    CHECK (char_length(btrim(summary)) BETWEEN 1 AND 300),
  CONSTRAINT question_explainers_content_present
    CHECK (char_length(btrim(content)) > 0),
  CONSTRAINT question_explainers_content_blocks_object
    CHECK (jsonb_typeof(content_blocks) = 'object'),
  CONSTRAINT question_explainers_blueprint_value
    CHECK (blueprint = 'question-explainer'),
  CONSTRAINT question_explainers_prompt_id_format
    CHECK (prompt_id ~ '^[0-9a-f]{16}$'),
  CONSTRAINT question_explainers_prompt_version_length
    CHECK (char_length(prompt_version) BETWEEN 1 AND 200),
  CONSTRAINT question_explainers_model_length
    CHECK (char_length(model) BETWEEN 1 AND 100),
  CONSTRAINT question_explainers_quality_score_range
    CHECK (quality_score BETWEEN 0 AND 100),
  CONSTRAINT question_explainers_status_value
    CHECK (status IN ('draft', 'published')),
  CONSTRAINT question_explainers_published_has_date
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);

ALTER TABLE public.question_explainers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.question_explainers FROM anon, authenticated;

DO $$
DECLARE
  n_cols   integer;
  n_rules  integer;
  n_rows   integer;
  n_rights integer;
  n_pol    integer;
  rls_on   boolean;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'question_explainers';
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.question_explainers'::regclass AND contype IN ('c', 'u')
     AND conname IN ('question_explainers_one_per_question', 'question_explainers_one_address_per_set',
                     'question_explainers_slug_format', 'question_explainers_title_length',
                     'question_explainers_summary_length', 'question_explainers_content_present',
                     'question_explainers_content_blocks_object', 'question_explainers_blueprint_value',
                     'question_explainers_prompt_id_format', 'question_explainers_prompt_version_length',
                     'question_explainers_model_length', 'question_explainers_quality_score_range',
                     'question_explainers_status_value', 'question_explainers_published_has_date');
  SELECT count(*) INTO n_rows FROM public.question_explainers;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'question_explainers'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_pol FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'question_explainers';
  SELECT relrowsecurity INTO rls_on FROM pg_class WHERE oid = 'public.question_explainers'::regclass;
  IF n_cols <> 17 OR n_rules <> 14 OR n_rows <> 0 OR n_rights <> 0 OR n_pol <> 0 OR rls_on IS NOT TRUE THEN
    RAISE EXCEPTION 'e4b1_check_failed: columns %, rules %, rows %, browser rights %, policies %, rls %',
      n_cols, n_rules, n_rows, n_rights, n_pol, rls_on;
  END IF;
END $$;

SELECT 'b|created|question_explainers|columns|17|rules|14|rows|0|browser_rights|0|policies|0|rls|true';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the E4b-1 release; it deletes every explainer made since, so it is run
-- only after a fresh backup)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP TABLE public.question_explainers;
-- COMMIT;
