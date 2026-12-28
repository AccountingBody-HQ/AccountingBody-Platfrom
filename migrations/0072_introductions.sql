-- ============================================================================
-- 0072_introductions.sql
-- Date: 28 Dec 2026 (the record of an introduction, release IR-1)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: when a customer asks for a professional, we introduce a member of the
-- network. The Privacy Policy says that records of introductions are kept for
-- 6 years, and until now nothing recorded one. Admin only; nothing here is
-- shown on any public page.
--
-- What changes:
--   1. A new table, introductions: which member a customer was introduced to
--      and when, what was passed, the commission in the accepted offer, and a
--      copy of the customer's two confirmations. It stands on its own when
--      the request (24 months) or the member's application is deleted.
--      Rule R9 of lib/data-retention.ts deletes a row after 6 years.
--   2. help_requests.withdrawn_at: the customer withdrew the request.
--   3. firms_applications.yearly_confirmed_on: the day a member last
--      confirmed, in writing, what our terms ask each year.
-- No existing value or row changes; no other rule, right or trigger changes.
--
-- Undo (Part C, kept in ab-control, never run without the owner): it stops
-- while the table holds a row or a new column holds a value.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('public.introductions') IS NOT NULL THEN RAISE EXCEPTION 'c72_stop: public.introductions already exists'; END IF;
  IF to_regclass('public.help_requests') IS NULL OR to_regclass('public.firms_applications') IS NULL THEN RAISE EXCEPTION 'c72_stop: a table is missing'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND ((table_name = 'help_requests' AND column_name = 'withdrawn_at') OR (table_name = 'firms_applications' AND column_name = 'yearly_confirmed_on'));
  IF n <> 0 THEN RAISE EXCEPTION 'c72_stop: % of the two new columns already exist', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'help_requests';
  IF n <> 21 THEN RAISE EXCEPTION 'c72_stop: help_requests has % columns, expected 21', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'firms_applications';
  IF n <> 34 THEN RAISE EXCEPTION 'c72_stop: firms_applications has % columns, expected 34', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('help_requests', 'firms_applications') AND column_name = 'id' AND data_type = 'uuid' AND is_nullable = 'NO';
  IF n <> 2 THEN RAISE EXCEPTION 'c72_stop: the ids are not as expected'; END IF;
  CREATE TEMP TABLE c72_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.help_requests) AS rn, (SELECT coalesce(sum(hashtext(to_jsonb(h)::text)::bigint), 0) FROM public.help_requests h) AS rh,
           (SELECT count(*) FROM public.firms_applications) AS fn, (SELECT coalesce(sum(hashtext(to_jsonb(f)::text)::bigint), 0) FROM public.firms_applications f) AS fh;
END $$;

ALTER TABLE public.help_requests ADD COLUMN withdrawn_at timestamptz;
ALTER TABLE public.firms_applications ADD COLUMN yearly_confirmed_on date;

CREATE TABLE public.introductions (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        uuid        REFERENCES public.help_requests (id) ON DELETE SET NULL,
  member_id         uuid        REFERENCES public.firms_applications (id) ON DELETE SET NULL,
  platform          text        NOT NULL CHECK (platform IN ('ab', 'et')),
  service_type      text        NOT NULL CHECK (char_length(btrim(service_type)) BETWEEN 1 AND 200),
  customer_name     text        NOT NULL CHECK (btrim(customer_name) <> ''),
  customer_email    text        NOT NULL CHECK (btrim(customer_email) <> ''),
  member_name       text        NOT NULL CHECK (btrim(member_name) <> ''),
  member_email      text        NOT NULL CHECK (btrim(member_email) <> ''),
  passed            text        NOT NULL CHECK (char_length(btrim(passed)) BETWEEN 1 AND 200),
  commission_kind   text        NOT NULL CHECK (commission_kind IN ('standard', 'other', 'none')),
  commission        text        NOT NULL CHECK (char_length(btrim(commission)) BETWEEN 1 AND 200),
  offer_accepted_on date        NOT NULL,
  consent_source    text        NOT NULL CHECK (consent_source IN ('form', 'writing')),
  consent_at        timestamptz NOT NULL,
  consent_code      text        NOT NULL CHECK (char_length(consent_code) BETWEEN 1 AND 64),
  introduced_at     timestamptz NOT NULL DEFAULT now(),
  customer_told_on  date,
  struck_at         timestamptz,
  struck_reason     text,
  CONSTRAINT introductions_order CHECK (consent_at <= introduced_at AND offer_accepted_on <= (introduced_at AT TIME ZONE 'UTC')::date + 1 AND (customer_told_on IS NULL OR customer_told_on >= (introduced_at AT TIME ZONE 'UTC')::date - 1)),
  CONSTRAINT introductions_struck CHECK ((struck_at IS NULL) = (struck_reason IS NULL) AND (struck_reason IS NULL OR char_length(btrim(struck_reason)) BETWEEN 5 AND 200)),
  CONSTRAINT introductions_writing CHECK ((consent_source = 'writing') = (consent_code = 'IN-WRITING'))
);
-- One standing record for a customer's request and a member; a struck-out one does not count.
CREATE UNIQUE INDEX introductions_once ON public.introductions (request_id, member_id) WHERE struck_at IS NULL;
CREATE INDEX introductions_member ON public.introductions (member_id);
CREATE INDEX introductions_day ON public.introductions (introduced_at);
ALTER TABLE public.introductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.introductions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.introductions TO service_role;

DO $$
DECLARE
  n integer;
  s text;
  b record;
BEGIN
  SELECT * INTO b FROM c72_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'introductions';
  IF n <> 20 THEN RAISE EXCEPTION 'c72_check_failed: % columns, expected 20', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND is_nullable = 'YES' AND column_default IS NULL AND ((table_name = 'help_requests' AND column_name = 'withdrawn_at' AND data_type = 'timestamp with time zone') OR (table_name = 'firms_applications' AND column_name = 'yearly_confirmed_on' AND data_type = 'date'));
  IF n <> 2 THEN RAISE EXCEPTION 'c72_check_failed: the two new columns are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.introductions'::regclass AND contype = 'f' AND confdeltype = 'n';
  IF n <> 2 THEN RAISE EXCEPTION 'c72_check_failed: % ties, expected 2', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.introductions'::regclass AND contype = 'c' AND convalidated;
  IF n <> 14 THEN RAISE EXCEPTION 'c72_check_failed: % rules, expected 14', n; END IF;
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO s FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.introductions'::regclass AND a.grantee = 'service_role'::regrole::oid;
  IF s IS DISTINCT FROM 'DELETE,INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'c72_check_failed: the rights of the server are %', s; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid IN ('public.introductions'::regclass, 'public.help_requests'::regclass) AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.introductions'::regclass) THEN RAISE EXCEPTION 'c72_check_failed: a browser role can reach a table'; END IF;
  IF (SELECT count(*) FROM public.introductions) <> 0
     OR (SELECT count(*) FROM public.help_requests) <> b.rn OR (SELECT coalesce(sum(hashtext((to_jsonb(h) - 'withdrawn_at')::text)::bigint), 0) FROM public.help_requests h) <> b.rh
     OR (SELECT count(*) FROM public.firms_applications) <> b.fn OR (SELECT coalesce(sum(hashtext((to_jsonb(f) - 'yearly_confirmed_on')::text)::bigint), 0) FROM public.firms_applications f) <> b.fh THEN
    RAISE EXCEPTION 'c72_check_failed: a row changed';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
