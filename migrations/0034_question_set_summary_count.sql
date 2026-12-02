-- ============================================================================
-- 0034_question_set_summary_count.sql
-- Date: 2 Dec 2026 (owner decision D381)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved D381 database step, after a fresh backup and before the
-- D381 release is merged. The outcome is recorded in ab-control. Do not run
-- it again: Part B stops itself unless exactly one set still matches.
--
-- Why: a practice set's summary must not state how many questions the set
-- has, because the site shows a few questions at a time (D381). The summary
-- of set AB-QZ-00183 starts "Twenty applied questions on ...".
--
-- What changes: ONLY the one published set whose content_id is AB-QZ-00183,
-- and ONLY two columns: excerpt loses its first word "Twenty " and its next
-- letter becomes a capital ("Applied questions on ..."), and
-- seo_description is set from the new excerpt by the same rule the publish
-- route uses (the excerpt itself when it is 160 characters or fewer, else
-- cut at 160 characters at a word and ended with "..."). No other column,
-- row, table, policy or grant is changed. updated_at is not touched.
--
-- Part A also counts (read-only) the other published sets whose summary
-- states a number of questions, and lists their content ids for the private
-- report. They are NOT changed here; any change to them is a later step that
-- the owner sees first.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once (its output holds
-- the old values: save them in the private report, they are the undo) ->
-- Part A again (read-only) -> the D381 release is merged -> the public pages
-- catch up within 1 hour.
-- Undo: Part C, with the old values saved from Part B, only with the owner's
-- approval.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'question_sets' AND column_name IN ('content_id', 'status', 'excerpt', 'seo_description');
-- SELECT 'a|sets|' || count(*) FROM public.question_sets;
-- SELECT 'a|published|' || count(*) FROM public.question_sets WHERE status = 'published';
-- SELECT 'a|target|rows|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') || '|starts_twenty|' || count(*) FILTER (WHERE left(excerpt, 7) = 'Twenty ') || '|ascii|' || count(*) FILTER (WHERE excerpt ~ '^[ -~]+$') || '|excerpt_len|' || coalesce(max(char_length(excerpt)), -1) || '|seo_len|' || coalesce(max(char_length(seo_description)), -1) || '|seo_is_excerpt|' || count(*) FILTER (WHERE seo_description = excerpt) FROM public.question_sets WHERE content_id = 'AB-QZ-00183';
-- SELECT 'a|summary_count|' || count(*) FROM public.question_sets WHERE status = 'published' AND excerpt ~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y';
-- SELECT 'a|seo_count|' || count(*) FROM public.question_sets WHERE status = 'published' AND seo_description ~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y';
-- SELECT 'a|summary_count_ids|' || coalesce(string_agg(content_id, ',' ORDER BY content_id), '') FROM public.question_sets WHERE status = 'published' AND excerpt ~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y';
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.question_sets'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TEMP TABLE d381_target ON COMMIT DROP AS
  SELECT id, excerpt AS old_excerpt, seo_description AS old_seo,
         upper(substr(excerpt, 8, 1)) || substr(excerpt, 9) AS new_excerpt
    FROM public.question_sets
   WHERE content_id = 'AB-QZ-00183';

-- The undo: the old values of the one row that is about to change.
SELECT 'b|undo|old_excerpt|' || coalesce(old_excerpt, '<null>') FROM d381_target;
SELECT 'b|undo|old_seo_description|' || coalesce(old_seo, '<null>') FROM d381_target;

DO $$
DECLARE
  n_rows    integer;
  n_ok      integer;
  n_changed integer;
  n_after   integer;
BEGIN
  SELECT count(*) INTO n_rows FROM d381_target;
  IF n_rows <> 1 THEN
    RAISE EXCEPTION 'd381_stop: % rows with content_id AB-QZ-00183, expected 1', n_rows;
  END IF;
  SELECT count(*) INTO n_ok
    FROM d381_target t JOIN public.question_sets q ON q.id = t.id
   WHERE q.status = 'published'
     AND left(t.old_excerpt, 7) = 'Twenty '
     AND substr(t.old_excerpt, 8, 1) ~ '^[a-z]$'
     AND t.old_excerpt ~ '^[ -~]+$';
  IF n_ok <> 1 THEN
    RAISE EXCEPTION 'd381_stop: the set is not published, or its summary does not start with "Twenty " and a small letter, or is not plain text';
  END IF;

  UPDATE public.question_sets q
     SET excerpt = t.new_excerpt,
         seo_description = CASE
           WHEN char_length(t.new_excerpt) <= 160 THEN t.new_excerpt
           ELSE regexp_replace(substr(t.new_excerpt, 1, 160), '\s+\S*$', '...')
         END
    FROM d381_target t
   WHERE q.id = t.id
     AND q.content_id = 'AB-QZ-00183'
     AND q.excerpt = t.old_excerpt;
  GET DIAGNOSTICS n_changed = ROW_COUNT;
  IF n_changed <> 1 THEN
    RAISE EXCEPTION 'd381_stop: % rows changed, expected 1', n_changed;
  END IF;

  SELECT count(*) INTO n_after
    FROM public.question_sets q JOIN d381_target t ON q.id = t.id
   WHERE q.excerpt = t.new_excerpt
     AND left(q.excerpt, 7) <> 'Twenty '
     AND q.excerpt !~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y'
     AND char_length(q.excerpt) = char_length(t.old_excerpt) - 7
     AND char_length(q.seo_description) <= 163;
  IF n_after <> 1 THEN
    RAISE EXCEPTION 'd381_check_failed: the new summary is not as expected';
  END IF;
END $$;

SELECT 'b|changed|1|excerpt_len|' || char_length(q.excerpt)
       || '|seo_len|' || char_length(q.seo_description)
       || '|seo_is_excerpt|' || (q.seo_description = q.excerpt)
  FROM public.question_sets q JOIN d381_target t ON q.id = t.id;
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval; <OLD_EXCERPT> and <OLD_SEO>
-- are the two values saved from Part B's output, written as dollar-quoted
-- texts so no quote inside them needs escaping)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- UPDATE public.question_sets
--    SET excerpt = $old$<OLD_EXCERPT>$old$, seo_description = $old$<OLD_SEO>$old$
--  WHERE content_id = 'AB-QZ-00183';
-- -- expect UPDATE 1; any other count → ROLLBACK;
-- COMMIT;
