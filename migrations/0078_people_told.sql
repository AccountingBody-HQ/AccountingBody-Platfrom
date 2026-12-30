-- ============================================================================
-- 0078_people_told.sql
-- Date: 30 Dec 2026 (part 2, the admin: release PA1, the team's inbox)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: a reply that the team sends leaves no trace on the record, so two
-- people can answer the same person, and a decision e-mail that failed is
-- forgotten: nobody sees that the person was never told.
--
-- What changes: two kinds of columns, all empty for every row that stands.
--   last_reply_at        the day and hour of the team's last reply, on
--                        help_requests, contact_submissions,
--                        job_seeker_registrations, employer_briefs and
--                        firms_applications
--   decision_emailed_at  when the e-mail with the present decision went out,
--                        on job_seeker_registrations and firms_applications
-- A time only: never the words of a reply. The records keep their own
-- deletion rules (lib/data-retention.ts); the columns go with their row.
-- No existing row changes: no UPDATE, INSERT or DELETE runs. The rights stay
-- as they are: the server alone reads and writes these tables.
--
-- Undo (kept in ab-control, never run without the owner): the seven columns.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  t text;
  n integer;
  k bigint;
  h bigint;
BEGIN
  CREATE TEMP TABLE c78_before (name text, n bigint, h bigint) ON COMMIT DROP;
  FOREACH t IN ARRAY ARRAY['help_requests', 'contact_submissions', 'job_seeker_registrations', 'employer_briefs', 'firms_applications'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c78_stop: public.% does not exist', t; END IF;
    SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name IN ('last_reply_at', 'decision_emailed_at');
    IF n <> 0 THEN RAISE EXCEPTION 'c78_stop: public.% has % of the new columns already', t, n; END IF;
    EXECUTE format('SELECT count(*), coalesce(sum(hashtext(to_jsonb(x)::text)::bigint), 0) FROM public.%I x', t) INTO k, h;
    INSERT INTO c78_before VALUES (t, k, h);
  END LOOP;
END $$;

ALTER TABLE public.help_requests ADD COLUMN last_reply_at timestamptz;
ALTER TABLE public.contact_submissions ADD COLUMN last_reply_at timestamptz;
ALTER TABLE public.job_seeker_registrations ADD COLUMN last_reply_at timestamptz, ADD COLUMN decision_emailed_at timestamptz;
ALTER TABLE public.employer_briefs ADD COLUMN last_reply_at timestamptz;
ALTER TABLE public.firms_applications ADD COLUMN last_reply_at timestamptz, ADD COLUMN decision_emailed_at timestamptz;

DO $$
DECLARE
  b record;
  n integer;
  k bigint;
  h bigint;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND column_name IN ('last_reply_at', 'decision_emailed_at') AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL
    AND table_name IN ('help_requests', 'contact_submissions', 'job_seeker_registrations', 'employer_briefs', 'firms_applications');
  IF n <> 7 THEN RAISE EXCEPTION 'c78_check_failed: % of the seven columns are as designed', n; END IF;
  FOR b IN SELECT * FROM c78_before LOOP
    EXECUTE format('SELECT count(*), coalesce(sum(hashtext((to_jsonb(x) - ''last_reply_at'' - ''decision_emailed_at'')::text)::bigint), 0) FROM public.%I x', b.name) INTO k, h;
    IF k <> b.n OR h <> b.h THEN RAISE EXCEPTION 'c78_check_failed: a row of public.% changed', b.name; END IF;
    SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = to_regclass('public.' || b.name) AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
    IF n <> 0 THEN RAISE EXCEPTION 'c78_check_failed: a browser role holds % rights on public.%', n, b.name; END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || b.name)) THEN RAISE EXCEPTION 'c78_check_failed: row level security is off on public.%', b.name; END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
