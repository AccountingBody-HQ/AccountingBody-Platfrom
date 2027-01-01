-- ============================================================================
-- 0087_adviser_acts_studio.sql
-- Date: 1 Jan 2027 (part 1, the course system: release TD4, the adviser's door,
-- its fourth stage; the owner's decisions D1336 and D1340)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: through the door the Content Studio can now be read too: its plan, a
-- prompt, and what its checks say of an answer (nothing is saved there). The
-- record of acts names each act, so its list of names grows.
--
-- What changes: ONE rule of ONE table. public.adviser_acts: the list of names
--   the column "act" may hold (adviser_acts_act) grows from 25 to 33. The 25
--   names it held stay in it, so the site as it stands keeps working.
-- No row changes, no column, no right, no other table.
--
-- Undo (kept in ab-control, never run without the owner): db/undo87.sql
-- (the rule as 0086 made it; it refuses while a row holds a new name).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.adviser_acts') IS NULL THEN RAISE EXCEPTION 'c87_stop: public.adviser_acts is not there (0084 comes first)'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act') THEN RAISE EXCEPTION 'c87_stop: the rule adviser_acts_act is not there'; END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act') LIKE '%studio.plan%' THEN RAISE EXCEPTION 'c87_stop: it has run already'; END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act') NOT LIKE '%news.checksave%' THEN RAISE EXCEPTION 'c87_stop: 0086 comes first'; END IF;
END $$;

ALTER TABLE public.adviser_acts DROP CONSTRAINT adviser_acts_act;
ALTER TABLE public.adviser_acts ADD CONSTRAINT adviser_acts_act CHECK (act IN (
  'lessons.read', 'lessons.text', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'lessons.correct',
  'assessments.read', 'assessments.text', 'assessments.start', 'assessments.again', 'assessments.prompt', 'assessments.answer',
  'quality.read', 'quality.part', 'quality.start', 'quality.prompt', 'quality.answer',
  'news.read', 'news.text', 'news.prompt', 'news.save', 'news.edit', 'news.checkprompt', 'news.checksave',
  'studio.plan', 'studio.list', 'studio.search', 'studio.lookup', 'studio.note', 'studio.news', 'studio.prompt', 'studio.check',
  'refused'));
COMMENT ON TABLE public.adviser_acts IS 'every request the site took from the post box through the adviser''s door; no person''s data, no answer text (0084 to 0087)';

DO $$
DECLARE
  d text;
  n integer;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act' AND convalidated;
  IF d IS NULL THEN RAISE EXCEPTION 'c87_check_failed: the rule does not stand, or is not proved on the rows'; END IF;
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z.]+''', 'g');
  IF n <> 33 THEN RAISE EXCEPTION 'c87_check_failed: the rule names % acts, not 33', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_acts';
  IF n <> 10 THEN RAISE EXCEPTION 'c87_check_failed: adviser_acts has % columns, not 10', n; END IF;
END $$;

COMMIT;
