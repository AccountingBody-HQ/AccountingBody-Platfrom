-- ============================================================================
-- 0036_articles_engine_registry.sql
-- Date: 2 Dec 2026 (E3; owner decisions D373, D383)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved E3 database step, after a fresh backup and BEFORE the E3
-- release is merged, so the Content Studio can publish study notes and
-- guides with their record. The outcome is recorded in ab-control. Do not run
-- it again: Part B stops itself when any of the seven columns already exists.
--
-- Why: a study note or guide made in the Content Studio keeps the blocks it
-- was written in (the page itself is the safe HTML made from them, in the
-- content column as today) and its quality record: the blueprint, the prompt
-- (id and version), the AI model, the quality gate's score and, for tax, the
-- date the rules are written as at (D373, the registry; D383). Notes made
-- before have no record.
--
-- What changes: ONLY public.articles gets seven new, empty (NULL) columns
-- and six CHECK rules on them. No existing value, row, table, policy, grant
-- or trigger is changed; nothing is backfilled; no column gets a default, so
-- no row is rewritten. The roles anon and authenticated have no rights on
-- articles (migration 0031), so they get none on the new columns either;
-- Part B proves it.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the E3 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the E3 release (the release writes these columns).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|articles|' || count(*) FROM public.articles;
-- SELECT 'a|published|' || count(*) FROM public.articles WHERE status = 'published';
-- SELECT 'a|engine_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'articles' AND column_name IN ('content_blocks', 'blueprint', 'prompt_id', 'prompt_version', 'model', 'quality_score', 'valid_as_at');
-- SELECT 'a|engine_rules|' || count(*) FROM pg_constraint WHERE conrelid = 'public.articles'::regclass AND conname IN ('articles_content_blocks_object', 'articles_blueprint_format', 'articles_prompt_id_format', 'articles_prompt_version_length', 'articles_model_length', 'articles_quality_score_range');
-- SELECT 'a|browser_table_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|browser_column_rights|' || count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|unique_slug|' || count(*) FROM pg_index i JOIN pg_attribute t ON t.attrelid = i.indrelid AND t.attnum = i.indkey[0] WHERE i.indrelid = 'public.articles'::regclass AND i.indisunique AND i.indnatts = 1 AND t.attname = 'slug';
-- SELECT 'a|unique_content_id|' || count(*) FROM pg_index i JOIN pg_attribute t ON t.attrelid = i.indrelid AND t.attnum = i.indkey[0] WHERE i.indrelid = 'public.articles'::regclass AND i.indisunique AND i.indnatts = 1 AND t.attname = 'content_id';
-- SELECT 'a|ce_classes_in_old_notes|' || count(*) FROM public.articles WHERE content ~ 'class="([^"]*[[:space:]])?ce-[a-z_]+';
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.articles'::regclass AND NOT tgisinternal;
-- SELECT 'a|category|' || coalesce(category, '(none)') || '|' || count(*) FROM public.articles WHERE status = 'published' GROUP BY category ORDER BY 1;
-- SELECT 'a|eticpa|' || eticpa_level || '|' || coalesce(eticpa_module, '(none)') || '|' || coalesce(category, '(none)') || '|' || count(*) FROM public.articles WHERE status = 'published' AND eticpa_level IS NOT NULL GROUP BY eticpa_level, eticpa_module, category ORDER BY 1;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n_cols   integer;
  n_rights integer;
  n_colr   integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND column_name IN ('content_blocks', 'blueprint', 'prompt_id', 'prompt_version', 'model', 'quality_score', 'valid_as_at');
  IF n_cols <> 0 THEN
    RAISE EXCEPTION 'e3_stop: % of the seven columns already exist, expected 0', n_cols;
  END IF;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  IF n_rights <> 0 OR n_colr <> 0 THEN
    RAISE EXCEPTION 'e3_stop: % browser table rights and % column rights on articles, expected 0', n_rights, n_colr;
  END IF;
END $$;

ALTER TABLE public.articles
  ADD COLUMN content_blocks jsonb,
  ADD COLUMN blueprint      text,
  ADD COLUMN prompt_id      text,
  ADD COLUMN prompt_version text,
  ADD COLUMN model          text,
  ADD COLUMN quality_score  smallint,
  ADD COLUMN valid_as_at    date,
  ADD CONSTRAINT articles_content_blocks_object
    CHECK (content_blocks IS NULL OR jsonb_typeof(content_blocks) = 'object'),
  ADD CONSTRAINT articles_blueprint_format
    CHECK (blueprint IS NULL OR blueprint ~ '^[a-z][a-z-]{0,39}$'),
  ADD CONSTRAINT articles_prompt_id_format
    CHECK (prompt_id IS NULL OR prompt_id ~ '^[0-9a-f]{16}$'),
  ADD CONSTRAINT articles_prompt_version_length
    CHECK (prompt_version IS NULL OR char_length(prompt_version) BETWEEN 1 AND 200),
  ADD CONSTRAINT articles_model_length
    CHECK (model IS NULL OR char_length(model) BETWEEN 1 AND 100),
  ADD CONSTRAINT articles_quality_score_range
    CHECK (quality_score IS NULL OR quality_score BETWEEN 0 AND 100);

DO $$
DECLARE
  n_cols   integer;
  n_rules  integer;
  n_filled integer;
  n_rights integer;
  n_colr   integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND column_name IN ('content_blocks', 'blueprint', 'prompt_id', 'prompt_version', 'model', 'quality_score', 'valid_as_at')
     AND is_nullable = 'YES' AND column_default IS NULL;
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.articles'::regclass AND contype = 'c'
     AND conname IN ('articles_content_blocks_object', 'articles_blueprint_format', 'articles_prompt_id_format',
                     'articles_prompt_version_length', 'articles_model_length', 'articles_quality_score_range');
  SELECT count(*) INTO n_filled FROM public.articles
   WHERE content_blocks IS NOT NULL OR blueprint IS NOT NULL OR prompt_id IS NOT NULL OR prompt_version IS NOT NULL
      OR model IS NOT NULL OR quality_score IS NOT NULL OR valid_as_at IS NOT NULL;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  IF n_cols <> 7 OR n_rules <> 6 OR n_filled <> 0 OR n_rights <> 0 OR n_colr <> 0 THEN
    RAISE EXCEPTION 'e3_check_failed: columns %, rules %, filled %, table rights %, column rights %',
      n_cols, n_rules, n_filled, n_rights, n_colr;
  END IF;
END $$;

SELECT 'b|added|columns|7|rules|6|filled|0|articles|'
       || (SELECT count(*) FROM public.articles);
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the E3 release; it removes the blocks and the record of every note made
-- since — their pages stay, because the page is the content column)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.articles
--   DROP CONSTRAINT articles_quality_score_range,
--   DROP CONSTRAINT articles_model_length,
--   DROP CONSTRAINT articles_prompt_version_length,
--   DROP CONSTRAINT articles_prompt_id_format,
--   DROP CONSTRAINT articles_blueprint_format,
--   DROP CONSTRAINT articles_content_blocks_object,
--   DROP COLUMN valid_as_at,
--   DROP COLUMN quality_score,
--   DROP COLUMN model,
--   DROP COLUMN prompt_version,
--   DROP COLUMN prompt_id,
--   DROP COLUMN blueprint,
--   DROP COLUMN content_blocks;
-- COMMIT;
