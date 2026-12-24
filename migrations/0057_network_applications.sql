-- ============================================================================
-- 0057_network_applications.sql
-- Date: 24 Dec 2026 (A1-2; owner approvals D951, D953; adviser design
-- prework/s87/area1/job2/DESIGN-JOB2.md in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved A1-2 database step, after a fresh backup and BEFORE the
-- A1-2 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if any of the columns exists.
--
-- Why: applications reach public.firms_applications through two doors, the
-- member form (a firm, an independent professional, a payroll registration)
-- and the contributor form (a student, a professional, a freelancer). What
-- the applicant told us sat inside free text, and an application was acted
-- on before its e-mail address was confirmed. These columns hold the details
-- so that the admin can filter and count, and the confirmation of the
-- address. Admin only; nothing here is shown on any public page.
--
-- What changes: public.firms_applications gains twelve columns, all
-- nullable, no default:
--   member_kind      text         firm, independent, payroll (member form);
--                                 student, professional, freelancer (contributor form)
--   country, city    text         where the applicant is
--   whatsapp         text         only if different from contact_phone
--   linkedin_url     text
--   qualifications   text[]       from the form's tick list
--   expertise        text[]       the form's topics or specialisms
--   current_work     text         employer or business; for a student: studies
--   availability     text         the time a contributor can give
--   purpose_version  text         which statement of purpose the applicant read
--   confirm_token    text         the value in the confirmation link (random)
--   confirmed_at     timestamptz  when the link was clicked
-- one CHECK (allowed kinds, length limits) and one partial index on
-- confirm_token (the link's lookup). No existing value or row changes (no
-- UPDATE runs, so no updated_at moves); no policy, grant or trigger changes.
-- A row from before this file has no token and no confirmation time and is
-- treated as it is today; the code reads its kind from the tag in `message`.
-- The new details are personal data of the applicant: they belong to the
-- application and are exported, erased or deleted with it.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval, after the code is rolled back.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|new_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications' AND column_name IN ('member_kind', 'country', 'city', 'whatsapp', 'linkedin_url', 'qualifications', 'expertise', 'current_work', 'availability', 'purpose_version', 'confirm_token', 'confirmed_at');
-- SELECT 'a|columns_total|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
-- SELECT 'a|check|' || count(*) FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_network_check';
-- SELECT 'a|browser_rights|' || (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.firms_applications') AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0) AND a.privilege_type IN ('SELECT', 'UPDATE', 'DELETE'));
-- SELECT 'a|row_security|' || (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass);
-- SELECT 'a|rows_total|' || count(*) || '|approved|' || count(*) FILTER (WHERE status = 'approved') FROM public.firms_applications;
-- SELECT 'a|kinds_by_tag|firm|' || count(*) FILTER (WHERE message LIKE '%[FIRM]%') || '|independent|' || count(*) FILTER (WHERE message LIKE '%[INDEPENDENT]%') || '|student|' || count(*) FILTER (WHERE message LIKE '%[STUDENT]%') || '|untagged|' || count(*) FILTER (WHERE message IS NULL OR (message NOT LIKE '%[FIRM]%' AND message NOT LIKE '%[INDEPENDENT]%' AND message NOT LIKE '%[STUDENT]%')) FROM public.firms_applications;


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('public.firms_applications') IS NULL THEN RAISE EXCEPTION 'a12_stop: public.firms_applications does not exist'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications'
    AND column_name IN ('member_kind', 'country', 'city', 'whatsapp', 'linkedin_url', 'qualifications', 'expertise', 'current_work', 'availability', 'purpose_version', 'confirm_token', 'confirmed_at');
  IF n <> 0 THEN RAISE EXCEPTION 'a12_stop: % of the twelve new columns already exist, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.firms_applications'::regclass AND conname = 'firms_applications_network_check';
  IF n <> 0 THEN RAISE EXCEPTION 'a12_stop: the network check already exists'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> 21 THEN RAISE EXCEPTION 'a12_stop: % columns before the change, expected 21', n; END IF;
  CREATE TEMP TABLE a12_before ON COMMIT DROP AS
    SELECT count(*) AS n, coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) AS h
      FROM public.firms_applications;
END $$;

ALTER TABLE public.firms_applications
  ADD COLUMN member_kind text,
  ADD COLUMN country text,
  ADD COLUMN city text,
  ADD COLUMN whatsapp text,
  ADD COLUMN linkedin_url text,
  ADD COLUMN qualifications text[],
  ADD COLUMN expertise text[],
  ADD COLUMN current_work text,
  ADD COLUMN availability text,
  ADD COLUMN purpose_version text,
  ADD COLUMN confirm_token text,
  ADD COLUMN confirmed_at timestamptz,
  ADD CONSTRAINT firms_applications_network_check CHECK (
    (member_kind IS NULL OR member_kind IN ('firm', 'independent', 'payroll', 'student', 'professional', 'freelancer'))
    AND (country IS NULL OR char_length(country) BETWEEN 1 AND 80)
    AND (city IS NULL OR char_length(city) BETWEEN 1 AND 80)
    AND (whatsapp IS NULL OR char_length(whatsapp) BETWEEN 1 AND 40)
    AND (linkedin_url IS NULL OR char_length(linkedin_url) BETWEEN 1 AND 300)
    AND (current_work IS NULL OR char_length(current_work) BETWEEN 1 AND 300)
    AND (availability IS NULL OR char_length(availability) BETWEEN 1 AND 40)
    AND (purpose_version IS NULL OR char_length(purpose_version) BETWEEN 1 AND 20)
    AND (confirm_token IS NULL OR char_length(confirm_token) BETWEEN 1 AND 100)
    AND (qualifications IS NULL OR (cardinality(qualifications) BETWEEN 1 AND 20 AND char_length(array_to_string(qualifications, '')) <= 1200))
    AND (expertise IS NULL OR (cardinality(expertise) BETWEEN 1 AND 20 AND char_length(array_to_string(expertise, '')) <= 1200))
  );

DO $$
DECLARE
  n integer;
  n_rows bigint;
  h_rows bigint;
  b record;
BEGIN
  SELECT * INTO b FROM a12_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> 33 THEN RAISE EXCEPTION 'a12_check_failed: % columns, expected 33', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications'
    AND ((column_name IN ('qualifications', 'expertise') AND data_type = 'ARRAY' AND udt_name = '_text')
      OR (column_name = 'confirmed_at' AND data_type = 'timestamp with time zone')
      OR (column_name IN ('member_kind', 'country', 'city', 'whatsapp', 'linkedin_url', 'qualifications', 'expertise', 'current_work', 'availability', 'purpose_version', 'confirm_token', 'confirmed_at') AND column_name NOT IN ('qualifications', 'expertise', 'confirmed_at') AND data_type = 'text'))
    AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 12 THEN RAISE EXCEPTION 'a12_check_failed: the new columns are not as designed'; END IF;
  SELECT count(*), coalesce(sum(hashtext(id::text || '|' || coalesce(status, '') || '|' || updated_at::text)::bigint), 0) INTO n_rows, h_rows FROM public.firms_applications;
  IF n_rows <> b.n OR h_rows <> b.h THEN RAISE EXCEPTION 'a12_check_failed: rows % (before %), a row changed', n_rows, b.n; END IF;
  SELECT count(*) INTO n FROM public.firms_applications WHERE num_nonnulls(member_kind, country, city, whatsapp, linkedin_url, qualifications, expertise, current_work, availability, purpose_version, confirm_token, confirmed_at) > 0;
  IF n <> 0 THEN RAISE EXCEPTION 'a12_check_failed: % rows already hold a new value', n; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.firms_applications'::regclass) THEN RAISE EXCEPTION 'a12_check_failed: row level security is off'; END IF;
  IF has_table_privilege('anon', 'public.firms_applications', 'SELECT') OR has_table_privilege('authenticated', 'public.firms_applications', 'SELECT')
     OR has_table_privilege('anon', 'public.firms_applications', 'UPDATE') OR has_table_privilege('authenticated', 'public.firms_applications', 'UPDATE') THEN
    RAISE EXCEPTION 'a12_check_failed: a browser role can read or change applications';
  END IF;
END $$;

CREATE INDEX firms_applications_confirm_token_idx ON public.firms_applications (confirm_token) WHERE confirm_token IS NOT NULL;

NOTIFY pgrst, 'reload schema';

SELECT 'b|columns_added|12|check_added|1|index_added|1|rows_unchanged|yes';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (only with the owner's approval, after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- ALTER TABLE public.firms_applications DROP CONSTRAINT firms_applications_network_check, DROP COLUMN member_kind, DROP COLUMN country, DROP COLUMN city, DROP COLUMN whatsapp, DROP COLUMN linkedin_url, DROP COLUMN qualifications, DROP COLUMN expertise, DROP COLUMN current_work, DROP COLUMN availability, DROP COLUMN purpose_version, DROP COLUMN confirm_token, DROP COLUMN confirmed_at;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
