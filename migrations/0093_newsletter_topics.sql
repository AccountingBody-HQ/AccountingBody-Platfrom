-- ============================================================================
-- 0093_newsletter_topics.sql
-- Date: 2 Jan 2027 (part 3, the marketing suite, stage 2: release MK1, a
-- reader chooses what the newsletter sends, and an issue says what it covers;
-- D1309, D1311)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: until now a reader could only take the whole newsletter or none.
--
-- What changes: ONE new empty column on each of two tables:
--   1. public.email_subscribers.topics: what this reader wants to hear about.
--   2. public.newsletter_sends.topics: what this issue covers.
-- Empty means everything, for both, so every reader and every issue on record
-- stays exactly as it is. No default, so no row is rewritten; no UPDATE,
-- INSERT or DELETE runs here. The rights of both tables stay as they are.
--
-- Undo (kept in ab-control, never run without the owner): db/undo93.sql
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.email_subscribers') IS NULL OR to_regclass('public.newsletter_sends') IS NULL THEN RAISE EXCEPTION 'c93_stop: a table is not there'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('email_subscribers', 'newsletter_sends') AND column_name = 'topics') THEN RAISE EXCEPTION 'c93_stop: it has run already'; END IF;
END $$;

ALTER TABLE public.email_subscribers ADD COLUMN topics text[]
  CONSTRAINT email_subscribers_topics CHECK (topics IS NULL OR (cardinality(topics) BETWEEN 1 AND 3 AND array_position(topics, NULL) IS NULL AND topics <@ ARRAY['jobs', 'study', 'news', 'scholarships']));
COMMENT ON COLUMN public.email_subscribers.topics IS 'what this reader wants the newsletter to be about; empty: everything (0093)';

ALTER TABLE public.newsletter_sends ADD COLUMN topics text[]
  CONSTRAINT newsletter_sends_topics CHECK (topics IS NULL OR (cardinality(topics) BETWEEN 1 AND 3 AND array_position(topics, NULL) IS NULL AND topics <@ ARRAY['jobs', 'study', 'news', 'scholarships']));
COMMENT ON COLUMN public.newsletter_sends.topics IS 'what this issue covers; empty: everything, so every reader gets it (0093)';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('email_subscribers', 'newsletter_sends') AND column_name = 'topics' AND is_nullable = 'YES' AND column_default IS NULL AND data_type = 'ARRAY';
  IF n <> 2 THEN RAISE EXCEPTION 'c93_check_failed: % of the 2 columns stand as designed', n; END IF;
  SELECT (SELECT count(*) FROM public.email_subscribers WHERE topics IS NOT NULL) + (SELECT count(*) FROM public.newsletter_sends WHERE topics IS NOT NULL) INTO n;
  IF n <> 0 THEN RAISE EXCEPTION 'c93_check_failed: % rows hold a choice nobody made', n; END IF;
  SELECT count(*) INTO n FROM (VALUES ('public.email_subscribers'), ('public.newsletter_sends')) t(name), (VALUES ('SELECT'), ('UPDATE')) r(way) WHERE has_column_privilege('service_role', t.name, 'topics', r.way);
  IF n <> 4 THEN RAISE EXCEPTION 'c93_check_failed: the server holds % of its 4 rights on the new columns', n; END IF;
  SELECT count(*) INTO n FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'newsletter_sends' AND column_name = 'topics' AND grantee IN ('anon', 'authenticated', 'PUBLIC');
  IF n <> 0 THEN RAISE EXCEPTION 'c93_check_failed: a visitor can reach newsletter_sends.topics'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
