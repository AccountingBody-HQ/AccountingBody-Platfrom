-- ============================================================================
-- 0088_studio_shelf.sql
-- Date: 1 Jan 2027 (release TD5, the adviser's door, its fifth stage; the
-- owner's decisions D1336 and D1340)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the adviser writes, the owner reads and approves. Finished work (a set
-- of questions, a note or guide, an explainer, a better version of a note)
-- needs a place where it waits for him; the Content Studio had none.
--
-- What changes:
--   1. ONE new table, public.studio_shelf, empty. The server alone reads and
--      writes it; no row can be deleted through the site. The text of a piece
--      of work that is published or sent back is emptied, so the table stays
--      small. It holds no person's data.
--   2. ONE rule of public.adviser_acts: the list of names the column "act" may
--      hold (adviser_acts_act) grows from 33 to 35. The 33 names stay in it,
--      so the site as it stands keeps working.
-- No other table, no row, no right of any other table.
--
-- Undo (kept in ab-control, never run without the owner): db/undo88.sql
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.studio_shelf') IS NOT NULL THEN RAISE EXCEPTION 'c88_stop: it has run already'; END IF;
  IF to_regclass('public.adviser_acts') IS NULL THEN RAISE EXCEPTION 'c88_stop: public.adviser_acts is not there (0084 comes first)'; END IF;
  IF coalesce((SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act'), '') NOT LIKE '%studio.check%' THEN RAISE EXCEPTION 'c88_stop: 0087 comes first'; END IF;
END $$;

CREATE TABLE public.studio_shelf (
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  kind       text        NOT NULL CONSTRAINT studio_shelf_kind CHECK (kind IN ('questions', 'document', 'explainer', 'upgrade')),
  title      text        NOT NULL CONSTRAINT studio_shelf_title CHECK (char_length(title) BETWEEN 1 AND 300),
  ask        jsonb       NOT NULL CONSTRAINT studio_shelf_ask CHECK (jsonb_typeof(ask) = 'object'),
  answer     text        NOT NULL CONSTRAINT studio_shelf_answer CHECK (char_length(answer) <= 300000),
  score      smallint    NOT NULL DEFAULT 0 CONSTRAINT studio_shelf_score CHECK (score BETWEEN 0 AND 100),
  state      text        NOT NULL DEFAULT 'waiting' CONSTRAINT studio_shelf_state CHECK (state IN ('waiting', 'published', 'back')),
  line       text        CONSTRAINT studio_shelf_line CHECK (line IS NULL OR char_length(line) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz,
  CONSTRAINT studio_shelf_pkey PRIMARY KEY (id),
  CONSTRAINT studio_shelf_whole CHECK ((state = 'waiting') = (closed_at IS NULL) AND (state = 'waiting') = (answer <> '') AND (state = 'back') = (line IS NOT NULL))
);
COMMENT ON TABLE public.studio_shelf IS 'finished work of the adviser that waits for the owner in the Content Studio; the text is emptied when it is published or sent back; no person''s data (0088)';
CREATE UNIQUE INDEX studio_shelf_waiting_once ON public.studio_shelf (kind, title) WHERE state = 'waiting';
ALTER TABLE public.studio_shelf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.studio_shelf FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.studio_shelf TO service_role;

ALTER TABLE public.adviser_acts DROP CONSTRAINT adviser_acts_act;
ALTER TABLE public.adviser_acts ADD CONSTRAINT adviser_acts_act CHECK (act IN (
  'lessons.read', 'lessons.text', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'lessons.correct',
  'assessments.read', 'assessments.text', 'assessments.start', 'assessments.again', 'assessments.prompt', 'assessments.answer',
  'quality.read', 'quality.part', 'quality.start', 'quality.prompt', 'quality.answer',
  'news.read', 'news.text', 'news.prompt', 'news.save', 'news.edit', 'news.checkprompt', 'news.checksave',
  'studio.plan', 'studio.list', 'studio.search', 'studio.lookup', 'studio.note', 'studio.news', 'studio.prompt', 'studio.check', 'studio.shelf', 'studio.keep',
  'refused'));
COMMENT ON TABLE public.adviser_acts IS 'every request the site took from the post box through the adviser''s door; no person''s data, no answer text (0084 to 0088)';

DO $$
DECLARE
  d text;
  n integer;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act' AND convalidated;
  IF d IS NULL THEN RAISE EXCEPTION 'c88_check_failed: the rule does not stand, or is not proved on the rows'; END IF;
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z.]+''', 'g');
  IF n <> 35 THEN RAISE EXCEPTION 'c88_check_failed: the rule names % acts, not 35', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'studio_shelf';
  IF n <> 10 THEN RAISE EXCEPTION 'c88_check_failed: studio_shelf has % columns, not 10', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.studio_shelf'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c88_check_failed: a browser role holds a right'; END IF;
  IF has_table_privilege('service_role', 'public.studio_shelf', 'DELETE') THEN RAISE EXCEPTION 'c88_check_failed: the server may delete'; END IF;
END $$;

COMMIT;
