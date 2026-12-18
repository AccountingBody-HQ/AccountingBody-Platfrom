-- ============================================================================
-- 0047_topics_and_papers.sql
-- Date: 17 Dec 2026 (TP-1; owner decisions D602-D605) — DRAFT, not briefed
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved TP-1 database step, after a fresh backup and BEFORE the TP-1
-- release is merged. The outcome is recorded in ab-control. Do not run it
-- again: Part B stops itself when a new table or column already exists.
--
-- Why: practice and notes are shown by exam paper without tagging any note
-- to a paper (D602). Every note and practice set carries 1-3 (sets 1-2)
-- TOPICS; every paper is a list of topics; a paper's content is computed.
-- New papers, new qualifications and syllabus changes are admin edits only.
--
-- What changes:
--  1. NEW table public.study_topics — one row per topic: fixed address part
--     (slug), its subject (a subject row of study_subjects), display name,
--     order, shown. Filled with the 152 approved topics.
--  2. NEW table public.qualification_papers — one row per exam paper: slug,
--     its qualification (an exam-body row of study_subjects), code, name,
--     stage, order, shown, topics (the paper's topic list; empty until TP-2).
--     Filled with 82 papers (65 shown; the rest are the 2027 papers,
--     hidden until they start, D603).
--  3. public.articles and public.question_sets each get `topics text[]`
--     (default empty; no row rewritten) with a CHECK rule (format, at most
--     3 / 2 topics; repeats are removed by the code that saves them).
--  Both new tables: row level security on, no policy, no right for the
--  browser roles; service_role gets exactly SELECT, INSERT, UPDATE (a topic
--  or paper is hidden, never deleted; slugs never change, so stored topic
--  lists stay valid). No other table, row, policy, grant or trigger changes.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the TP-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the TP-1 release.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|tables|' || (to_regclass('public.study_topics') IS NOT NULL) || '|' || (to_regclass('public.qualification_papers') IS NOT NULL);
-- SELECT 'a|topics_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('articles', 'question_sets') AND column_name = 'topics';
-- SELECT 'a|subjects|' || coalesce(string_agg(slug, ',' ORDER BY slug), '') FROM public.study_subjects WHERE kind = 'subject';
-- SELECT 'a|exam_bodies|' || coalesce(string_agg(slug, ',' ORDER BY slug), '') FROM public.study_subjects WHERE kind = 'exam-body';
-- SELECT 'a|articles|' || count(*) || '|question_sets|' || (SELECT count(*) FROM public.question_sets) FROM public.articles;
-- SELECT 'a|browser_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name IN ('articles', 'question_sets', 'study_subjects') AND grantee IN ('anon', 'authenticated');


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  n_cols  integer;
  missing text;
  n_brow  integer;
BEGIN
  IF to_regclass('public.study_topics') IS NOT NULL OR to_regclass('public.qualification_papers') IS NOT NULL THEN
    RAISE EXCEPTION 'tp1_stop: a new table already exists';
  END IF;
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name IN ('articles', 'question_sets') AND column_name = 'topics';
  IF n_cols <> 0 THEN
    RAISE EXCEPTION 'tp1_stop: % topics columns already exist, expected 0', n_cols;
  END IF;
  SELECT string_agg(s, ',' ORDER BY s) INTO missing FROM unnest(ARRAY[
      'financial-accounting', 'management-accounting', 'financial-management', 'financial-market',
      'audit-assurance', 'taxation', 'business-management', 'economics']) AS s
   WHERE NOT EXISTS (SELECT 1 FROM public.study_subjects WHERE slug = s AND kind = 'subject');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'tp1_stop: subject rows missing: %', missing;
  END IF;
  SELECT string_agg(s, ',' ORDER BY s) INTO missing FROM unnest(ARRAY['acca', 'cima', 'aat', 'icaew', 'us-cpa']) AS s
   WHERE NOT EXISTS (SELECT 1 FROM public.study_subjects WHERE slug = s AND kind = 'exam-body');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'tp1_stop: exam-body rows missing: %', missing;
  END IF;
  SELECT count(*) INTO n_brow FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name IN ('articles', 'question_sets') AND grantee IN ('anon', 'authenticated');
  IF n_brow <> 0 THEN
    RAISE EXCEPTION 'tp1_stop: % browser rights on articles/question_sets, expected 0', n_brow;
  END IF;
END $$;

CREATE TABLE public.study_topics (
  slug         text        PRIMARY KEY,
  subject_slug text        NOT NULL REFERENCES public.study_subjects (slug),
  name         text        NOT NULL,
  sort_order   integer     NOT NULL,
  shown        boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_topics_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  CONSTRAINT study_topics_name CHECK (char_length(name) BETWEEN 1 AND 60 AND name = btrim(name)),
  CONSTRAINT study_topics_sort_order CHECK (sort_order BETWEEN 1 AND 999)
);

CREATE TABLE public.qualification_papers (
  slug               text        PRIMARY KEY,
  qualification_slug text        NOT NULL REFERENCES public.study_subjects (slug),
  code               text        NOT NULL DEFAULT '',
  name               text        NOT NULL,
  stage              text        NOT NULL DEFAULT '',
  sort_order         integer     NOT NULL,
  shown              boolean     NOT NULL DEFAULT true,
  topics             text[]      NOT NULL DEFAULT '{}'::text[],
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qualification_papers_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
  CONSTRAINT qualification_papers_code CHECK (code ~ '^[A-Z0-9]{0,8}$'),
  CONSTRAINT qualification_papers_name CHECK (char_length(name) BETWEEN 1 AND 100 AND name = btrim(name)),
  CONSTRAINT qualification_papers_stage CHECK (char_length(stage) <= 80 AND stage = btrim(stage)),
  CONSTRAINT qualification_papers_sort_order CHECK (sort_order BETWEEN 1 AND 999),
  CONSTRAINT qualification_papers_topics CHECK (
    cardinality(topics) <= 80
    AND (array_ndims(topics) IS NULL OR array_ndims(topics) = 1)
    AND array_position(topics, NULL) IS NULL
    AND array_to_string(topics, ' ') ~ '^([a-z0-9]+(-[a-z0-9]+)*( [a-z0-9]+(-[a-z0-9]+)*)*)?$'
    AND cardinality(string_to_array(nullif(array_to_string(topics, ' '), ''), ' ')) IS NOT DISTINCT FROM nullif(cardinality(topics), 0))
);

ALTER TABLE public.study_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qualification_papers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.study_topics, public.qualification_papers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.study_topics, public.qualification_papers TO service_role;

ALTER TABLE public.articles
  ADD COLUMN topics text[] NOT NULL DEFAULT '{}'::text[],
  ADD CONSTRAINT articles_topics_format CHECK (
    cardinality(topics) <= 3
    AND (array_ndims(topics) IS NULL OR array_ndims(topics) = 1)
    AND array_position(topics, NULL) IS NULL
    AND array_to_string(topics, ' ') ~ '^([a-z0-9]+(-[a-z0-9]+)*( [a-z0-9]+(-[a-z0-9]+)*)*)?$'
    AND cardinality(string_to_array(nullif(array_to_string(topics, ' '), ''), ' ')) IS NOT DISTINCT FROM nullif(cardinality(topics), 0));

ALTER TABLE public.question_sets
  ADD COLUMN topics text[] NOT NULL DEFAULT '{}'::text[],
  ADD CONSTRAINT question_sets_topics_format CHECK (
    cardinality(topics) <= 2
    AND (array_ndims(topics) IS NULL OR array_ndims(topics) = 1)
    AND array_position(topics, NULL) IS NULL
    AND array_to_string(topics, ' ') ~ '^([a-z0-9]+(-[a-z0-9]+)*( [a-z0-9]+(-[a-z0-9]+)*)*)?$'
    AND cardinality(string_to_array(nullif(array_to_string(topics, ' '), ''), ' ')) IS NOT DISTINCT FROM nullif(cardinality(topics), 0));

INSERT INTO public.study_topics (slug, subject_slug, name, sort_order) VALUES
  ('accounting-principles-and-concepts', 'financial-accounting', 'Accounting principles and concepts', 1),
  ('conceptual-framework', 'financial-accounting', 'Conceptual framework', 2),
  ('double-entry-bookkeeping', 'financial-accounting', 'Double-entry bookkeeping', 3),
  ('books-of-prime-entry', 'financial-accounting', 'Books of prime entry', 4),
  ('sales-and-purchase-ledgers', 'financial-accounting', 'Sales and purchase ledgers', 5),
  ('control-accounts', 'financial-accounting', 'Control accounts', 6),
  ('bank-reconciliations', 'financial-accounting', 'Bank reconciliations', 7),
  ('journals-and-error-correction', 'financial-accounting', 'Journals and error correction', 8),
  ('trial-balance', 'financial-accounting', 'Trial balance', 9),
  ('accruals-and-prepayments', 'financial-accounting', 'Accruals and prepayments', 10),
  ('irrecoverable-debts-and-allowances', 'financial-accounting', 'Irrecoverable debts and allowances', 11),
  ('inventory', 'financial-accounting', 'Inventory', 12),
  ('property-plant-and-equipment', 'financial-accounting', 'Property, plant and equipment', 13),
  ('depreciation', 'financial-accounting', 'Depreciation', 14),
  ('intangible-assets', 'financial-accounting', 'Intangible assets', 15),
  ('impairment-of-assets', 'financial-accounting', 'Impairment of assets', 16),
  ('leases', 'financial-accounting', 'Leases', 17),
  ('revenue-from-contracts', 'financial-accounting', 'Revenue from contracts', 18),
  ('provisions-and-contingencies', 'financial-accounting', 'Provisions and contingencies', 19),
  ('events-after-the-reporting-period', 'financial-accounting', 'Events after the reporting period', 20),
  ('financial-instruments', 'financial-accounting', 'Financial instruments', 21),
  ('income-taxes-and-deferred-tax', 'financial-accounting', 'Income taxes and deferred tax', 22),
  ('employee-benefits', 'financial-accounting', 'Employee benefits', 23),
  ('share-based-payment', 'financial-accounting', 'Share-based payment', 24),
  ('foreign-currency', 'financial-accounting', 'Foreign currency', 25),
  ('statement-of-financial-position', 'financial-accounting', 'Statement of financial position', 26),
  ('statement-of-profit-or-loss', 'financial-accounting', 'Statement of profit or loss', 27),
  ('statement-of-cash-flows', 'financial-accounting', 'Statement of cash flows', 28),
  ('statement-of-changes-in-equity', 'financial-accounting', 'Statement of changes in equity', 29),
  ('group-accounts-and-consolidation', 'financial-accounting', 'Group accounts and consolidation', 30),
  ('associates-and-joint-arrangements', 'financial-accounting', 'Associates and joint arrangements', 31),
  ('interpretation-of-financial-statements', 'financial-accounting', 'Interpretation of financial statements', 32),
  ('earnings-per-share', 'financial-accounting', 'Earnings per share', 33),
  ('sustainability-and-integrated-reporting', 'financial-accounting', 'Sustainability and integrated reporting', 34),
  ('us-gaap-for-state-and-local-government', 'financial-accounting', 'US GAAP for state and local government', 35),
  ('not-for-profit-accounting', 'financial-accounting', 'Not-for-profit accounting', 36),
  ('cost-classification-and-behaviour', 'management-accounting', 'Cost classification and behaviour', 1),
  ('materials-and-labour-costs', 'management-accounting', 'Materials and labour costs', 2),
  ('overheads-and-absorption-costing', 'management-accounting', 'Overheads and absorption costing', 3),
  ('marginal-costing', 'management-accounting', 'Marginal costing', 4),
  ('activity-based-costing', 'management-accounting', 'Activity-based costing', 5),
  ('job-batch-and-process-costing', 'management-accounting', 'Job, batch and process costing', 6),
  ('service-costing', 'management-accounting', 'Service costing', 7),
  ('cost-volume-profit-analysis', 'management-accounting', 'Cost-volume-profit analysis', 8),
  ('relevant-costing-and-decisions', 'management-accounting', 'Relevant costing and decisions', 9),
  ('limiting-factors-and-linear-programming', 'management-accounting', 'Limiting factors and linear programming', 10),
  ('pricing-decisions', 'management-accounting', 'Pricing decisions', 11),
  ('budgeting', 'management-accounting', 'Budgeting', 12),
  ('forecasting-techniques', 'management-accounting', 'Forecasting techniques', 13),
  ('standard-costing', 'management-accounting', 'Standard costing', 14),
  ('variance-analysis', 'management-accounting', 'Variance analysis', 15),
  ('performance-measurement', 'management-accounting', 'Performance measurement', 16),
  ('divisional-performance-and-transfer-pricing', 'management-accounting', 'Divisional performance and transfer pricing', 17),
  ('balanced-scorecard-and-non-financial-measures', 'management-accounting', 'Balanced scorecard and non-financial measures', 18),
  ('risk-and-uncertainty-in-decisions', 'management-accounting', 'Risk and uncertainty in decisions', 19),
  ('environmental-management-accounting', 'management-accounting', 'Environmental management accounting', 20),
  ('modern-costing-techniques-target-life-cycle-throughput', 'management-accounting', 'Modern costing techniques (target, life-cycle, throughput)', 21),
  ('learning-curves', 'management-accounting', 'Learning curves', 22),
  ('data-analytics-for-management-accounting', 'management-accounting', 'Data analytics for management accounting', 23),
  ('inventory-control', 'management-accounting', 'Inventory control', 24),
  ('financial-management-objectives', 'financial-management', 'Financial management objectives', 1),
  ('working-capital-management', 'financial-management', 'Working capital management', 2),
  ('cash-management', 'financial-management', 'Cash management', 3),
  ('receivables-and-payables-management', 'financial-management', 'Receivables and payables management', 4),
  ('investment-appraisal-npv-and-irr', 'financial-management', 'Investment appraisal (NPV and IRR)', 5),
  ('payback-and-arr', 'financial-management', 'Payback and ARR', 6),
  ('capital-rationing', 'financial-management', 'Capital rationing', 7),
  ('sources-of-finance', 'financial-management', 'Sources of finance', 8),
  ('cost-of-capital', 'financial-management', 'Cost of capital', 9),
  ('capital-structure', 'financial-management', 'Capital structure', 10),
  ('dividend-policy', 'financial-management', 'Dividend policy', 11),
  ('business-valuation', 'financial-management', 'Business valuation', 12),
  ('mergers-and-acquisitions', 'financial-management', 'Mergers and acquisitions', 13),
  ('foreign-exchange-risk', 'financial-management', 'Foreign exchange risk', 14),
  ('interest-rate-risk', 'financial-management', 'Interest rate risk', 15),
  ('risk-management-and-hedging', 'financial-management', 'Risk management and hedging', 16),
  ('islamic-finance', 'financial-management', 'Islamic finance', 17),
  ('corporate-reconstruction', 'financial-management', 'Corporate reconstruction', 18),
  ('ratio-analysis-for-finance-decisions', 'financial-management', 'Ratio analysis for finance decisions', 19),
  ('treasury-management', 'financial-management', 'Treasury management', 20),
  ('financial-markets-and-institutions', 'financial-market', 'Financial markets and institutions', 1),
  ('money-and-capital-markets', 'financial-market', 'Money and capital markets', 2),
  ('equity-markets', 'financial-market', 'Equity markets', 3),
  ('bond-markets', 'financial-market', 'Bond markets', 4),
  ('derivatives', 'financial-market', 'Derivatives', 5),
  ('investment-portfolios', 'financial-market', 'Investment portfolios', 6),
  ('market-efficiency', 'financial-market', 'Market efficiency', 7),
  ('financial-regulation', 'financial-market', 'Financial regulation', 8),
  ('audit-framework-and-regulation', 'audit-assurance', 'Audit framework and regulation', 1),
  ('professional-ethics-in-audit', 'audit-assurance', 'Professional ethics in audit', 2),
  ('corporate-governance', 'audit-assurance', 'Corporate governance', 3),
  ('internal-audit', 'audit-assurance', 'Internal audit', 4),
  ('audit-planning-and-risk-assessment', 'audit-assurance', 'Audit planning and risk assessment', 5),
  ('materiality', 'audit-assurance', 'Materiality', 6),
  ('internal-controls', 'audit-assurance', 'Internal controls', 7),
  ('audit-evidence-and-procedures', 'audit-assurance', 'Audit evidence and procedures', 8),
  ('sampling', 'audit-assurance', 'Sampling', 9),
  ('audit-of-specific-balances', 'audit-assurance', 'Audit of specific balances', 10),
  ('data-analytics-in-audit', 'audit-assurance', 'Data analytics in audit', 11),
  ('group-audits', 'audit-assurance', 'Group audits', 12),
  ('going-concern', 'audit-assurance', 'Going concern', 13),
  ('written-representations', 'audit-assurance', 'Written representations', 14),
  ('audit-reports', 'audit-assurance', 'Audit reports', 15),
  ('other-assurance-engagements', 'audit-assurance', 'Other assurance engagements', 16),
  ('information-systems-audit-and-controls', 'audit-assurance', 'Information systems audit and controls', 17),
  ('fraud-and-error', 'audit-assurance', 'Fraud and error', 18),
  ('tax-principles-and-systems', 'taxation', 'Tax principles and systems', 1),
  ('income-tax', 'taxation', 'Income tax', 2),
  ('national-insurance', 'taxation', 'National insurance', 3),
  ('capital-gains-tax', 'taxation', 'Capital gains tax', 4),
  ('inheritance-tax', 'taxation', 'Inheritance tax', 5),
  ('corporation-tax', 'taxation', 'Corporation tax', 6),
  ('value-added-tax', 'taxation', 'Value added tax', 7),
  ('tax-administration-and-compliance', 'taxation', 'Tax administration and compliance', 8),
  ('tax-planning', 'taxation', 'Tax planning', 9),
  ('international-tax', 'taxation', 'International tax', 10),
  ('us-federal-individual-tax', 'taxation', 'US federal individual tax', 11),
  ('us-federal-entity-tax', 'taxation', 'US federal entity tax', 12),
  ('us-property-transactions-and-basis', 'taxation', 'US property transactions and basis', 13),
  ('us-tax-procedures-and-ethics', 'taxation', 'US tax procedures and ethics', 14),
  ('withholding-and-payroll-taxes', 'taxation', 'Withholding and payroll taxes', 15),
  ('ethiopian-income-tax', 'taxation', 'Ethiopian income tax', 16),
  ('ethiopian-vat-and-excise', 'taxation', 'Ethiopian VAT and excise', 17),
  ('transfer-pricing-tax', 'taxation', 'Transfer pricing (tax)', 18),
  ('indirect-taxes-general', 'taxation', 'Indirect taxes (general)', 19),
  ('tax-ethics', 'taxation', 'Tax ethics', 20),
  ('business-organisation-and-structure', 'business-management', 'Business organisation and structure', 1),
  ('business-environment-pestel', 'business-management', 'Business environment (PESTEL)', 2),
  ('strategy-and-strategic-analysis', 'business-management', 'Strategy and strategic analysis', 3),
  ('competitive-strategy', 'business-management', 'Competitive strategy', 4),
  ('change-management', 'business-management', 'Change management', 5),
  ('project-management', 'business-management', 'Project management', 6),
  ('leadership-and-people-management', 'business-management', 'Leadership and people management', 7),
  ('marketing', 'business-management', 'Marketing', 8),
  ('operations-and-supply-chain', 'business-management', 'Operations and supply chain', 9),
  ('risk-management-enterprise', 'business-management', 'Risk management (enterprise)', 10),
  ('corporate-governance-and-stakeholders', 'business-management', 'Corporate governance and stakeholders', 11),
  ('business-ethics', 'business-management', 'Business ethics', 12),
  ('sustainability-and-esg', 'business-management', 'Sustainability and ESG', 13),
  ('business-law-contract', 'business-management', 'Business law: contract', 14),
  ('business-law-companies', 'business-management', 'Business law: companies', 15),
  ('business-law-employment', 'business-management', 'Business law: employment', 16),
  ('information-technology-and-cybersecurity', 'business-management', 'Information technology and cybersecurity', 17),
  ('data-analytics-and-ai-in-business', 'business-management', 'Data analytics and AI in business', 18),
  ('digital-transformation', 'business-management', 'Digital transformation', 19),
  ('communication-and-professional-skills', 'business-management', 'Communication and professional skills', 20),
  ('microeconomics', 'economics', 'Microeconomics', 1),
  ('macroeconomics', 'economics', 'Macroeconomics', 2),
  ('market-structures', 'economics', 'Market structures', 3),
  ('monetary-and-fiscal-policy', 'economics', 'Monetary and fiscal policy', 4),
  ('international-trade', 'economics', 'International trade', 5),
  ('economic-indicators', 'economics', 'Economic indicators', 6);

INSERT INTO public.qualification_papers (slug, qualification_slug, code, name, stage, sort_order, shown) VALUES
  ('acca-bt', 'acca', 'BT', 'Business and Technology', 'Applied Knowledge', 1, true),
  ('acca-ma', 'acca', 'MA', 'Management Accounting', 'Applied Knowledge', 2, true),
  ('acca-fa', 'acca', 'FA', 'Financial Accounting', 'Applied Knowledge', 3, true),
  ('acca-lw', 'acca', 'LW', 'Corporate and Business Law', 'Applied Skills', 4, true),
  ('acca-tx', 'acca', 'TX', 'Taxation', 'Applied Skills', 5, true),
  ('acca-fr', 'acca', 'FR', 'Financial Reporting', 'Applied Skills', 6, true),
  ('acca-pm', 'acca', 'PM', 'Performance Management', 'Applied Skills', 7, true),
  ('acca-fm', 'acca', 'FM', 'Financial Management', 'Applied Skills', 8, true),
  ('acca-aa', 'acca', 'AA', 'Audit and Assurance', 'Applied Skills', 9, true),
  ('acca-sbl', 'acca', 'SBL', 'Strategic Business Leader', 'Strategic Professional', 10, true),
  ('acca-sbr', 'acca', 'SBR', 'Strategic Business Reporting', 'Strategic Professional', 11, true),
  ('acca-afm', 'acca', 'AFM', 'Advanced Financial Management', 'Strategic Professional', 12, true),
  ('acca-aaa', 'acca', 'AAA', 'Advanced Audit and Assurance', 'Strategic Professional', 13, true),
  ('acca-atx', 'acca', 'ATX', 'Advanced Taxation', 'Strategic Professional', 14, true),
  ('acca-apm', 'acca', 'APM', 'Advanced Performance Management', 'Strategic Professional', 15, true),
  ('acca-k1', 'acca', 'K1', 'Financial Accounting', 'Knowledge', 16, false),
  ('acca-k2', 'acca', 'K2', 'Management Accounting', 'Knowledge', 17, false),
  ('acca-k3', 'acca', 'K3', 'Business Law', 'Knowledge', 18, false),
  ('acca-e1', 'acca', 'E1', 'Taxation', 'Expertise', 19, false),
  ('acca-e2', 'acca', 'E2', 'Financial Reporting', 'Expertise', 20, false),
  ('acca-e3', 'acca', 'E3', 'Audit, Risk and Control', 'Expertise', 21, false),
  ('acca-e4', 'acca', 'E4', 'Finance and Investment', 'Expertise', 22, false),
  ('acca-e5', 'acca', 'E5', 'Performance with Data Analysis', 'Expertise', 23, false),
  ('acca-s1', 'acca', 'S1', 'Business and Sustainability Reporting', 'Strategic Professional', 24, false),
  ('acca-s2', 'acca', 'S2', 'Strategic Business Leader', 'Strategic Professional', 25, false),
  ('acca-saa', 'acca', 'SAA', 'Audit and Assurance Professional', 'Strategic Professional', 26, false),
  ('acca-scf', 'acca', 'SCF', 'Corporate Finance Professional', 'Strategic Professional', 27, false),
  ('acca-sta', 'acca', 'STA', 'Taxation Advisory Professional', 'Strategic Professional', 28, false),
  ('acca-spi', 'acca', 'SPI', 'Performance and Insights Professional', 'Strategic Professional', 29, false),
  ('acca-sds', 'acca', 'SDS', 'Data Science Professional', 'Strategic Professional', 30, false),
  ('cima-ba1', 'cima', 'BA1', 'Fundamentals of Business Economics', 'Certificate in Business Accounting', 1, true),
  ('cima-ba2', 'cima', 'BA2', 'Fundamentals of Management Accounting', 'Certificate in Business Accounting', 2, true),
  ('cima-ba3', 'cima', 'BA3', 'Fundamentals of Financial Accounting', 'Certificate in Business Accounting', 3, true),
  ('cima-ba4', 'cima', 'BA4', 'Fundamentals of Ethics, Corporate Governance and Business Law', 'Certificate in Business Accounting', 4, true),
  ('cima-e1', 'cima', 'E1', 'Managing Finance in a Digital World', 'Operational level', 5, true),
  ('cima-p1', 'cima', 'P1', 'Management Accounting', 'Operational level', 6, true),
  ('cima-f1', 'cima', 'F1', 'Financial Reporting', 'Operational level', 7, true),
  ('cima-ocs', 'cima', 'OCS', 'Operational Case Study', 'Operational level', 8, true),
  ('cima-e2', 'cima', 'E2', 'Managing Performance', 'Management level', 9, true),
  ('cima-p2', 'cima', 'P2', 'Advanced Management Accounting', 'Management level', 10, true),
  ('cima-f2', 'cima', 'F2', 'Advanced Financial Reporting', 'Management level', 11, true),
  ('cima-mcs', 'cima', 'MCS', 'Management Case Study', 'Management level', 12, true),
  ('cima-e3', 'cima', 'E3', 'Strategic Management', 'Strategic level', 13, true),
  ('cima-p3', 'cima', 'P3', 'Risk Management', 'Strategic level', 14, true),
  ('cima-f3', 'cima', 'F3', 'Financial Strategy', 'Strategic level', 15, true),
  ('cima-scs', 'cima', 'SCS', 'Strategic Case Study', 'Strategic level', 16, true),
  ('aat-ln-introduction-to-bookkeeping', 'aat', '', 'Introduction to Bookkeeping', 'Level 2 Foundation', 1, true),
  ('aat-ln-principles-of-bookkeeping-controls', 'aat', '', 'Principles of Bookkeeping Controls', 'Level 2 Foundation', 2, true),
  ('aat-ln-principles-of-costing', 'aat', '', 'Principles of Costing', 'Level 2 Foundation', 3, true),
  ('aat-ln-the-business-environment', 'aat', '', 'The Business Environment', 'Level 2 Foundation', 4, true),
  ('aat-ld-business-awareness', 'aat', '', 'Business Awareness', 'Level 3 Advanced', 5, true),
  ('aat-ld-financial-accounting-preparing-financial-statements', 'aat', '', 'Financial Accounting: Preparing Financial Statements', 'Level 3 Advanced', 6, true),
  ('aat-ld-management-accounting-techniques', 'aat', '', 'Management Accounting Techniques', 'Level 3 Advanced', 7, true),
  ('aat-ld-tax-processes-for-businesses', 'aat', '', 'Tax Processes for Businesses', 'Level 3 Advanced', 8, true),
  ('aat-ll-financial-accounting', 'aat', '', 'Financial Accounting', 'Level 4 Professional', 9, true),
  ('aat-ll-management-accounting', 'aat', '', 'Management Accounting', 'Level 4 Professional', 10, true),
  ('aat-ll-audit-and-internal-controls', 'aat', '', 'Audit and Internal Controls', 'Level 4 Professional', 11, true),
  ('aat-ll-principles-of-taxation', 'aat', '', 'Principles of Taxation', 'Level 4 Professional', 12, true),
  ('aat-ll-advanced-business-awareness', 'aat', '', 'Advanced Business Awareness', 'Level 4 Professional', 13, true),
  ('icaew-sustainability-and-ethics', 'icaew', '', 'Sustainability and Ethics', 'Certificate Level', 1, true),
  ('icaew-accounting-fundamentals', 'icaew', '', 'Accounting Fundamentals', 'Certificate Level', 2, true),
  ('icaew-assurance-and-risk-fundamentals', 'icaew', '', 'Assurance and Risk Fundamentals', 'Certificate Level', 3, true),
  ('icaew-business-law', 'icaew', '', 'Business Law', 'Certificate Level', 4, true),
  ('icaew-tax-fundamentals', 'icaew', '', 'Tax Fundamentals', 'Certificate Level', 5, true),
  ('icaew-business-insight-and-performance', 'icaew', '', 'Business Insight and Performance', 'Certificate Level', 6, true),
  ('icaew-fundamental-case-study', 'icaew', '', 'Fundamental Case Study', 'Professional Level', 7, true),
  ('icaew-assurance-risk-and-reporting', 'icaew', '', 'Assurance, Risk and Reporting', 'Professional Level', 8, true),
  ('icaew-corporate-reporting-data-and-assurance', 'icaew', '', 'Corporate Reporting, Data and Assurance', 'Professional Level', 9, true),
  ('icaew-business-and-digital-strategy', 'icaew', '', 'Business and Digital Strategy', 'Professional Level', 10, true),
  ('icaew-corporate-financial-strategy', 'icaew', '', 'Corporate Financial Strategy', 'Professional Level', 11, true),
  ('icaew-tax-compliance-and-planning', 'icaew', '', 'Tax Compliance and Planning', 'Professional Level', 12, true),
  ('icaew-corporate-reporting', 'icaew', '', 'Corporate Reporting', 'Advanced Level', 13, true),
  ('icaew-strategic-business-management', 'icaew', '', 'Strategic Business Management', 'Advanced Level', 14, true),
  ('icaew-case-study', 'icaew', '', 'Case Study', 'Advanced Level', 15, true),
  ('icaew-technical-case-study', 'icaew', '', 'Technical Case Study', 'Advanced Level', 16, false),
  ('icaew-strategic-case-study', 'icaew', '', 'Strategic Case Study', 'Advanced Level', 17, false),
  ('us-cpa-aud', 'us-cpa', 'AUD', 'Auditing and Attestation', 'Core', 1, true),
  ('us-cpa-far', 'us-cpa', 'FAR', 'Financial Accounting and Reporting', 'Core', 2, true),
  ('us-cpa-reg', 'us-cpa', 'REG', 'Taxation and Regulation', 'Core', 3, true),
  ('us-cpa-bar', 'us-cpa', 'BAR', 'Business Analysis and Reporting', 'Discipline', 4, true),
  ('us-cpa-isc', 'us-cpa', 'ISC', 'Information Systems and Controls', 'Discipline', 5, true),
  ('us-cpa-tcp', 'us-cpa', 'TCP', 'Tax Compliance and Planning', 'Discipline', 6, true);

DO $$
DECLARE
  n_topics integer; n_papers integer; n_shown integer; r_topics text; r_papers text;
  n_brow integer; n_pol integer; n_tagged integer;
BEGIN
  SELECT count(*) INTO n_topics FROM public.study_topics;
  SELECT count(*), count(*) FILTER (WHERE shown) INTO n_papers, n_shown FROM public.qualification_papers;
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO r_topics FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.study_topics'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO r_papers FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.qualification_papers'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_brow FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name IN ('study_topics', 'qualification_papers', 'articles', 'question_sets')
     AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_pol FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('study_topics', 'qualification_papers');
  SELECT (SELECT count(*) FROM public.articles WHERE cardinality(topics) <> 0)
       + (SELECT count(*) FROM public.question_sets WHERE cardinality(topics) <> 0) INTO n_tagged;
  IF n_topics <> 152 OR n_papers <> 82 OR n_shown <> 65
     OR r_topics IS DISTINCT FROM 'INSERT,SELECT,UPDATE' OR r_papers IS DISTINCT FROM 'INSERT,SELECT,UPDATE'
     OR n_brow <> 0 OR n_pol <> 0 OR n_tagged <> 0
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.study_topics'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.qualification_papers'::regclass) THEN
    RAISE EXCEPTION 'tp1_check_failed: topics %, papers % (shown %), rights % / %, browser %, policies %, tagged %',
      n_topics, n_papers, n_shown, r_topics, r_papers, n_brow, n_pol, n_tagged;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|topics|152|papers|82|shown|65|service_role_data|INSERT,SELECT,UPDATE|browser_rights|0|rls|true';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the TP-1 release; every topic tag and paper edit made since is lost)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.question_sets DROP CONSTRAINT question_sets_topics_format, DROP COLUMN topics;
-- ALTER TABLE public.articles DROP CONSTRAINT articles_topics_format, DROP COLUMN topics;
-- DROP TABLE public.qualification_papers;
-- DROP TABLE public.study_topics;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
