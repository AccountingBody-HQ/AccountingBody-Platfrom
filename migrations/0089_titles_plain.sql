-- ============================================================================
-- 0089_titles_plain.sql
-- Date: 1 Jan 2027 (release CW4)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when nothing is left to do.
--
-- Why: some notes and question sets that came from the old site keep the code
-- of the sign "&" in their title ("Benefits &amp; Risks"), and a visitor reads
-- the code. Every page shows titles as plain text, so the text itself has to
-- be plain.
--
-- What changes: in public.articles and public.question_sets the code "&amp;"
-- becomes the sign "&" in the short texts alone: title, excerpt, seo_title,
-- seo_description, and the topic of a set. No body of a note, no address, no date, no status.
-- Left alone: lessons of a course and sets of a course (the course system
-- alone changes those). No other table, no column, no right.
--
-- Undo: none is needed (the sign is what the titles meant); the backup taken
-- just before the step holds the old texts.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  notes integer;
  sets  integer;
BEGIN
  SELECT count(*) INTO notes FROM public.articles
   WHERE status NOT IN ('lesson-draft', 'lesson') AND concat_ws(' ', title, excerpt, seo_title, seo_description) LIKE '%&amp;%';
  SELECT count(*) INTO sets FROM public.question_sets
   WHERE course_id IS NULL AND concat_ws(' ', title, excerpt, topic, seo_title, seo_description) LIKE '%&amp;%';
  IF notes + sets = 0 THEN RAISE EXCEPTION 'c89_stop: it has run already, or there is nothing to do'; END IF;
  IF notes + sets > 1500 THEN RAISE EXCEPTION 'c89_stop: % rows are more than this step was made for', notes + sets; END IF;

  UPDATE public.articles
     SET title = replace(replace(title, '&amp;amp;', '&amp;'), '&amp;', '&'), excerpt = replace(replace(excerpt, '&amp;amp;', '&amp;'), '&amp;', '&'),
         seo_title = replace(replace(seo_title, '&amp;amp;', '&amp;'), '&amp;', '&'), seo_description = replace(replace(seo_description, '&amp;amp;', '&amp;'), '&amp;', '&')
   WHERE status NOT IN ('lesson-draft', 'lesson') AND concat_ws(' ', title, excerpt, seo_title, seo_description) LIKE '%&amp;%';

  UPDATE public.question_sets
     SET title = replace(replace(title, '&amp;amp;', '&amp;'), '&amp;', '&'), excerpt = replace(replace(excerpt, '&amp;amp;', '&amp;'), '&amp;', '&'), topic = replace(replace(topic, '&amp;amp;', '&amp;'), '&amp;', '&'),
         seo_title = replace(replace(seo_title, '&amp;amp;', '&amp;'), '&amp;', '&'), seo_description = replace(replace(seo_description, '&amp;amp;', '&amp;'), '&amp;', '&')
   WHERE course_id IS NULL AND concat_ws(' ', title, excerpt, topic, seo_title, seo_description) LIKE '%&amp;%';

  IF EXISTS (SELECT 1 FROM public.articles WHERE status NOT IN ('lesson-draft', 'lesson') AND concat_ws(' ', title, excerpt, seo_title, seo_description) LIKE '%&amp;%')
     OR EXISTS (SELECT 1 FROM public.question_sets WHERE course_id IS NULL AND concat_ws(' ', title, excerpt, topic, seo_title, seo_description) LIKE '%&amp;%') THEN
    RAISE EXCEPTION 'c89_stop: the code stands somewhere still';
  END IF;
END $$;

COMMIT;
