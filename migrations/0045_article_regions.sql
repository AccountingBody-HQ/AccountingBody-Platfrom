-- ============================================================================
-- 0045_article_regions.sql
-- Date: 13 Dec 2026 (QF-3; owner decisions D532-D536)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved QF-3 database step, after a fresh backup and BEFORE the QF-3
-- release is merged, because the release reads and writes the new column
-- (the admin article editor). The outcome is recorded in ab-control. Do not
-- run it again: Part B stops itself when the column already exists.
--
-- Why: a study note may be written for one region's rules (US tax, one IFRS
-- standard, a UK law). The new column regions lists the markets a note is for
-- (the same codes as the qualification list's market, migration 0044); an
-- empty list means every region, which suits most notes. A qualification will
-- show a note when the list is empty or holds its market (QF-2, QF-4).
-- Practice sets follow their note, so question_sets gets no column.
--
-- The values set here come from the owner-approved sort of December 2026
-- (read-only jobs QF3-READ, QF3-US and QF3-UK): of 2,019 published notes, 28
-- are about US-only rules, 17 teach one IFRS standard (UK & International,
-- Canada, Australia & New Zealand) and 5 are about UK-only matters (UK &
-- International); every other note keeps the empty list (all regions).
--
-- What changes: ONLY public.articles gets one new column, regions, empty for
-- every row, with one CHECK rule; then 50 named published notes get their
-- regions. The default is a constant, so no other row is rewritten. No other
-- value, table, policy, grant or trigger is changed. The roles anon and
-- authenticated have no rights on articles (migration 0031); Part B proves
-- they get none on the new column. Part B proves the server role keeps its
-- table rights.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the QF-3 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the QF-3 release (the release reads and writes this column).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|articles|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') FROM public.articles;
-- SELECT 'a|regions_column|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'regions';
-- SELECT 'a|regions_rule|' || count(*) FROM pg_constraint WHERE conrelid = 'public.articles'::regclass AND conname = 'articles_regions_known';
-- SELECT 'a|named_published|us|' || (SELECT count(*) FROM public.articles WHERE status = 'published' AND slug = ANY (ARRAY['abusive-tax-shelter', 'accounting-for-pass-through-contribution', 'adjusted-gross-income-agi', 'c-corporation-guide-structure-taxation-and-key-benefits', 'capital-improvement-guide', 'fair-value-option', 'fiduciary-accounting', 'financial-accounting-standards-board-fasb', 'gaap-codification-explained-a-guide-to-u-s-accounting-standards', 'gaap-hierarchy', 'garnishment-guide', 'gas-guzzler-tax', 'generally-accepted-accounting-principles-gaap', 'generally-accepted-auditing-standards-gaas', 'half-year-convention', 'implicit-service-period', 'imputed-interest-guide', 'incentive-stock-options-isos', 'limited-liability-company-llc', 'macrs-depreciation', 'management-discussion-and-analysis-mda', 'offering-circular', 'passive-foreign-investment-company', 's-corporation', 'tax-anticipation-notes', 'wash-sale', 'yankee-bond', 'yankee-market']::text[])) || '|ifrs|' || (SELECT count(*) FROM public.articles WHERE status = 'published' AND slug = ANY (ARRAY['base-currency-explained-what-it-is-and-how-it-works-in-accounting-and-finance', 'blockchain-in-accounting-distributed-ledgers-financial-reporting-and-audit-implications', 'capital-lease-accounting', 'compound-instruments', 'disposal-of-revalued-non-current-asset', 'intangible-assets-development-spending-and-amortisation', 'intangibles-and-development-costs', 'international-financial-reporting-standard-ifrs-regulatory-system', 'investment-property-accounting', 'joint-arrangement', 'non-current-asset-revaluation', 'onerous-contract', 'provisions-accounting', 'provisions-and-contingencies', 'provisions-and-other-liabilities-recognition-and-reporting', 'revaluation-reserve', 'understanding-tax-positions-navigating-risk-compliance-and-reporting']::text[])) || '|uk|' || (SELECT count(*) FROM public.articles WHERE status = 'published' AND slug = ANY (ARRAY['leasehold', 'open-ended-investment-company', 'open-ended-investment-company-oeic', 'value-added-tax', 'vat-sales-tax-recording-reporting-and-cash-impact']::text[]));
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_table_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|browser_column_rights|' || count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'articles' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.articles'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TEMP TABLE qf3_regions (slug text PRIMARY KEY, regions text[] NOT NULL) ON COMMIT DROP;
INSERT INTO qf3_regions (slug, regions)
  SELECT unnest(ARRAY[
    'abusive-tax-shelter', 'accounting-for-pass-through-contribution', 'adjusted-gross-income-agi',
    'c-corporation-guide-structure-taxation-and-key-benefits', 'capital-improvement-guide',
    'fair-value-option', 'fiduciary-accounting', 'financial-accounting-standards-board-fasb',
    'gaap-codification-explained-a-guide-to-u-s-accounting-standards', 'gaap-hierarchy', 'garnishment-guide',
    'gas-guzzler-tax', 'generally-accepted-accounting-principles-gaap',
    'generally-accepted-auditing-standards-gaas', 'half-year-convention', 'implicit-service-period',
    'imputed-interest-guide', 'incentive-stock-options-isos', 'limited-liability-company-llc',
    'macrs-depreciation', 'management-discussion-and-analysis-mda', 'offering-circular',
    'passive-foreign-investment-company', 's-corporation', 'tax-anticipation-notes', 'wash-sale',
    'yankee-bond', 'yankee-market'
  ]::text[]), ARRAY['us']::text[];
INSERT INTO qf3_regions (slug, regions)
  SELECT unnest(ARRAY[
    'base-currency-explained-what-it-is-and-how-it-works-in-accounting-and-finance',
    'blockchain-in-accounting-distributed-ledgers-financial-reporting-and-audit-implications',
    'capital-lease-accounting', 'compound-instruments', 'disposal-of-revalued-non-current-asset',
    'intangible-assets-development-spending-and-amortisation', 'intangibles-and-development-costs',
    'international-financial-reporting-standard-ifrs-regulatory-system', 'investment-property-accounting',
    'joint-arrangement', 'non-current-asset-revaluation', 'onerous-contract', 'provisions-accounting',
    'provisions-and-contingencies', 'provisions-and-other-liabilities-recognition-and-reporting',
    'revaluation-reserve', 'understanding-tax-positions-navigating-risk-compliance-and-reporting'
  ]::text[]), ARRAY['uk-international', 'canada', 'australia-nz']::text[];
INSERT INTO qf3_regions (slug, regions)
  SELECT unnest(ARRAY[
    'leasehold', 'open-ended-investment-company', 'open-ended-investment-company-oeic', 'value-added-tax',
    'vat-sales-tax-recording-reporting-and-cash-impact'
  ]::text[]), ARRAY['uk-international']::text[];

DO $$
DECLARE
  n_cols   integer;
  n_rules  integer;
  n_named  integer;
  n_found  integer;
  n_rights integer;
  n_colr   integer;
  n_server integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'regions';
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.articles'::regclass AND conname = 'articles_regions_known';
  IF n_cols <> 0 OR n_rules <> 0 THEN
    RAISE EXCEPTION 'qf3_stop: regions column % and rule % already exist, expected 0 and 0', n_cols, n_rules;
  END IF;
  SELECT count(*) INTO n_named FROM qf3_regions;
  SELECT count(*) INTO n_found FROM public.articles a JOIN qf3_regions r ON r.slug = a.slug WHERE a.status = 'published';
  IF n_named <> 50 OR n_found <> 50 THEN
    RAISE EXCEPTION 'qf3_stop: % named notes, % found published, expected 50 and 50', n_named, n_found;
  END IF;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  IF n_rights <> 0 OR n_colr <> 0 THEN
    RAISE EXCEPTION 'qf3_stop: % browser table rights and % column rights on articles, expected 0', n_rights, n_colr;
  END IF;
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_server <> 3 THEN
    RAISE EXCEPTION 'qf3_stop: service_role has % of SELECT, INSERT, UPDATE on articles, expected 3', n_server;
  END IF;
END $$;

ALTER TABLE public.articles
  ADD COLUMN regions text[] NOT NULL DEFAULT '{}'::text[],
  ADD CONSTRAINT articles_regions_known
    CHECK (regions <@ ARRAY['uk-international', 'us', 'canada', 'australia-nz']::text[]
           AND (array_ndims(regions) IS NULL OR array_ndims(regions) = 1)
           AND array_position(regions, NULL) IS NULL
           AND cardinality(array_positions(regions, 'uk-international')) <= 1
           AND cardinality(array_positions(regions, 'us')) <= 1
           AND cardinality(array_positions(regions, 'canada')) <= 1
           AND cardinality(array_positions(regions, 'australia-nz')) <= 1);

UPDATE public.articles a
   SET regions = r.regions
  FROM qf3_regions r
 WHERE r.slug = a.slug AND a.status = 'published';

DO $$
DECLARE
  n_cols     integer;
  n_rules    integer;
  n_us       integer;
  n_ifrs     integer;
  n_uk       integer;
  n_set      integer;
  n_rights   integer;
  n_colr     integer;
  n_server   integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'regions'
     AND data_type = 'ARRAY' AND udt_name = '_text' AND is_nullable = 'NO'
     AND column_default = '''{}''::text[]';
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.articles'::regclass AND contype = 'c' AND conname = 'articles_regions_known';
  SELECT count(*) INTO n_us FROM public.articles WHERE regions = ARRAY['us']::text[];
  SELECT count(*) INTO n_ifrs FROM public.articles WHERE regions = ARRAY['uk-international', 'canada', 'australia-nz']::text[];
  SELECT count(*) INTO n_uk FROM public.articles WHERE regions = ARRAY['uk-international']::text[];
  SELECT count(*) INTO n_set FROM public.articles WHERE cardinality(regions) <> 0;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'articles'
     AND grantee IN ('anon', 'authenticated');
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.articles'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_cols <> 1 OR n_rules <> 1 OR n_us <> 28 OR n_ifrs <> 17 OR n_uk <> 5 OR n_set <> 50
     OR n_rights <> 0 OR n_colr <> 0 OR n_server <> 3 THEN
    RAISE EXCEPTION 'qf3_check_failed: column %, rule %, us %, ifrs %, uk %, set %, table rights %, column rights %, server rights %',
      n_cols, n_rules, n_us, n_ifrs, n_uk, n_set, n_rights, n_colr, n_server;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|added|regions|rule|1|us|28|ifrs|17|uk|5|set|50|articles|'
       || (SELECT count(*) FROM public.articles);
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, together with a rollback of
-- the QF-3 release; it removes every region set since - the notes, their
-- subjects and their pages stay)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.articles
--   DROP CONSTRAINT articles_regions_known,
--   DROP COLUMN regions;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
