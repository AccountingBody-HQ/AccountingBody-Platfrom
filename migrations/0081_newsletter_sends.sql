-- ============================================================================
-- 0081_newsletter_sends.sql
-- Date: 31 Dec 2026 (part 3, the waves: release W21, the admin's tool that
-- sends one issue of the newsletter; D354)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the sites promise a weekly e-mail and nothing sends one. The tool that
-- sends an issue needs to remember what was sent, to which site, to how many,
-- and how far a send has come, so that a broken send goes on without writing
-- to anyone twice.
--
-- What changes: ONE new table, public.newsletter_sends, empty. It holds our
-- own words and numbers: the site, the subject, the text, the text's
-- fingerprint, the state, how many were to get it, how many got it, how many
-- were stepped over, and the id of the last subscriber done (it only orders;
-- it is no reference, so erasing a subscriber cannot break a send). NO list
-- of recipients and no address is kept. One index: one issue is being sent
-- to a site at a time.
-- No existing table or row changes: no UPDATE, INSERT or DELETE runs here.
-- The rights: the server alone reads and writes this table.
--
-- Undo (kept in ab-control, never run without the owner): the table.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.email_subscribers') IS NULL THEN RAISE EXCEPTION 'c81_stop: public.email_subscribers is not there'; END IF;
  IF to_regclass('public.newsletter_sends') IS NOT NULL THEN RAISE EXCEPTION 'c81_stop: the table stands already'; END IF;
END $$;

CREATE TABLE public.newsletter_sends (
  id          uuid        NOT NULL DEFAULT gen_random_uuid() CONSTRAINT newsletter_sends_pkey PRIMARY KEY,
  platform    text        NOT NULL CONSTRAINT newsletter_sends_platform CHECK (platform IN ('ab', 'et')),
  subject     text        NOT NULL CONSTRAINT newsletter_sends_subject CHECK (char_length(subject) BETWEEN 1 AND 150 AND subject = btrim(subject)),
  body        text        NOT NULL CONSTRAINT newsletter_sends_body CHECK (char_length(body) BETWEEN 1 AND 20000),
  body_hash   text        NOT NULL CONSTRAINT newsletter_sends_hash CHECK (body_hash ~ '^[0-9a-f]{32}$'),
  state       text        NOT NULL DEFAULT 'draft' CONSTRAINT newsletter_sends_state CHECK (state IN ('draft', 'tested', 'sending', 'sent')),
  total       integer     NOT NULL DEFAULT 0 CONSTRAINT newsletter_sends_total CHECK (total >= 0),
  sent        integer     NOT NULL DEFAULT 0 CONSTRAINT newsletter_sends_sent CHECK (sent >= 0),
  failed      integer     NOT NULL DEFAULT 0 CONSTRAINT newsletter_sends_failed CHECK (failed >= 0),
  cursor      uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  tested_at   timestamptz,
  started_at  timestamptz,
  finished_at timestamptz,
  CONSTRAINT newsletter_sends_times CHECK ((state IN ('draft', 'tested') AND started_at IS NULL AND finished_at IS NULL) OR (state = 'sending' AND started_at IS NOT NULL AND finished_at IS NULL) OR (state = 'sent' AND started_at IS NOT NULL AND finished_at IS NOT NULL))
);
CREATE UNIQUE INDEX newsletter_sends_one_at_a_time ON public.newsletter_sends (platform) WHERE state = 'sending';
CREATE INDEX newsletter_sends_by_day ON public.newsletter_sends (created_at DESC);
ALTER TABLE public.newsletter_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.newsletter_sends FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.newsletter_sends TO service_role;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends';
  IF n <> 14 THEN RAISE EXCEPTION 'c81_check_failed: the table has % columns, not 14', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.newsletter_sends'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.newsletter_sends'::regclass) THEN RAISE EXCEPTION 'c81_check_failed: the rights on newsletter_sends are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.newsletter_sends'::regclass AND a.grantee = 'service_role'::regrole AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n <> 3 THEN RAISE EXCEPTION 'c81_check_failed: the server holds % of its three rights', n; END IF;
  SELECT count(*) INTO n FROM public.newsletter_sends;
  IF n <> 0 THEN RAISE EXCEPTION 'c81_check_failed: the new table is not empty'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
