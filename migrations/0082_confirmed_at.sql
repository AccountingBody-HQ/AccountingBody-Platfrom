-- ============================================================================
-- 0082_confirmed_at.sql
-- Date: 31 Dec 2026 (part 3, the waves: release NL4, the mends of the reading
-- of NL3 before the first issue of the newsletter is sent)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the list of subscribers keeps the time at which the confirmation
-- e-mail was SENT, not the time at which the person pressed the button of the
-- confirmation page. The press is the person's own consent, so it gets a time
-- of its own. And a send that the team stopped reads "Sent" in the list of
-- issues; it gets a time of its own too, so the list can say "Stopped".
--
-- What changes: TWO new columns, both empty for every row that stands.
--   public.email_subscribers.confirmed_at  when the button was pressed
--   public.newsletter_sends.stopped_at     when the team stopped the send
-- NO row is filled: filling confirmed_at for the rows that stand would claim
-- a press that this table never saw. No UPDATE, INSERT or DELETE runs here.
-- The rights stay as they are (the server alone; they are the tables' own).
--
-- Undo (kept in ab-control, never run without the owner): the two columns.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.email_subscribers') IS NULL THEN RAISE EXCEPTION 'c82_stop: public.email_subscribers is not there'; END IF;
  IF to_regclass('public.newsletter_sends') IS NULL THEN RAISE EXCEPTION 'c82_stop: public.newsletter_sends is not there (0081 comes first)'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND ((table_name = 'email_subscribers' AND column_name = 'confirmed_at') OR (table_name = 'newsletter_sends' AND column_name = 'stopped_at'))) THEN
    RAISE EXCEPTION 'c82_stop: a column of this step stands already';
  END IF;
END $$;

ALTER TABLE public.email_subscribers ADD COLUMN confirmed_at timestamptz;
ALTER TABLE public.newsletter_sends ADD COLUMN stopped_at timestamptz;
COMMENT ON COLUMN public.email_subscribers.confirmed_at IS 'When the person pressed the button of the confirmation page. Empty: confirmed before the button kept its own time (31 Dec 2026), or not confirmed.';
COMMENT ON COLUMN public.newsletter_sends.stopped_at IS 'When the team stopped this send. Empty: not stopped.';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends';
  IF n <> 15 THEN RAISE EXCEPTION 'c82_check_failed: newsletter_sends has % columns, not 15', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'email_subscribers' AND column_name = 'confirmed_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c82_check_failed: email_subscribers.confirmed_at is not as designed'; END IF;
  SELECT count(*) INTO n FROM public.email_subscribers WHERE confirmed_at IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c82_check_failed: % rows hold a press time that nobody pressed', n; END IF;
  SELECT count(*) INTO n FROM public.newsletter_sends WHERE stopped_at IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c82_check_failed: % sends hold a stop time', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.newsletter_sends'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c82_check_failed: a browser role holds a right on newsletter_sends'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
