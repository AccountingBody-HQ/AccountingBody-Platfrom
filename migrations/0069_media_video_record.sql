-- ============================================================================
-- 0069_media_video_record.sql
-- Date: 28 Dec 2026 (the course system, release C1: the reading of the MC2
-- job, FINDINGS NZZZZZZZY in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: migration 0061 lets no item of media_items be published without the
-- key of a FILE. A video that stands on YouTube has an address and no file
-- of ours, so the record of a note's video could not be saved.
--
-- What changes:
--   1. The rule media_items_file_named: an item is made, approved or
--      published with a file, OR published with a public address.
--   2. A new index, media_items_one_video: a note or a lesson has at most
--      ONE published video.
--   3. A new function, media_video_record: the earlier video comes off and
--      the new one goes on in one step.
-- No row changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the
-- function and the index go and the rule of 0061 is made again. It stops
-- while an item without a file is published.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.media_items'::regclass AND conname = 'media_items_file_named' AND contype = 'c' AND convalidated AND pg_get_constraintdef(oid) NOT LIKE '%public_address%';
  IF n <> 1 THEN RAISE EXCEPTION 'c69_stop: the rule of migration 0061 is not there as it was made (or this file has already run)'; END IF;
  IF to_regprocedure('public.media_video_record(uuid, text, integer, text)') IS NOT NULL OR to_regclass('public.media_items_one_video') IS NOT NULL THEN RAISE EXCEPTION 'c69_stop: the function or the index already exists'; END IF;
  CREATE TEMP TABLE c69_before ON COMMIT DROP AS SELECT (SELECT count(*) FROM public.media_items) AS media, (SELECT count(*) FROM public.articles) AS articles;
END $$;

-- 1. A published item stands on a file of ours or on a public address.
ALTER TABLE public.media_items DROP CONSTRAINT media_items_file_named;
ALTER TABLE public.media_items
  ADD CONSTRAINT media_items_file_named CHECK (state IN ('planned', 'withdrawn') OR file_key IS NOT NULL OR (state = 'published' AND public_address IS NOT NULL));

-- 2. One video at a time.
CREATE UNIQUE INDEX media_items_one_video ON public.media_items (made_from) WHERE kind = 'lesson-video' AND state = 'published' AND made_from IS NOT NULL;

-- 3. The earlier one off and the new one on, in one step.
CREATE FUNCTION public.media_video_record(p_note uuid, p_address text, p_seconds integer, p_transcript text) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_stamp timestamptz;
  v_id    uuid;
BEGIN
  -- The note is held while its video changes: two presses in the same moment run one after the other.
  SELECT a.updated_at INTO v_stamp FROM public.articles a WHERE a.id = p_note AND a.status IN ('published', 'lesson') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no published note or lesson' USING ERRCODE = 'MV001'; END IF;
  UPDATE public.media_items SET state = 'withdrawn', updated_at = now() WHERE made_from = p_note AND kind = 'lesson-video' AND state = 'published';
  INSERT INTO public.media_items (kind, made_from, made_from_stamp, state, public_address, seconds, transcript)
    VALUES ('lesson-video', p_note, v_stamp, 'published', p_address, p_seconds, p_transcript) RETURNING id INTO v_id;
  RETURN v_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.media_video_record(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.media_video_record(uuid, text, integer, text) TO service_role;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.media_items'::regclass AND conname = 'media_items_file_named' AND convalidated AND pg_get_constraintdef(oid) LIKE '%public_address%';
  IF n <> 1 THEN RAISE EXCEPTION 'c69_check_failed: the rule is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_index WHERE indexrelid = 'public.media_items_one_video'::regclass AND indisunique AND indisvalid AND indpred IS NOT NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c69_check_failed: the index is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_proc WHERE oid = 'public.media_video_record(uuid, text, integer, text)'::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'] AND md5(prosrc) = '0246a25bb0dba2abc6116a2e8c90c403';
  IF n <> 1 THEN RAISE EXCEPTION 'c69_check_failed: the function is not as designed'; END IF;
  IF has_function_privilege('anon', 'public.media_video_record(uuid, text, integer, text)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.media_video_record(uuid, text, integer, text)', 'EXECUTE') OR has_function_privilege('public', 'public.media_video_record(uuid, text, integer, text)', 'EXECUTE') OR NOT has_function_privilege('service_role', 'public.media_video_record(uuid, text, integer, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'c69_check_failed: the rights on the function are not as designed';
  END IF;
  IF (SELECT (b.media, b.articles) IS DISTINCT FROM ((SELECT count(*) FROM public.media_items), (SELECT count(*) FROM public.articles)) FROM c69_before b) THEN RAISE EXCEPTION 'c69_check_failed: a row count changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
