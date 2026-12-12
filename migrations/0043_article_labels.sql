-- ============================================================================
-- 0043_article_labels.sql
-- Date: 12 Dec 2026 (LF-1; owner decisions D499, D501)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved LF-1 database step, after a fresh backup and BEFORE the LF-1
-- release is merged, because the release reads and writes the new column
-- (the admin article editor, the import screen, the home "Latest from ..."
-- section and the Articles page). The outcome is recorded in ab-control. Do
-- not run it again: Part B stops itself when the column already exists.
--
-- Why: one piece of content may carry several labels that say where else it
-- appears, on top of its one subject, its qualifications and its sites
-- (D499). The first label is 'latest': the item is shown in the home page's
-- "Latest from ..." section and at the top of the Articles page. The list of
-- known labels lives in the code (lib/article-labels.ts); the code stores
-- only known labels. More labels can be added later without another
-- migration; the rule below only keeps the stored form tidy
-- (at most 10 labels, each 1 to 30 of a-z and '-', starting with a letter).
--
-- What changes: ONLY public.articles gets one new column, labels (a list of
-- short lower-case words), empty for every row, with one CHECK rule. The
-- default is a constant, so no row is rewritten. No existing value, row,
-- table, policy, grant or trigger is changed; nothing is backfilled. The
-- roles anon and authenticated have no rights on articles (migration 0031),
-- so they get none on the new column either; Part B proves it. The server
-- role's table rights already cover a new column; Part B proves it keeps
-- them.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the LF-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the LF-1 release (the release reads and writes this column).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|articles|' || count(*) FROM public.articles;
-- SELECT 'a|published|' || count(*) FROM public.articles WHERE status = 'published';
-- SELECT 'a|labels_column|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'labels';
-- SELECT 'a|labels_rule|' || count(*) FROM pg_constraint WHERE conrelid = 'public.articles'::regclass AND conname = 'articles_labels_format';
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_table_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|browser_column_rights|' || count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.articles'::regclass AND NOT tgisinternal;
-- SELECT 'a|no_category|' || count(*) FROM public.articles WHERE status = 'published' AND (category IS NULL OR btrim(category) = '');
-- SELECT 'a|content_type|' || coalesce(content_type, '(none)') || '|' || count(*) FROM public.articles WHERE status = 'published' GROUP BY content_type ORDER BY 1;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n_cols   integer;
  n_rules  integer;
  n_rights integer;
  n_colr   integer;
  n_server integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'labels';
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.articles'::regclass AND conname = 'articles_labels_format';
  IF n_cols <> 0 OR n_rules <> 0 THEN
    RAISE EXCEPTION 'lf1_stop: labels column % and rule % already exist, expected 0 and 0', n_cols, n_rules;
  END IF;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  IF n_rights <> 0 OR n_colr <> 0 THEN
    RAISE EXCEPTION 'lf1_stop: % browser table rights and % column rights on articles, expected 0', n_rights, n_colr;
  END IF;
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_server <> 3 THEN
    RAISE EXCEPTION 'lf1_stop: service_role has % of SELECT, INSERT, UPDATE on articles, expected 3', n_server;
  END IF;
END $$;

ALTER TABLE public.articles
  ADD COLUMN labels text[] NOT NULL DEFAULT '{}'::text[],
  ADD CONSTRAINT articles_labels_format
    CHECK (cardinality(labels) <= 10
           AND (array_ndims(labels) IS NULL OR array_ndims(labels) = 1)
           AND array_to_string(labels, ',', '!') ~ '^([a-z][a-z-]{0,29}(,[a-z][a-z-]{0,29})*)?$'
           AND cardinality(string_to_array(array_to_string(labels, ',', '!'), ',')) = cardinality(labels));

DO $$
DECLARE
  n_cols     integer;
  n_rules    integer;
  n_labelled integer;
  n_rights   integer;
  n_colr     integer;
  n_server   integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'labels'
     AND data_type = 'ARRAY' AND udt_name = '_text' AND is_nullable = 'NO'
     AND column_default = '''{}''::text[]';
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.articles'::regclass AND contype = 'c' AND conname = 'articles_labels_format';
  SELECT count(*) INTO n_labelled FROM public.articles WHERE cardinality(labels) <> 0;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_cols <> 1 OR n_rules <> 1 OR n_labelled <> 0 OR n_rights <> 0 OR n_colr <> 0 OR n_server <> 3 THEN
    RAISE EXCEPTION 'lf1_check_failed: column %, rule %, labelled %, table rights %, column rights %, server rights %',
      n_cols, n_rules, n_labelled, n_rights, n_colr, n_server;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|added|labels|rule|1|labelled|0|articles|'
       || (SELECT count(*) FROM public.articles);
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the LF-1 release; it removes every label set since — the items themselves,
-- their subjects and their pages stay)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.articles
--   DROP CONSTRAINT articles_labels_format,
--   DROP COLUMN labels;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
