-- ============================================================================
-- 0092_adviser_notes.sql
-- Date: 2 Jan 2027 (part 3, the wave systems: release DS2, the adviser's desk,
-- its second half; the owner's decision D1368)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the adviser reads the open screens of the admin and leaves the owner a
-- recommendation; it needs a place to stand until he has read it.
--
-- What changes:
--   1. ONE new table, public.adviser_notes, empty. The server alone reads and
--      writes it; no row can be deleted through the site. No person's data:
--      the site refuses an address or a number in a note.
--   2. ONE rule of public.adviser_acts: the list of names of acts grows from
--      39 to 44. The 39 names stay in it, so the site as it stands keeps
--      working.
-- No other table, no existing row, no right of any other table.
--
-- Undo (kept in ab-control, never run without the owner): db/undo92.sql
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.adviser_notes') IS NOT NULL THEN RAISE EXCEPTION 'c92_stop: it has run already'; END IF;
  IF to_regclass('public.adviser_advice') IS NULL THEN RAISE EXCEPTION 'c92_stop: 0091 comes first'; END IF;
END $$;

CREATE TABLE public.adviser_notes (
  id      uuid        NOT NULL DEFAULT gen_random_uuid(),
  at      timestamptz NOT NULL DEFAULT now(),
  area    text        NOT NULL CONSTRAINT adviser_notes_area CHECK (area IN ('articles', 'questions', 'courses', 'scholarships', 'providers', 'books', 'newsletter')),
  item_id uuid        NOT NULL,
  title   text        NOT NULL CONSTRAINT adviser_notes_title CHECK (char_length(title) BETWEEN 1 AND 300),
  page    text        NOT NULL CONSTRAINT adviser_notes_page CHECK (page ~ '^[a-z][a-z0-9/_-]{0,199}$'),
  line    text        NOT NULL CONSTRAINT adviser_notes_line CHECK (char_length(line) BETWEEN 10 AND 600),
  done_at timestamptz,
  CONSTRAINT adviser_notes_pkey PRIMARY KEY (id)
);
COMMENT ON TABLE public.adviser_notes IS 'what the adviser recommends to the owner, shown on the Command Centre until he puts it away; no person''s data (0092)';
CREATE INDEX adviser_notes_open ON public.adviser_notes (at) WHERE done_at IS NULL;
ALTER TABLE public.adviser_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.adviser_notes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.adviser_notes TO service_role;

ALTER TABLE public.adviser_acts DROP CONSTRAINT adviser_acts_act;
ALTER TABLE public.adviser_acts ADD CONSTRAINT adviser_acts_act CHECK (act IN (
  'lessons.read', 'lessons.text', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'lessons.correct',
  'assessments.read', 'assessments.text', 'assessments.start', 'assessments.again', 'assessments.prompt', 'assessments.answer',
  'quality.read', 'quality.part', 'quality.start', 'quality.prompt', 'quality.answer',
  'news.read', 'news.text', 'news.prompt', 'news.save', 'news.edit', 'news.checkprompt', 'news.checksave',
  'studio.plan', 'studio.list', 'studio.search', 'studio.lookup', 'studio.note', 'studio.news', 'studio.prompt', 'studio.check', 'studio.shelf', 'studio.keep',
  'desk.read', 'desk.listing', 'desk.advise', 'desk.approve', 'desk.totals', 'desk.list', 'desk.item', 'desk.note', 'desk.notes',
  'refused'));
COMMENT ON TABLE public.adviser_acts IS 'every request the site took from the post box through the adviser''s door; no person''s data, no answer text (0084 to 0092)';

DO $$
DECLARE
  d text;
  n integer;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act' AND convalidated;
  IF d IS NULL THEN RAISE EXCEPTION 'c92_check_failed: the rule does not stand, or is not proved on the rows'; END IF;
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z.]+''', 'g');
  IF n <> 44 THEN RAISE EXCEPTION 'c92_check_failed: the rule names % acts, not 44', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_notes';
  IF n <> 8 THEN RAISE EXCEPTION 'c92_check_failed: adviser_notes has % columns, not 8', n; END IF;
  IF (SELECT count(*) FROM public.adviser_notes) <> 0 THEN RAISE EXCEPTION 'c92_check_failed: adviser_notes is not empty'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.adviser_notes'::regclass) THEN RAISE EXCEPTION 'c92_check_failed: row security is off'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_notes'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c92_check_failed: a browser role holds a right'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_notes'::regclass AND a.grantee = 'service_role'::regrole;
  IF n <> 3 OR has_table_privilege('service_role', 'public.adviser_notes', 'DELETE') THEN RAISE EXCEPTION 'c92_check_failed: the server''s rights on adviser_notes are not as designed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
