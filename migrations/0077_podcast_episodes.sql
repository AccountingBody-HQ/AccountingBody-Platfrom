-- ============================================================================
-- 0077_podcast_episodes.sql
-- Date: 29 Dec 2026 (the course system, release C4: the podcast; D1224)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: the site gets a podcast of its own: a page for each episode and one
-- feed that Spotify, YouTube and every podcast app read. The table of media
-- (migration 0060) knows the kind 'episode' and has no place for its texts.
--
-- What changes: public.media_items gains FIVE columns, all empty for every
-- row that stands: title, slug (the episode's address), notes (the show
-- notes), bytes (the size of the sound file, which a feed must name) and
-- published_at. One rule: an episode that is published names all it needs.
-- One index: an address belongs to one episode for ever, also after that
-- episode was taken off, because apps and links remember it.
-- No existing row changes: no UPDATE, INSERT or DELETE runs. The rights stay
-- as they are: the server alone reads and writes this table.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the index,
-- the rule and the five columns go, while no episode stands.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'media_items';
  IF n <> 11 THEN RAISE EXCEPTION 'c77_stop: media_items has % columns, expected 11 (already applied, or not the table this change was designed against)', n; END IF;
  SELECT count(*) INTO n FROM public.media_items WHERE kind = 'episode';
  IF n <> 0 THEN RAISE EXCEPTION 'c77_stop: % episodes stand already', n; END IF;
END $$;

ALTER TABLE public.media_items
  ADD COLUMN title        text        CHECK (title IS NULL OR (char_length(title) BETWEEN 3 AND 120 AND title = btrim(title) AND title !~ '[<>]')),
  ADD COLUMN slug         text        CHECK (slug IS NULL OR (char_length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')),
  ADD COLUMN notes        text        CHECK (notes IS NULL OR (char_length(notes) BETWEEN 40 AND 4000 AND notes !~ '[<>]')),
  ADD COLUMN bytes        bigint      CHECK (bytes IS NULL OR bytes BETWEEN 1 AND 500000000),
  ADD COLUMN published_at timestamptz,
  ADD CONSTRAINT media_items_episode_whole CHECK (kind <> 'episode' OR state <> 'published' OR
    (title IS NOT NULL AND slug IS NOT NULL AND notes IS NOT NULL AND bytes IS NOT NULL AND published_at IS NOT NULL AND file_key IS NOT NULL AND public_address IS NOT NULL AND seconds IS NOT NULL AND coalesce(btrim(transcript), '') <> ''));

CREATE UNIQUE INDEX media_items_one_episode ON public.media_items (slug) WHERE kind = 'episode' AND slug IS NOT NULL;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'media_items' AND column_name IN ('title', 'slug', 'notes', 'bytes', 'published_at') AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 5 THEN RAISE EXCEPTION 'c77_check_failed: % of the five columns are as designed', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.media_items'::regclass AND conname = 'media_items_episode_whole' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c77_check_failed: the rule is not there'; END IF;
  SELECT count(*) INTO n FROM pg_index WHERE indexrelid = 'public.media_items_one_episode'::regclass AND indisunique AND indisvalid AND indpred IS NOT NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c77_check_failed: the index is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.media_items'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c77_check_failed: a browser role holds % rights on the table', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
