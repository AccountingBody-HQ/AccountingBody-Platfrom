-- ============================================================================
-- 0094_newsletter_timetable.sql
-- Date: 2 Jan 2027 (part 3, the marketing suite, stage 3: release MK2, a send
-- goes on by itself and may begin at a time the team set; D1309, D1311)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: an issue to more readers than the 24 hours let through waited for
-- somebody to press "Go on" each day, and no issue could be set for a time.
--
-- What changes: TWO new empty columns on public.newsletter_sends:
--   begin_at  when the team wants a tested issue to begin (the rule: only a
--             tested issue has one);
--   moved_at  when a send last moved on, so that the timetable leaves a send
--             alone that somebody is running in a window.
-- No default, so no row is rewritten; no UPDATE, INSERT or DELETE runs here.
-- The rights of the table stay as they are.
--
-- Undo (kept in ab-control, never run without the owner): db/undo94.sql
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.newsletter_sends') IS NULL THEN RAISE EXCEPTION 'c94_stop: public.newsletter_sends is not there'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends' AND column_name IN ('begin_at', 'moved_at')) THEN RAISE EXCEPTION 'c94_stop: it has run already'; END IF;
END $$;

ALTER TABLE public.newsletter_sends ADD COLUMN begin_at timestamptz, ADD COLUMN moved_at timestamptz,
  ADD CONSTRAINT newsletter_sends_begin CHECK (begin_at IS NULL OR state = 'tested');
COMMENT ON COLUMN public.newsletter_sends.begin_at IS 'when the team wants this tested issue to begin; empty: when somebody presses (0094)';
COMMENT ON COLUMN public.newsletter_sends.moved_at IS 'when this send last moved on (0094)';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'newsletter_sends' AND column_name IN ('begin_at', 'moved_at') AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 2 THEN RAISE EXCEPTION 'c94_check_failed: % of the 2 columns stand as designed', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.newsletter_sends'::regclass AND conname = 'newsletter_sends_begin' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c94_check_failed: the rule of the time does not stand'; END IF;
  SELECT count(*) INTO n FROM public.newsletter_sends WHERE begin_at IS NOT NULL OR moved_at IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c94_check_failed: % rows hold a time nobody set', n; END IF;
  SELECT count(*) INTO n FROM (VALUES ('begin_at'), ('moved_at')) c(name), (VALUES ('SELECT'), ('UPDATE')) r(way) WHERE has_column_privilege('service_role', 'public.newsletter_sends', c.name, r.way);
  IF n <> 4 THEN RAISE EXCEPTION 'c94_check_failed: the server holds % of its 4 rights on the new columns', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
