-- ============================================================================
-- 0044_qualification_fields.sql
-- Date: 13 Dec 2026 (QF-1; owner decisions D516, D518, D522, D523)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved QF-1 database step, after a fresh backup and BEFORE the QF-1
-- release is merged, because the release reads and writes the new columns
-- (the admin Subjects screen, the study pages and every reader of the
-- subjects list). The outcome is recorded in ab-control. Do not run it again:
-- Part B stops itself when a column already exists.
--
-- Why: a qualification (an exam-body row of study_subjects) is added and
-- fully described in the admin Subjects screen with no code change (D518):
-- its market, the awarding body's full name, the stages of its pathway and
-- its badge colour. A subject row leaves all four empty.
--
-- What changes: ONLY public.study_subjects gets four columns (market,
-- full_name, pathway, badge_colour), each with a constant default (no row is
-- rewritten by the ALTER), and five CHECK rules; then the four exam-body rows
-- that exist today (acca, cima, icaew, aat) get their values. No other value,
-- row, table, policy, grant or trigger is changed. The browser roles have no
-- rights on study_subjects (migration 0042) and get none on the new columns;
-- the server role's table rights (SELECT, INSERT, UPDATE) cover them; Part B
-- proves both.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then the QF-1 release is merged.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the QF-1 release (the release reads these columns).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|rows|' || count(*) || '|subjects|' || count(*) FILTER (WHERE kind = 'subject') || '|exam_bodies|' || count(*) FILTER (WHERE kind = 'exam-body') FROM public.study_subjects;
-- SELECT 'a|exam_body|' || slug || '|' || name || '|' || shown FROM public.study_subjects WHERE kind = 'exam-body' ORDER BY sort_order, slug;
-- SELECT 'a|new_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'study_subjects' AND column_name IN ('market', 'full_name', 'pathway', 'badge_colour');
-- SELECT 'a|new_rules|' || count(*) FROM pg_constraint WHERE conrelid = 'public.study_subjects'::regclass AND conname IN ('study_subjects_market', 'study_subjects_full_name', 'study_subjects_pathway', 'study_subjects_badge_colour', 'study_subjects_qualification_fields');
-- SELECT 'a|server_data_rights|' || coalesce((SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.study_subjects'::regclass AND a.grantee = 'service_role'::regrole::oid AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')), 'none');
-- SELECT 'a|browser_table_rights|' || count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|browser_column_rights|' || count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.study_subjects'::regclass AND NOT tgisinternal;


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
  bodies   text;
  n_rights integer;
  n_colr   integer;
  n_server integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'study_subjects'
     AND column_name IN ('market', 'full_name', 'pathway', 'badge_colour');
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.study_subjects'::regclass
     AND conname IN ('study_subjects_market', 'study_subjects_full_name', 'study_subjects_pathway', 'study_subjects_badge_colour', 'study_subjects_qualification_fields');
  IF n_cols <> 0 OR n_rules <> 0 THEN
    RAISE EXCEPTION 'qf1_stop: % new columns and % new rules already exist, expected 0 and 0', n_cols, n_rules;
  END IF;
  SELECT coalesce(string_agg(slug, ',' ORDER BY slug), '') INTO bodies FROM public.study_subjects WHERE kind = 'exam-body';
  IF bodies <> 'aat,acca,cima,icaew' THEN
    RAISE EXCEPTION 'qf1_stop: exam bodies are "%", expected "aat,acca,cima,icaew"', bodies;
  END IF;
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
  IF n_rights <> 0 OR n_colr <> 0 THEN
    RAISE EXCEPTION 'qf1_stop: % browser table rights and % column rights on study_subjects, expected 0', n_rights, n_colr;
  END IF;
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.study_subjects'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_server <> 3 THEN
    RAISE EXCEPTION 'qf1_stop: service_role has % of SELECT, INSERT, UPDATE on study_subjects, expected 3', n_server;
  END IF;
END $$;

ALTER TABLE public.study_subjects
  ADD COLUMN market       text   NOT NULL DEFAULT '',
  ADD COLUMN full_name    text   NOT NULL DEFAULT '',
  ADD COLUMN pathway      text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN badge_colour text   NOT NULL DEFAULT '',
  ADD CONSTRAINT study_subjects_market
    CHECK (market IN ('', 'uk-international', 'us', 'canada', 'australia-nz')),
  ADD CONSTRAINT study_subjects_full_name
    CHECK (char_length(full_name) <= 120 AND full_name = btrim(full_name)),
  ADD CONSTRAINT study_subjects_pathway
    CHECK (cardinality(pathway) <= 8
           AND (array_ndims(pathway) IS NULL OR array_ndims(pathway) = 1)
           AND array_position(pathway, NULL) IS NULL
           AND array_to_string(pathway, chr(31)) ~ ('^([^' || chr(31) || ']{1,80}(' || chr(31) || '[^' || chr(31) || ']{1,80})*)?$')
           AND cardinality(string_to_array(array_to_string(pathway, chr(31)), chr(31))) = cardinality(pathway)),
  ADD CONSTRAINT study_subjects_badge_colour
    CHECK (badge_colour IN ('', 'blue', 'sky', 'teal', 'red', 'green', 'purple', 'amber'));

UPDATE public.study_subjects SET market = 'uk-international', badge_colour = 'blue',
  full_name = 'Association of Chartered Certified Accountants',
  pathway = ARRAY['Applied Knowledge', 'Applied Skills', 'Strategic Professional']
 WHERE slug = 'acca' AND kind = 'exam-body';
UPDATE public.study_subjects SET market = 'uk-international', badge_colour = 'sky',
  full_name = 'Chartered Institute of Management Accountants',
  pathway = ARRAY['Operational level', 'Management level', 'Strategic level']
 WHERE slug = 'cima' AND kind = 'exam-body';
UPDATE public.study_subjects SET market = 'uk-international', badge_colour = 'red',
  full_name = 'Institute of Chartered Accountants in England and Wales',
  pathway = ARRAY['Certificate Level', 'Professional Level', 'Advanced Level']
 WHERE slug = 'icaew' AND kind = 'exam-body';
UPDATE public.study_subjects SET market = 'uk-international', badge_colour = 'teal',
  full_name = 'Association of Accounting Technicians',
  pathway = ARRAY['Level 2 Foundation', 'Level 3 Advanced', 'Level 4 Professional']
 WHERE slug = 'aat' AND kind = 'exam-body';

-- A subject has none of the four; an exam body has its market.
ALTER TABLE public.study_subjects
  ADD CONSTRAINT study_subjects_qualification_fields
    CHECK ((kind = 'exam-body' AND market <> '')
        OR (kind = 'subject' AND market = '' AND full_name = '' AND cardinality(pathway) = 0 AND badge_colour = ''));

DO $$
DECLARE
  n_cols   integer;
  n_rules  integer;
  n_set    integer;
  n_subj   integer;
  n_rights integer;
  n_colr   integer;
  n_server integer;
BEGIN
  SELECT count(*) INTO n_cols FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'study_subjects' AND is_nullable = 'NO'
     AND ((column_name IN ('market', 'full_name', 'badge_colour') AND data_type = 'text' AND column_default = '''''::text')
       OR (column_name = 'pathway' AND data_type = 'ARRAY' AND udt_name = '_text' AND column_default = '''{}''::text[]'));
  SELECT count(*) INTO n_rules FROM pg_constraint
   WHERE conrelid = 'public.study_subjects'::regclass AND contype = 'c'
     AND conname IN ('study_subjects_market', 'study_subjects_full_name', 'study_subjects_pathway', 'study_subjects_badge_colour', 'study_subjects_qualification_fields');
  SELECT count(*) INTO n_set FROM public.study_subjects
   WHERE kind = 'exam-body' AND market = 'uk-international' AND full_name <> '' AND cardinality(pathway) = 3 AND badge_colour <> '';
  SELECT count(*) INTO n_subj FROM public.study_subjects
   WHERE kind = 'subject' AND (market <> '' OR full_name <> '' OR cardinality(pathway) <> 0 OR badge_colour <> '');
  SELECT count(*) INTO n_rights FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
  SELECT count(*) INTO n_colr FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'study_subjects' AND grantee IN ('anon', 'authenticated');
  SELECT count(DISTINCT a.privilege_type) INTO n_server FROM pg_class c, aclexplode(c.relacl) a
   WHERE c.oid = 'public.study_subjects'::regclass AND a.grantee = 'service_role'::regrole::oid
     AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n_cols <> 4 OR n_rules <> 5 OR n_set <> 4 OR n_subj <> 0 OR n_rights <> 0 OR n_colr <> 0 OR n_server <> 3 THEN
    RAISE EXCEPTION 'qf1_check_failed: columns %, rules %, bodies set %, subjects with values %, table rights %, column rights %, server rights %',
      n_cols, n_rules, n_set, n_subj, n_rights, n_colr, n_server;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT 'b|added|columns|4|rules|5|bodies_set|4|rows|'
       || (SELECT count(*) FROM public.study_subjects);
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval, together with a rollback of
-- the QF-1 release; it removes every market, full name, pathway and badge
-- colour set since — the rows themselves and their pages stay)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.study_subjects
--   DROP CONSTRAINT study_subjects_qualification_fields,
--   DROP CONSTRAINT study_subjects_badge_colour,
--   DROP CONSTRAINT study_subjects_pathway,
--   DROP CONSTRAINT study_subjects_full_name,
--   DROP CONSTRAINT study_subjects_market,
--   DROP COLUMN badge_colour,
--   DROP COLUMN pathway,
--   DROP COLUMN full_name,
--   DROP COLUMN market;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
