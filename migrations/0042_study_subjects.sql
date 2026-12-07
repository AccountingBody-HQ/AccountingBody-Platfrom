-- ============================================================================
-- 0042_study_subjects.sql
-- Date: 7 Dec 2026 (S-1a; owner decisions D231, D404, D405, D442, D443)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved S-1a database step, after a fresh backup and BEFORE the S-1a
-- release is merged. The outcome is recorded in ab-control. Do not run it
-- again: Part B stops itself when the table already exists.
--
-- Why: the owner adds, renames (display name only) and hides study subjects
-- and exam bodies himself in the admin "Subjects" screen, with no code change
-- (D442, D443). This table is that one list. S-1a only creates it, fills it
-- and gives the admin screen; the site's pages start reading it in later
-- jobs (S-1b onwards), so nothing changes for visitors with this file.
--
-- What changes: ONE new table public.study_subjects (one row per subject or
-- exam body: its fixed address part, kind, name, short description, order,
-- shown, mock exam, AI writing rules, created/updated times), filled with the
-- 15 rows the code holds today (the 11 subjects and 4 exam bodies of
-- app/study/[category]/page.tsx, names and descriptions exactly as written
-- there, in the study hub's order; "has a mock exam" for the 8 subjects of
-- lib/mock-exam-subjects.ts). Row level security on with NO policy, no right
-- for the browser roles anon and authenticated, and for the site's server role
-- (service_role) exactly the three DATA rights the code needs: SELECT, INSERT
-- and UPDATE (no DELETE: a subject is hidden, never deleted). Since D231 the
-- Data API exposes no new table by itself, so the rights are given here
-- (D404, D405); the platform's four non-data rights for service_role are left
-- as they are. No existing table, row, column, policy, grant or trigger is
-- changed. The Data API is told to reload its schema at COMMIT.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> the S-1a Preview proof -> the S-1a release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the S-1a release (the release reads and writes this table).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|table|' || count(*) FROM pg_class WHERE oid = to_regclass('public.study_subjects');
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.study_subjects') AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.study_subjects') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0));
-- SELECT 'a|rls|' || coalesce((SELECT relrowsecurity::text FROM pg_class WHERE oid = to_regclass('public.study_subjects')), 'none');
-- SELECT 'a|policies|' || count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_subjects';
-- SELECT 'a|current_user|' || current_user;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.study_subjects') IS NOT NULL THEN
    RAISE EXCEPTION 's1a_stop: public.study_subjects already exists';
  END IF;
END $$;

CREATE TABLE public.study_subjects (
  slug          text        PRIMARY KEY,
  kind          text        NOT NULL,
  name          text        NOT NULL,
  description   text        NOT NULL DEFAULT '',
  sort_order    integer     NOT NULL,
  shown         boolean     NOT NULL DEFAULT true,
  has_mock_exam boolean     NOT NULL DEFAULT false,
  ai_rules      text        NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_subjects_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  CONSTRAINT study_subjects_kind CHECK (kind IN ('subject', 'exam-body')),
  CONSTRAINT study_subjects_name CHECK (char_length(name) BETWEEN 1 AND 60 AND name = btrim(name)),
  CONSTRAINT study_subjects_description CHECK (char_length(description) <= 300),
  CONSTRAINT study_subjects_sort_order CHECK (sort_order BETWEEN 1 AND 999),
  CONSTRAINT study_subjects_ai_rules CHECK (char_length(ai_rules) <= 20000)
);
ALTER TABLE public.study_subjects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.study_subjects FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.study_subjects TO service_role;

INSERT INTO public.study_subjects (slug, kind, name, description, sort_order, shown, has_mock_exam) VALUES
  ('financial-accounting', 'subject', 'Financial Accounting', 'Financial statements, bookkeeping, accounting standards and reporting practices.', 1, true, true),
  ('financial-management', 'subject', 'Financial Management', 'Investment strategies, corporate finance, risk analysis and financial markets.', 2, true, true),
  ('management-accounting', 'subject', 'Management Accounting', 'Budgeting, cost analysis, performance measurement and decision-making techniques.', 3, true, true),
  ('financial-market', 'subject', 'Financial Market', 'Stocks, bonds, derivatives and investment instruments that shape the global economy.', 4, true, true),
  ('business-management', 'subject', 'Business Management', 'Organisational structures, strategy, operations and leadership for growing businesses.', 5, true, true),
  ('audit-assurance', 'subject', 'Audit and Assurance', 'Audit procedures, internal controls, risk assessment and financial reporting assurance.', 6, true, true),
  ('taxation', 'subject', 'Tax', 'Tax principles, compliance requirements and how taxation impacts financial decisions.', 7, true, true),
  ('economics', 'subject', 'Economics', 'Macroeconomics, microeconomics, inflation and global policies that impact financial systems.', 8, true, true),
  ('mock-exams', 'subject', 'Mock Exams', 'Full exam simulations to test your knowledge and build exam confidence.', 9, true, false),
  ('cryptocurrency', 'subject', 'Cryptocurrency', 'Blockchain fundamentals, Bitcoin, Ethereum and the impact of crypto on modern finance.', 10, true, false),
  ('tools-templates', 'subject', 'Tools and Templates', 'Practical calculators, templates and downloadable tools to support your studies.', 11, true, false),
  ('acca', 'exam-body', 'ACCA', 'Association of Chartered Certified Accountants — all 13 papers.', 1, true, false),
  ('cima', 'exam-body', 'CIMA', 'Chartered Institute of Management Accountants full pathway.', 2, true, false),
  ('icaew', 'exam-body', 'ICAEW', 'Institute of Chartered Accountants — ACA qualification pathway.', 3, true, false),
  ('aat', 'exam-body', 'AAT', 'Association of Accounting Technicians — Levels 2 to 4.', 4, true, false);

DO $$
DECLARE
  server_rights text;
  n_browser     integer;
  n_policies    integer;
  n_rows        integer;
  n_subjects    integer;
  n_mock        integer;
BEGIN
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO server_rights
    FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.study_subjects'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  SELECT count(*) INTO n_browser FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.study_subjects'::regclass
     AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  SELECT count(*) INTO n_policies FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_subjects';
  SELECT count(*), count(*) FILTER (WHERE kind = 'subject'), count(*) FILTER (WHERE has_mock_exam)
    INTO n_rows, n_subjects, n_mock FROM public.study_subjects;
  IF server_rights IS DISTINCT FROM 'INSERT,SELECT,UPDATE' OR n_browser <> 0 OR n_policies <> 0
     OR n_rows <> 15 OR n_subjects <> 11 OR n_mock <> 8
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.study_subjects'::regclass)
     OR has_table_privilege('anon', 'public.study_subjects', 'SELECT')
     OR has_table_privilege('authenticated', 'public.study_subjects', 'SELECT') THEN
    RAISE EXCEPTION 's1a_check_failed: server data rights %, browser rights %, policies %, rows %, subjects %, mock %', server_rights, n_browser, n_policies, n_rows, n_subjects, n_mock;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|created|study_subjects|rows|15|service_role_data|INSERT,SELECT,UPDATE|browser_rights|0|rls|true';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the S-1a release; subjects added or edited in the admin screen are lost
-- with it, so export them first)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP TABLE public.study_subjects;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
