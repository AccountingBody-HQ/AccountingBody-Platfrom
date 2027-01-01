-- ============================================================================
-- 0084_adviser_door.sql
-- Date: 1 Jan 2027 (part 1, the course system: release TD1A, the adviser's
-- door; the owner's decisions D1336 and D1340; the design is
-- ab-control prework/s87/part1/td1/STUDY-TD1.md)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the adviser may hand in a lesson's written answer through ONE narrow
-- door: the site itself fetches the request from our private post box. The
-- door is closed until the owner opens it, and every act is written down.
--
-- What changes: TWO new tables.
--   public.adviser_door — ONE row: whether the door is open, and since when.
--     It starts CLOSED. Only the owner's own sign-in changes it.
--   public.adviser_acts — one row for each request the site took from the
--     post box: the request's own name (UNIQUE: a request is done once), the
--     act, the course and lesson, the outcome, the fingerprint and length of a
--     handed-in answer (never its text). Empty.
-- NO address and nothing about a person in either.
-- No existing table or row changes. One INSERT: the door's one row, closed.
-- The rights: the server alone reads and writes both; no public policy.
--
-- Undo (kept in ab-control, never run without the owner): db/undo84.sql
-- (the two tables).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.newsletter_send_hours') IS NULL THEN RAISE EXCEPTION 'c84_stop: public.newsletter_send_hours is not there (0083 comes first)'; END IF;
  IF to_regclass('public.adviser_door') IS NOT NULL OR to_regclass('public.adviser_acts') IS NOT NULL THEN RAISE EXCEPTION 'c84_stop: a table stands already'; END IF;
END $$;

CREATE TABLE public.adviser_door (
  id         smallint    NOT NULL DEFAULT 1 CONSTRAINT adviser_door_one_row CHECK (id = 1),
  open       boolean     NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT adviser_door_pkey PRIMARY KEY (id)
);
COMMENT ON TABLE public.adviser_door IS 'one row: whether the adviser''s door is open; closed until the owner opens it (0084)';
ALTER TABLE public.adviser_door ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.adviser_door FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE ON TABLE public.adviser_door TO service_role;
INSERT INTO public.adviser_door (id, open) VALUES (1, false);

CREATE TABLE public.adviser_acts (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  at           timestamptz NOT NULL DEFAULT now(),
  act          text        NOT NULL CONSTRAINT adviser_acts_act CHECK (act IN ('lessons.read', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'refused')),
  course_id    uuid,
  lesson_key   text        CONSTRAINT adviser_acts_key CHECK (lesson_key IS NULL OR lesson_key ~ '^[a-z0-9]{1,20}$'),
  outcome      text        NOT NULL DEFAULT 'begun' CONSTRAINT adviser_acts_outcome CHECK (outcome IN ('begun', 'done', 'refused', 'failed')),
  said         text        CONSTRAINT adviser_acts_said CHECK (said IS NULL OR char_length(said) <= 600),
  request      text        NOT NULL CONSTRAINT adviser_acts_request CHECK (request ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  answer_sha   text        CONSTRAINT adviser_acts_sha CHECK (answer_sha IS NULL OR answer_sha ~ '^[0-9a-f]{64}$'),
  answer_chars integer     CONSTRAINT adviser_acts_chars CHECK (answer_chars IS NULL OR answer_chars BETWEEN 1 AND 2000000),
  CONSTRAINT adviser_acts_pkey PRIMARY KEY (id),
  CONSTRAINT adviser_acts_request_once UNIQUE (request)
);
COMMENT ON TABLE public.adviser_acts IS 'every request the site took from the post box through the adviser''s door; no person''s data, no answer text (0084)';
CREATE INDEX adviser_acts_by_time ON public.adviser_acts (at DESC);
ALTER TABLE public.adviser_acts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.adviser_acts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.adviser_acts TO service_role;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_door';
  IF n <> 3 THEN RAISE EXCEPTION 'c84_check_failed: adviser_door has % columns, not 3', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_acts';
  IF n <> 10 THEN RAISE EXCEPTION 'c84_check_failed: adviser_acts has % columns, not 10', n; END IF;
  SELECT count(*) INTO n FROM public.adviser_door WHERE id = 1 AND open = false;
  IF n <> 1 OR (SELECT count(*) FROM public.adviser_door) <> 1 THEN RAISE EXCEPTION 'c84_check_failed: the door does not stand as one closed row'; END IF;
  SELECT count(*) INTO n FROM public.adviser_acts;
  IF n <> 0 THEN RAISE EXCEPTION 'c84_check_failed: the record of acts is not empty'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid IN ('public.adviser_door'::regclass, 'public.adviser_acts'::regclass) AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 OR NOT (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.adviser_door'::regclass, 'public.adviser_acts'::regclass)) THEN RAISE EXCEPTION 'c84_check_failed: the rights on the two tables are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('adviser_door', 'adviser_acts');
  IF n <> 0 THEN RAISE EXCEPTION 'c84_check_failed: a policy stands on one of the two tables'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_door'::regclass AND a.grantee = 'service_role'::regrole AND a.privilege_type IN ('SELECT', 'UPDATE');
  IF n <> 2 THEN RAISE EXCEPTION 'c84_check_failed: the server holds % of its two rights on the door', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_acts'::regclass AND a.grantee = 'service_role'::regrole;
  IF n <> 3 THEN RAISE EXCEPTION 'c84_check_failed: the server holds % rights on the record of acts, not 3', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
