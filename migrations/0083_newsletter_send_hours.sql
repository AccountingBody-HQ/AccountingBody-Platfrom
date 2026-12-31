-- ============================================================================
-- 0083_newsletter_send_hours.sql
-- Date: 31 Dec 2026 (part 3, the waves: release NL6, one issue of the
-- newsletter over several days on the mail service's free plan; D1311)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the mail service's free plan lets about 100 e-mails through in any 24
-- hours. An issue to more people than the newsletter's share of that must go
-- out over several days, and for that the site must know WHEN its e-mails
-- went: until now it knew only when an issue began.
--
-- What changes: ONE new table, public.newsletter_send_hours, empty. It holds
-- our own numbers: for an issue and a clock hour, how many e-mails went.
-- And ONE function, newsletter_hour_add, that counts one more e-mail in one
-- step; the server alone may call it.
-- NO address and nothing about a person. Rows of an issue go when the issue's
-- row goes (the reference deletes them with it).
-- No existing table or row changes: no UPDATE, INSERT or DELETE runs here.
-- The rights: the server alone reads and writes this table.
--
-- Undo (kept in ab-control, never run without the owner): the function and
-- the table.
--
-- Also in this step (the reading of NL6): two empty columns on newsletter_sends,
-- pending_id and pending_at: whom the e-mail on its way goes to, and since
-- when; taken off when its place is written. Undo: db/undo83.sql in ab-control.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.newsletter_sends') IS NULL THEN RAISE EXCEPTION 'c83_stop: public.newsletter_sends is not there (0081 comes first)'; END IF;
  IF to_regclass('public.newsletter_send_hours') IS NOT NULL THEN RAISE EXCEPTION 'c83_stop: the table stands already'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends' AND column_name IN ('pending_id', 'pending_at')) THEN RAISE EXCEPTION 'c83_stop: the columns of the mark stand already'; END IF;
END $$;

CREATE TABLE public.newsletter_send_hours (
  issue_id uuid        NOT NULL CONSTRAINT newsletter_send_hours_issue REFERENCES public.newsletter_sends (id) ON DELETE CASCADE,
  hour     timestamptz NOT NULL CONSTRAINT newsletter_send_hours_whole CHECK (hour = date_trunc('hour', hour AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
  sent     integer     NOT NULL DEFAULT 0 CONSTRAINT newsletter_send_hours_sent CHECK (sent >= 0),
  CONSTRAINT newsletter_send_hours_pkey PRIMARY KEY (issue_id, hour)
);
CREATE INDEX newsletter_send_hours_by_hour ON public.newsletter_send_hours (hour);
ALTER TABLE public.newsletter_send_hours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.newsletter_send_hours FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.newsletter_send_hours TO service_role;

-- The mark: whom the e-mail that is on its way goes to, written just before it goes and taken off when its place is written.
-- A send that broke between the two knows so whom to ask about; nobody gets an issue twice unasked. Both are empty but for
-- those moments; no default, so no row is rewritten.
ALTER TABLE public.newsletter_sends ADD COLUMN pending_id uuid, ADD COLUMN pending_at timestamptz;
COMMENT ON COLUMN public.newsletter_sends.pending_id IS 'the subscriber whose e-mail of this issue is on its way; empty otherwise (0083)';
COMMENT ON COLUMN public.newsletter_sends.pending_at IS 'since when that e-mail is on its way (0083)';

-- One more e-mail of an issue in a clock hour, counted in ONE step (two calls at once cannot lose a count).
CREATE FUNCTION public.newsletter_hour_add(p_issue uuid, p_hour timestamptz) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $f$
  INSERT INTO public.newsletter_send_hours AS h (issue_id, hour, sent)
  VALUES (p_issue, date_trunc('hour', p_hour AT TIME ZONE 'UTC') AT TIME ZONE 'UTC', 1)
  ON CONFLICT (issue_id, hour) DO UPDATE SET sent = h.sent + 1
  RETURNING h.sent
$f$;
REVOKE ALL ON FUNCTION public.newsletter_hour_add(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_hour_add(uuid, timestamptz) TO service_role;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_send_hours';
  IF n <> 3 THEN RAISE EXCEPTION 'c83_check_failed: the table has % columns, not 3', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.newsletter_send_hours'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.newsletter_send_hours'::regclass) THEN RAISE EXCEPTION 'c83_check_failed: the rights on newsletter_send_hours are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.newsletter_send_hours'::regclass AND a.grantee = 'service_role'::regrole AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE');
  IF n <> 3 THEN RAISE EXCEPTION 'c83_check_failed: the server holds % of its three rights', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends';
  IF n <> 17 THEN RAISE EXCEPTION 'c83_check_failed: newsletter_sends has % columns, not 17', n; END IF;
  SELECT count(*) INTO n FROM public.newsletter_sends WHERE pending_id IS NOT NULL OR pending_at IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c83_check_failed: a mark is set on % rows', n; END IF;
  SELECT count(*) INTO n FROM public.newsletter_send_hours;
  IF n <> 0 THEN RAISE EXCEPTION 'c83_check_failed: the new table is not empty'; END IF;
  IF has_function_privilege('anon', 'public.newsletter_hour_add(uuid, timestamptz)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.newsletter_hour_add(uuid, timestamptz)', 'EXECUTE') OR NOT has_function_privilege('service_role', 'public.newsletter_hour_add(uuid, timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'c83_check_failed: the rights on newsletter_hour_add are not as designed';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
