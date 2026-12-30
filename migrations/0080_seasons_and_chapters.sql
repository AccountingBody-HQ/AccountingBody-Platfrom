-- ============================================================================
-- 0080_seasons_and_chapters.sql
-- Date: 30 Dec 2026 (the course system, release PG: the podcast's seasons; a
-- course published chapter by chapter; the files a course gives its learners)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- PART 1, THE SEASONS (the blueprint of the course system, section 8): one
-- show, a season for each course, one for the news, and any series of its
-- own. Podcast apps order the episodes of a season by its number and theirs.
--
-- What changes: public.media_items gains THREE columns, empty for every row
-- that stands: season (its number), season_name, season_place (the number of
-- the episode in it). One rule: all three or none, on an episode only. One
-- index: a place in a season belongs to one episode for ever, also after it
-- was taken off, because apps remember it.
-- No existing row changes: no UPDATE, INSERT or DELETE runs. The rights stay
-- as they are: the server alone reads and writes this table.
--
-- PART 2, THE CHAPTERS AND THE FILES (sections 5 and 13): a long course may go
-- out chapter by chapter. Until now a course went live whole or not at all,
-- and stood still from then on.
--
-- What changes: public.courses gains TWO columns, empty for every course that
-- stands: release_chapters (the next sign-off and publishing speak of the
-- first so many chapters; empty: of the whole course) and live_chapters (so
-- many are published; empty for a course that is published whole or not at
-- all). public.course_signoffs gains one, empty: went_live_at; the index that
-- lets one sign-off stand for a course now speaks of those that wait to go
-- live. One new table, public.course_files, empty. Three new functions; TEN
-- functions made anew: for a course without those numbers each does what it
-- did, and the fingerprints of texts and sign-offs stay the same.
-- No existing row changes: no UPDATE, INSERT or DELETE runs here.
--
-- What stands still in a course published by chapters: every published lesson
-- and its check, every test of the published chapters, the sign-off in force,
-- the course itself, its design, its chapters. What goes on: the lessons, the
-- tests and the checks of the chapters behind them, by the course system only.
--
-- Undo (kept in ab-control, never run without the owner): the ten functions
-- as they were, then everything new goes, while nothing uses it.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'media_items';
  IF n <> 16 THEN RAISE EXCEPTION 'c80_stop: media_items has % columns, expected 16 (already applied, or not the table this change was designed against)', n; END IF;
END $$;

ALTER TABLE public.media_items
  ADD COLUMN season       integer CHECK (season IS NULL OR season BETWEEN 1 AND 999),
  ADD COLUMN season_name  text    CHECK (season_name IS NULL OR (char_length(season_name) BETWEEN 3 AND 100 AND season_name = btrim(season_name) AND season_name !~ '[<>]')),
  ADD COLUMN season_place integer CHECK (season_place IS NULL OR season_place BETWEEN 1 AND 9999),
  ADD CONSTRAINT media_items_season_whole CHECK (num_nonnulls(season, season_name, season_place) IN (0, 3) AND (season IS NULL OR kind = 'episode'));

CREATE UNIQUE INDEX media_items_one_season_place ON public.media_items (season, season_place) WHERE season IS NOT NULL;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'media_items' AND column_name IN ('season', 'season_name', 'season_place') AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 3 THEN RAISE EXCEPTION 'c80_check_failed: % of the three columns are as designed', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.media_items'::regclass AND conname = 'media_items_season_whole' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c80_check_failed: the rule is not there'; END IF;
  SELECT count(*) INTO n FROM pg_index WHERE indexrelid = 'public.media_items_one_season_place'::regclass AND indisunique AND indisvalid AND indpred IS NOT NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c80_check_failed: the index is not as designed'; END IF;
  SELECT count(*) INTO n FROM public.media_items WHERE season IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c80_check_failed: % rows have a season already', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.media_items'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c80_check_failed: a browser role holds % rights on the table', n; END IF;
END $$;


DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses' AND column_name IN ('release_chapters', 'live_chapters')) OR to_regclass('public.course_files') IS NOT NULL THEN RAISE EXCEPTION 'c80_stop: already applied'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_quality_state(uuid)'))) IS DISTINCT FROM '87844f5e473d2289ac0041e35cab54ed' THEN RAISE EXCEPTION 'c80_stop: the function course_quality_state is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_review_stamp(uuid)'))) IS DISTINCT FROM '3ff2c424f422f85192cb27875ea6f707' THEN RAISE EXCEPTION 'c80_stop: the function course_review_stamp is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_state_stamp(uuid)'))) IS DISTINCT FROM 'd70859c078aec36684081d483c77d32b' THEN RAISE EXCEPTION 'c80_stop: the function course_state_stamp is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_sign(uuid, integer, text, text)'))) IS DISTINCT FROM 'f76441927d690c5e8d5e02cadbe5fcbc' THEN RAISE EXCEPTION 'c80_stop: the function course_sign is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_publish(uuid, integer, text)'))) IS DISTINCT FROM 'd525902dc59c23f28d2b6b13c9edd4f5' THEN RAISE EXCEPTION 'c80_stop: the function course_publish is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_unpublish(uuid)'))) IS DISTINCT FROM 'd971386ddda597fc2c3016ba07e0babf' THEN RAISE EXCEPTION 'c80_stop: the function course_unpublish is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_system_stop()'))) IS DISTINCT FROM '9de23636d0721ec12c2aee10bf0263f2' THEN RAISE EXCEPTION 'c80_stop: the function course_system_stop is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_set_stop()'))) IS DISTINCT FROM '2f447567ad92bae4235a590b3a001d33' THEN RAISE EXCEPTION 'c80_stop: the function course_set_stop is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_proof_stop()'))) IS DISTINCT FROM '7258ec5979514483cec850fc2020e994' THEN RAISE EXCEPTION 'c80_stop: the function course_proof_stop is not the one this change was made from'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_lesson_correct(uuid, text, jsonb, text, jsonb)'))) IS DISTINCT FROM 'a5297e376a23b4ea7972e5fff5613a8f' THEN RAISE EXCEPTION 'c80_stop: the function course_lesson_correct is not the one this change was made from'; END IF;
  CREATE TEMP TABLE c80_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses, (SELECT count(*) FROM public.course_signoffs) AS signoffs, (SELECT count(*) FROM public.course_checks) AS checks,
           (SELECT count(*) FROM public.articles) AS articles, (SELECT count(*) FROM public.question_sets) AS sets, (SELECT count(*) FROM public.questions) AS questions,
           (SELECT coalesce(jsonb_agg(jsonb_build_array(c.id, public.course_review_stamp(c.id), public.course_state_stamp(c.id)) ORDER BY c.id), '[]'::jsonb) FROM public.courses c WHERE c.kind = 'planned') AS stamps;
END $$;

-- 1. The two numbers.
ALTER TABLE public.courses
  ADD COLUMN release_chapters integer CONSTRAINT courses_release_chapters_range CHECK (release_chapters IS NULL OR (release_chapters BETWEEN 1 AND 99 AND kind IS NOT NULL)),
  ADD COLUMN live_chapters integer CONSTRAINT courses_live_chapters_range CHECK (live_chapters IS NULL OR (live_chapters BETWEEN 1 AND 99 AND published_signoff IS NOT NULL));

-- 1b. One sign-off waits at a time; beside it stands the one that a course published by chapters went live with.
ALTER TABLE public.course_signoffs ADD COLUMN went_live_at timestamptz;
DROP INDEX public.course_signoffs_one_in_force;
CREATE UNIQUE INDEX course_signoffs_one_in_force ON public.course_signoffs (course_id) WHERE withdrawn_at IS NULL AND went_live_at IS NULL;

-- 2. The files of a course: a workbook to work along with, a data set, a form. The file itself stands in our store at Cloudflare, never in the database.
CREATE TABLE public.course_files (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lesson_key     text CONSTRAINT course_files_lesson_key CHECK (lesson_key IS NULL OR lesson_key ~ '^l[1-9][0-9]?$'),
  title          text NOT NULL CONSTRAINT course_files_title CHECK (char_length(title) BETWEEN 3 AND 120 AND title = btrim(title) AND title !~ '[<>]'),
  about          text NOT NULL CONSTRAINT course_files_about CHECK (char_length(about) BETWEEN 10 AND 400 AND about = btrim(about) AND about !~ '[<>]'),
  file_key       text NOT NULL CONSTRAINT course_files_one_file UNIQUE CONSTRAINT course_files_key CHECK (file_key ~ '^course/[a-z0-9][a-z0-9-]*\.(xlsx|csv|pdf|docx)$' AND char_length(file_key) <= 200),
  public_address text NOT NULL CONSTRAINT course_files_address CHECK (public_address ~ '^https://' AND char_length(public_address) <= 400),
  bytes          integer NOT NULL CONSTRAINT course_files_bytes CHECK (bytes BETWEEN 1 AND 4400000),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX course_files_of_course ON public.course_files (course_id, created_at);
ALTER TABLE public.course_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.course_files FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.course_files TO service_role;

-- 3. The functions.
CREATE OR REPLACE FUNCTION public.course_chapter_of(p_course uuid, p_key text) RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT c.ord::integer
    FROM public.course_designs d
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'lessons') = 'array' THEN d.design -> 'courseDesign' -> 'lessons' ELSE '[]'::jsonb END) AS l(l)
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'chapters') = 'array' THEN d.design -> 'courseDesign' -> 'chapters' ELSE '[]'::jsonb END) WITH ORDINALITY AS c(c, ord)
   WHERE d.course_id = p_course AND d.state = 'approved' AND l.l ->> 'id' = p_key AND c.c ->> 'id' = l.l ->> 'chapter'
   LIMIT 1
$fn$;

CREATE OR REPLACE FUNCTION public.course_item_chapter(p_course uuid, p_item text) RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT coalesce(max(public.course_chapter_of(p_course, l.l ->> 'id')), 100000)
    FROM public.course_designs d
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'assessment') = 'array' THEN d.design -> 'courseDesign' -> 'assessment' ELSE '[]'::jsonb END) AS a(a)
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'lessons') = 'array' THEN d.design -> 'courseDesign' -> 'lessons' ELSE '[]'::jsonb END) AS l(l)
   WHERE d.course_id = p_course AND d.state = 'approved' AND a.a ->> 'id' = p_item AND jsonb_typeof(a.a -> 'outcomes') = 'array' AND jsonb_typeof(l.l -> 'outcomes') = 'array'
     AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.l -> 'outcomes') AS o(id) WHERE (a.a -> 'outcomes') ? o.id)
$fn$;

CREATE OR REPLACE FUNCTION public.course_quality_state(p_course uuid) RETURNS TABLE (kind text, key text, place integer, state text, stamp text, check_id uuid)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  WITH d AS (
    SELECT dd.course_id, dd.version, dd.design -> 'courseDesign' AS design, c.release_chapters AS part FROM public.course_designs dd JOIN public.courses c ON c.id = dd.course_id
     WHERE dd.course_id = p_course AND dd.state = 'approved' AND c.kind = 'planned'
  ), lessons AS (
    SELECT x.l ->> 'id' AS key, x.ord::integer AS place, public.course_lesson_stamp(p_course, x.l ->> 'id') AS stamp,
           EXISTS (SELECT 1 FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.content_source_uses u ON u.article_id = la.article_id
                    WHERE cl.course_id = p_course AND cl.lesson_key = x.l ->> 'id') AS cites
      FROM d, jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'lessons') = 'array' THEN d.design -> 'lessons' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(l, ord)
     WHERE d.part IS NULL OR public.course_chapter_of(p_course, x.l ->> 'id') <= d.part
  ), review AS (
    SELECT public.course_review_stamp(p_course) AS stamp FROM d
  )
  SELECT * FROM (
    SELECT 'claims'::text AS kind, l.key, l.place, CASE WHEN l.stamp IS NULL THEN 'missing' WHEN NOT l.cites THEN 'uncited' WHEN k.id IS NULL THEN 'unchecked' WHEN k.stamp <> l.stamp THEN 'old' ELSE 'fresh' END AS state, l.stamp, k.id AS check_id
      FROM lessons l LEFT JOIN public.course_checks k ON k.course_id = p_course AND k.kind = 'claims' AND k.subject_key = l.key
    UNION ALL
    SELECT 'item', x.a ->> 'id', x.ord::integer, CASE WHEN EXISTS (SELECT 1 FROM public.question_sets s WHERE s.course_id = p_course AND s.design_version = d.version AND s.item_key = x.a ->> 'id') THEN 'made' ELSE 'missing' END, NULL, NULL
      FROM d, jsonb_array_elements(CASE WHEN jsonb_typeof(d.design -> 'assessment') = 'array' THEN d.design -> 'assessment' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(a, ord)
     WHERE d.part IS NULL OR public.course_item_chapter(p_course, x.a ->> 'id') <= d.part
    UNION ALL
    SELECT 'academic', 'course', 1, CASE WHEN r.stamp IS NULL THEN 'missing' WHEN k.id IS NULL THEN 'unchecked' WHEN k.stamp <> r.stamp THEN 'old' ELSE 'fresh' END, r.stamp, k.id
      FROM review r LEFT JOIN public.course_checks k ON k.course_id = p_course AND k.kind = 'academic' AND k.subject_key = 'course'
  ) z
  ORDER BY CASE z.kind WHEN 'claims' THEN 1 WHEN 'item' THEN 2 ELSE 3 END, z.place
$fn$;

CREATE OR REPLACE FUNCTION public.course_review_stamp(p_course uuid) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'lessons') = 'array'
              AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(d.design -> 'courseDesign' -> 'lessons') AS x(l)
                              WHERE (c.release_chapters IS NULL OR public.course_chapter_of(c.id, x.l ->> 'id') <= c.release_chapters) AND NOT EXISTS (SELECT 1 FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id WHERE cl.course_id = c.id AND cl.lesson_key = x.l ->> 'id'))
         THEN md5((jsonb_build_array(c.title, (SELECT p.brief FROM public.course_plans p WHERE p.course_id = c.id), d.version, d.design -> 'courseDesign',
           (SELECT jsonb_agg(jsonb_build_array(cl.lesson_key, a.title, a.content_blocks) ORDER BY cl.lesson_key, la.article_order)
              FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.articles a ON a.id = la.article_id WHERE cl.course_id = c.id AND (c.release_chapters IS NULL OR public.course_chapter_of(c.id, cl.lesson_key) <= c.release_chapters)),
           (SELECT coalesce(jsonb_agg(jsonb_build_array(s.item_key, s.title,
                     (SELECT coalesce(jsonb_agg(jsonb_build_array(k.case_id, k.title, k.exhibit_html) ORDER BY k.case_id), '[]'::jsonb) FROM public.question_cases k WHERE k.set_id = s.id),
                     (SELECT coalesce(jsonb_agg(jsonb_build_array(q.question_order, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_index, q.explanation, q.writing_model_answer, q.writing_explanation, q.lesson_key, q.outcome_key) ORDER BY q.question_order, q.id), '[]'::jsonb) FROM public.questions q WHERE q.set_id = s.id)
                   ) ORDER BY s.item_key), '[]'::jsonb)
              FROM public.question_sets s WHERE s.course_id = c.id AND s.design_version = d.version AND (c.release_chapters IS NULL OR public.course_item_chapter(c.id, s.item_key) <= c.release_chapters)))
           || CASE WHEN c.release_chapters IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(c.release_chapters) END)::text) END
    FROM public.courses c JOIN public.course_designs d ON d.course_id = c.id AND d.state = 'approved'
   WHERE c.id = p_course AND c.kind = 'planned'
$fn$;

CREATE OR REPLACE FUNCTION public.course_state_stamp(p_course uuid) RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  SELECT md5((jsonb_agg(jsonb_build_array(q.kind, q.key, q.state, q.stamp, k.id, extract(epoch FROM k.checked_at)) ORDER BY q.kind, q.place, q.key)
              || (SELECT coalesce(jsonb_agg(jsonb_build_array(cl.lesson_key, a.excerpt, a.ai_summary) ORDER BY cl.lesson_key, la.article_order), '[]'::jsonb)
                    FROM public.course_lessons cl JOIN public.course_lesson_articles la ON la.lesson_id = cl.id JOIN public.articles a ON a.id = la.article_id JOIN public.courses c ON c.id = cl.course_id
                   WHERE cl.course_id = p_course AND (c.release_chapters IS NULL OR public.course_chapter_of(p_course, cl.lesson_key) <= c.release_chapters)))::text)
    FROM public.course_quality_state(p_course) q LEFT JOIN public.course_checks k ON k.id = q.check_id
$fn$;

CREATE OR REPLACE FUNCTION public.course_sign(p_course uuid, p_version integer, p_state text, p_signer text) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  waiting   integer;
  now_state text;
  facts     jsonb;
  signed    uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) FILTER (WHERE q.state NOT IN ('fresh', 'uncited', 'made')) INTO waiting FROM public.course_quality_state(p_course) q;
  now_state := public.course_state_stamp(p_course);
  IF waiting <> 0 OR now_state IS NULL THEN RAISE EXCEPTION 'a check of this course is missing or of an earlier text' USING ERRCODE = 'CS003'; END IF;
  IF p_state IS DISTINCT FROM now_state THEN RAISE EXCEPTION 'the course changed since it was shown' USING ERRCODE = 'CS003'; END IF;
  IF char_length(btrim(coalesce(p_signer, ''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'the sign-off needs a name' USING ERRCODE = 'CS003'; END IF;
  SELECT jsonb_build_object(
      'notSupported', coalesce(sum((k.result -> 'counts' ->> 'not-supported')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'noSource', coalesce(sum((k.result -> 'counts' ->> 'no-source')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'calculationWrong', coalesce(sum((k.result -> 'counts' ->> 'calculation-wrong')::integer) FILTER (WHERE k.kind = 'claims'), 0),
      'missed', coalesce(sum(CASE WHEN jsonb_typeof(k.result -> 'missed') = 'array' THEN jsonb_array_length(k.result -> 'missed') ELSE 0 END) FILTER (WHERE k.kind = 'claims'), 0),
      'aside', coalesce(sum(CASE WHEN jsonb_typeof(k.result -> 'aside') = 'array' THEN jsonb_array_length(k.result -> 'aside') ELSE 0 END) FILTER (WHERE k.kind = 'claims'), 0),
      'lowestScore', max((k.result ->> 'lowest')::integer) FILTER (WHERE k.kind = 'academic'),
      'chapters', (SELECT c.release_chapters FROM public.courses c WHERE c.id = p_course),
      'uncited', (SELECT count(*) FROM public.course_quality_state(p_course) q WHERE q.state = 'uncited'))
    INTO facts FROM public.course_checks k WHERE k.id IN (SELECT q.check_id FROM public.course_quality_state(p_course) q WHERE q.state = 'fresh');
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE course_id = p_course AND withdrawn_at IS NULL AND id IS DISTINCT FROM (SELECT c.published_signoff FROM public.courses c WHERE c.id = p_course);
  INSERT INTO public.course_signoffs (course_id, design_version, signer, state_stamp, summary, findings) VALUES (p_course, p_version, btrim(p_signer), now_state, facts, public.course_findings(p_course)) RETURNING id INTO signed;
  RETURN signed;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_publish(p_course uuid, p_version integer, p_state text) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  now_state text;
  signed    uuid;
  lessons   integer;
  shown     integer;
  part      integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM set_config('ab.course_publish', 'on', true);
  -- PG2: a course of which some chapters are published goes on with the next ones; one that is published whole does not.
  SELECT c.release_chapters INTO part FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned'
     AND (c.published_signoff IS NULL OR (c.live_chapters IS NOT NULL AND c.release_chapters IS DISTINCT FROM c.live_chapters)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course that waits to be published' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  now_state := public.course_state_stamp(p_course);
  IF now_state IS NULL OR p_state IS DISTINCT FROM now_state THEN RAISE EXCEPTION 'the course changed since it was shown' USING ERRCODE = 'CS003'; END IF;
  SELECT s.id INTO signed FROM public.course_signoffs s WHERE s.course_id = p_course AND s.withdrawn_at IS NULL AND s.design_version = p_version AND s.state_stamp = now_state AND s.findings IS NOT NULL;
  IF signed IS NULL THEN RAISE EXCEPTION 'no sign-off is in force for the course as it stands' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) INTO lessons FROM public.course_lessons l WHERE l.course_id = p_course AND (part IS NULL OR public.course_chapter_of(p_course, l.lesson_key) <= part);
  UPDATE public.articles a SET status = 'lesson', published_at = coalesce(a.published_at, now())
    FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
   WHERE l.course_id = p_course AND a.id = la.article_id AND a.status = 'lesson-draft' AND (part IS NULL OR public.course_chapter_of(p_course, l.lesson_key) <= part);
  SELECT count(*) INTO shown FROM public.course_lessons l JOIN public.course_lesson_articles la ON la.lesson_id = l.id JOIN public.articles a ON a.id = la.article_id WHERE l.course_id = p_course AND a.status = 'lesson';
  IF lessons = 0 OR shown <> lessons THEN RAISE EXCEPTION 'a lesson of this course has no text to publish' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET status = 'published', published_signoff = signed, live_chapters = part, updated_at = now() WHERE id = p_course;
  -- The sign-off of the chapters that were published before is replaced by this one, which speaks of all of them.
  UPDATE public.course_signoffs SET withdrawn_at = now() WHERE course_id = p_course AND withdrawn_at IS NULL AND id <> signed;
  UPDATE public.course_signoffs SET went_live_at = now() WHERE id = signed;
  PERFORM set_config('ab.course_publish', '', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_unpublish(p_course uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM set_config('ab.course_publish', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' AND c.published_signoff IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a published planned course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.articles a SET status = 'lesson-draft'
    FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
   WHERE l.course_id = p_course AND a.id = la.article_id AND a.status = 'lesson';
  UPDATE public.courses SET status = 'draft', published_signoff = NULL, live_chapters = NULL, updated_at = now() WHERE id = p_course;
  PERFORM set_config('ab.course_publish', '', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_release_set(p_course uuid, p_chapters integer) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  live  integer;
  whole uuid;
  n     integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  SELECT c.live_chapters, c.published_signoff INTO live, whole FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF whole IS NOT NULL AND live IS NULL THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
  SELECT CASE WHEN jsonb_typeof(d.design -> 'courseDesign' -> 'chapters') = 'array' THEN jsonb_array_length(d.design -> 'courseDesign' -> 'chapters') END INTO n FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved';
  IF n IS NULL THEN RAISE EXCEPTION 'the course has no approved design' USING ERRCODE = 'CS003'; END IF;
  -- All chapters are the whole course, which is said by no number.
  IF p_chapters IS NOT NULL AND (p_chapters < 1 OR p_chapters >= n) THEN RAISE EXCEPTION 'not a number of chapters of this course' USING ERRCODE = 'CS003'; END IF;
  IF p_chapters <= live THEN RAISE EXCEPTION 'visitors read these chapters already' USING ERRCODE = 'CS003'; END IF;
  PERFORM set_config('ab.course_publish', 'on', true);
  UPDATE public.courses SET release_chapters = p_chapters, updated_at = now() WHERE id = p_course;
  PERFORM set_config('ab.course_publish', '', true);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_system_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  inside boolean := coalesce(current_setting('ab.course_system', true), '') = 'on';
  planned boolean;
BEGIN
  -- PG2: of a course that is published by chapters, the published ones stand still; the lessons behind them are written on by the course system.
  -- A published course stands still, for the course system's own functions too; only course_publish and course_unpublish set this mark.
  IF coalesce(current_setting('ab.course_publish', true), '') <> 'on' THEN
    IF TG_TABLE_NAME = 'courses' THEN
      IF TG_OP <> 'INSERT' THEN IF OLD.published_signoff IS NOT NULL AND NOT (inside AND TG_OP = 'UPDATE' AND OLD.live_chapters IS NOT NULL AND (to_jsonb(NEW) - 'updated_at') = (to_jsonb(OLD) - 'updated_at')) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF; END IF;
      IF TG_OP <> 'DELETE' THEN IF NEW.published_signoff IS NOT NULL THEN IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'a planned course is published by the course system only' USING ERRCODE = 'CS004'; ELSIF NEW.published_signoff IS DISTINCT FROM OLD.published_signoff THEN RAISE EXCEPTION 'a planned course is published by the course system only' USING ERRCODE = 'CS004'; END IF; END IF; END IF;
    ELSIF TG_TABLE_NAME = 'articles' THEN
      IF TG_OP <> 'INSERT' THEN IF OLD.status = 'lesson' THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF; END IF;
      IF TG_OP <> 'DELETE' THEN IF NEW.status = 'lesson' THEN RAISE EXCEPTION 'a lesson is published with its course only' USING ERRCODE = 'CS004'; END IF; END IF;
    ELSIF TG_TABLE_NAME = 'course_lesson_articles' THEN
      IF EXISTS (SELECT 1 FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id
                  WHERE c.published_signoff IS NOT NULL AND (NOT inside OR c.live_chapters IS NULL OR coalesce(public.course_chapter_of(c.id, l.lesson_key), 0) <= c.live_chapters) AND l.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.lesson_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.lesson_id END)) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.courses c WHERE c.published_signoff IS NOT NULL AND c.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END)) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
    END IF;
  END IF;
  -- The course system's own functions set the mark for their transaction and
  -- pass every stop but one: a lesson item is never linked into a course that
  -- is not planned, by anyone.
  IF TG_TABLE_NAME = 'courses' THEN
    IF NOT inside THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is made by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.kind = 'planned' OR NEW.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSE
        IF OLD.kind = 'planned' THEN RAISE EXCEPTION 'a planned course is deleted by the course system only' USING ERRCODE = 'CS001'; END IF;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'articles' THEN
    IF NOT inside THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.status IN ('lesson-draft', 'lesson') THEN RAISE EXCEPTION 'a lesson item is made by the course system only' USING ERRCODE = 'CS001'; END IF;
      ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status IN ('lesson-draft', 'lesson') OR NEW.status IN ('lesson-draft', 'lesson') THEN
          RAISE EXCEPTION 'a lesson item is changed by the course system only' USING ERRCODE = 'CS001';
        END IF;
      ELSE
        IF OLD.status IN ('lesson-draft', 'lesson') THEN RAISE EXCEPTION 'a lesson item is deleted by the course system only' USING ERRCODE = 'CS001'; END IF;
        IF EXISTS (SELECT 1 FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id
                   JOIN public.courses c ON c.id = l.course_id WHERE la.article_id = OLD.id AND c.kind = 'planned') THEN
          RAISE EXCEPTION 'an article used by a planned course is deleted by the course system only' USING ERRCODE = 'CS001';
        END IF;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'course_lesson_articles' THEN
    IF TG_OP = 'DELETE' THEN
      SELECT c.kind = 'planned' INTO planned FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE l.id = OLD.lesson_id;
      IF coalesce(planned, false) AND NOT inside THEN RAISE EXCEPTION 'a link of a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
    ELSE
      SELECT c.kind = 'planned' INTO planned FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE l.id = NEW.lesson_id;
      IF coalesce(planned, false) AND NOT inside THEN RAISE EXCEPTION 'a link of a planned course is changed by the course system only' USING ERRCODE = 'CS001'; END IF;
      IF NOT coalesce(planned, false) AND EXISTS (SELECT 1 FROM public.articles a WHERE a.id = NEW.article_id AND a.status IN ('lesson-draft', 'lesson')) THEN
        RAISE EXCEPTION 'a lesson item is linked into a planned course only' USING ERRCODE = 'CS001';
      END IF;
    END IF;
  ELSE
    -- course_chapters and course_lessons: both hold course_id.
    IF NOT inside THEN
      IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = OLD.course_id AND c.kind = 'planned') THEN
        RAISE EXCEPTION 'a row of a planned course is changed by the course system only' USING ERRCODE = 'CS001';
      END IF;
      IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = NEW.course_id AND c.kind = 'planned') THEN
        RAISE EXCEPTION 'a row of a planned course is changed by the course system only' USING ERRCODE = 'CS001';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_set_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_courses uuid[];
  v_items   text[];
BEGIN
  -- The course the row belongs to and, when the row is moved, the one it goes to.
  IF TG_TABLE_NAME = 'question_sets' THEN
    v_courses := ARRAY[CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END];
    v_items := ARRAY[CASE WHEN TG_OP <> 'INSERT' THEN OLD.item_key END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.item_key END];
  ELSE
    SELECT array_agg(s.course_id), array_agg(s.item_key) INTO v_courses, v_items FROM public.question_sets s WHERE s.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.set_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.set_id END);
  END IF;
  IF array_length(array_remove(v_courses, NULL), 1) > 0 THEN
    -- The course is held while it is looked at: a publishing in the same moment is waited for, and then seen.
    PERFORM 1 FROM public.courses c WHERE c.id = ANY (v_courses) ORDER BY c.id FOR SHARE;
    IF EXISTS (SELECT 1 FROM public.courses c WHERE c.id = ANY (v_courses) AND c.published_signoff IS NOT NULL
                 -- PG2: of a course published by chapters, the tests of the later ones are still made and taken away.
                 AND (c.live_chapters IS NULL OR EXISTS (SELECT 1 FROM unnest(v_items) AS i(key) WHERE i.key IS NOT NULL AND public.course_item_chapter(c.id, i.key) <= c.live_chapters))) THEN
      RAISE EXCEPTION 'an assessment of a published course stands still' USING ERRCODE = 'CS004';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_proof_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  inside boolean := coalesce(current_setting('ab.course_system', true), '') = 'on';
  c      record;
BEGIN
  -- Only course_publish and course_unpublish set this mark.
  IF coalesce(current_setting('ab.course_publish', true), '') <> 'on' THEN
    FOR c IN SELECT x.id, x.published_signoff, x.live_chapters, x.release_chapters FROM public.courses x
              WHERE x.published_signoff IS NOT NULL AND x.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.course_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.course_id END) LOOP
      -- PG2: published by chapters, with the next ones chosen: what proves THEM is made; what proves the published ones stays.
      IF NOT inside OR c.live_chapters IS NULL OR c.release_chapters IS NOT DISTINCT FROM c.live_chapters THEN
        RAISE EXCEPTION 'a published course keeps the checks and the sign-off it went live with: take it back first' USING ERRCODE = 'CS004';
      END IF;
      IF TG_TABLE_NAME = 'course_signoffs' THEN
        IF TG_OP <> 'INSERT' THEN IF OLD.id = c.published_signoff THEN RAISE EXCEPTION 'a published course keeps the checks and the sign-off it went live with: take it back first' USING ERRCODE = 'CS004'; END IF; END IF;
      ELSE
        IF TG_OP <> 'INSERT' THEN IF OLD.kind = 'claims' AND coalesce(public.course_chapter_of(c.id, OLD.subject_key), 0) <= c.live_chapters THEN RAISE EXCEPTION 'a published lesson keeps the check it went live with: take the course back first' USING ERRCODE = 'CS004'; END IF; END IF;
        IF TG_OP <> 'DELETE' THEN IF NEW.kind = 'claims' AND coalesce(public.course_chapter_of(c.id, NEW.subject_key), 0) <= c.live_chapters THEN RAISE EXCEPTION 'a published lesson keeps the check it went live with: take the course back first' USING ERRCODE = 'CS004'; END IF; END IF;
      END IF;
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_lesson_correct(p_course uuid, p_key text, p_was jsonb, p_was_summary text, p_item jsonb) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  live uuid;
  part integer;
  item uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  SELECT c.published_signoff, c.live_chapters INTO live, part FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF live IS NOT NULL AND (part IS NULL OR coalesce(public.course_chapter_of(p_course, p_key), 0) <= part) THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'; END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' OR coalesce(p_item ->> 'content', '') = '' OR coalesce(btrim(p_item ->> 'excerpt'), '') = '' OR coalesce(btrim(p_item ->> 'ai_summary'), '') = ''
     OR jsonb_typeof(p_item -> 'content_blocks' -> 'sections') IS DISTINCT FROM 'array' OR jsonb_array_length(p_item -> 'content_blocks' -> 'sections') = 0
     OR coalesce(p_item ->> 'read_time', '') !~ '^[1-9][0-9]{0,2}$' OR coalesce(p_item ->> 'quality_score', '') !~ '^(100|[1-9]?[0-9])$' THEN
    RAISE EXCEPTION 'not a corrected lesson' USING ERRCODE = 'CS003';
  END IF;
  SELECT a.id INTO item
    FROM public.course_lessons l JOIN public.course_lesson_articles la ON la.lesson_id = l.id JOIN public.articles a ON a.id = la.article_id
   WHERE l.course_id = p_course AND l.lesson_key = p_key AND la.article_order = 1 AND a.status = 'lesson-draft'
     FOR UPDATE OF a;
  IF item IS NULL THEN RAISE EXCEPTION 'that lesson is not written, or not a draft' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.articles a SET content = p_item ->> 'content', content_blocks = p_item -> 'content_blocks', excerpt = p_item ->> 'excerpt', ai_summary = p_item ->> 'ai_summary',
         read_time = (p_item ->> 'read_time')::integer, quality_score = (p_item ->> 'quality_score')::smallint, updated_at = now()
   WHERE a.id = item AND a.content_blocks = p_was AND a.ai_summary IS NOT DISTINCT FROM p_was_summary;
  IF NOT FOUND THEN RAISE EXCEPTION 'the lesson changed after it was read' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN public.course_lesson_stamp(p_course, p_key);
END;
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_chapter_of(uuid, text)', 'public.course_item_chapter(uuid, text)', 'public.course_quality_state(uuid)', 'public.course_review_stamp(uuid)', 'public.course_state_stamp(uuid)', 'public.course_sign(uuid, integer, text, text)', 'public.course_publish(uuid, integer, text)', 'public.course_unpublish(uuid)', 'public.course_release_set(uuid, integer)', 'public.course_system_stop()', 'public.course_set_stop()', 'public.course_proof_stop()', 'public.course_lesson_correct(uuid, text, jsonb, text, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

DO $$
DECLARE
  f text;
  n integer;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_chapter_of(uuid, text)', 'public.course_item_chapter(uuid, text)', 'public.course_quality_state(uuid)', 'public.course_review_stamp(uuid)', 'public.course_state_stamp(uuid)', 'public.course_sign(uuid, integer, text, text)', 'public.course_publish(uuid, integer, text)', 'public.course_unpublish(uuid)', 'public.course_release_set(uuid, integer)', 'public.course_system_stop()', 'public.course_set_stop()', 'public.course_proof_stop()', 'public.course_lesson_correct(uuid, text, jsonb, text, jsonb)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c80_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c80_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_chapter_of(uuid, text)'::regprocedure)) IS DISTINCT FROM '537bf4c4e1d943f16afeb13dc2706656' THEN RAISE EXCEPTION 'c80_check_failed: the function course_chapter_of is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_item_chapter(uuid, text)'::regprocedure)) IS DISTINCT FROM 'f3797e6af24017e13ef0513d1cb6d963' THEN RAISE EXCEPTION 'c80_check_failed: the function course_item_chapter is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_quality_state(uuid)'::regprocedure)) IS DISTINCT FROM 'f9e86c5a29cb4a4a1817921f223d853a' THEN RAISE EXCEPTION 'c80_check_failed: the function course_quality_state is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_review_stamp(uuid)'::regprocedure)) IS DISTINCT FROM 'c4034299fe18e0c22a81681e122f58b4' THEN RAISE EXCEPTION 'c80_check_failed: the function course_review_stamp is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_state_stamp(uuid)'::regprocedure)) IS DISTINCT FROM '22a580ed2bd0e20e10a19fd18400b4b9' THEN RAISE EXCEPTION 'c80_check_failed: the function course_state_stamp is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_sign(uuid, integer, text, text)'::regprocedure)) IS DISTINCT FROM '476f31298acfa7f486f1404c0599d0c8' THEN RAISE EXCEPTION 'c80_check_failed: the function course_sign is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_publish(uuid, integer, text)'::regprocedure)) IS DISTINCT FROM '3d5f72e217b895f980bef6a0be01b2b6' THEN RAISE EXCEPTION 'c80_check_failed: the function course_publish is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_unpublish(uuid)'::regprocedure)) IS DISTINCT FROM '4d9a9b386bd4f85d7daf3f71e9359fd1' THEN RAISE EXCEPTION 'c80_check_failed: the function course_unpublish is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_release_set(uuid, integer)'::regprocedure)) IS DISTINCT FROM '070c2a3599106870bc328994c29896fc' THEN RAISE EXCEPTION 'c80_check_failed: the function course_release_set is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_system_stop()'::regprocedure)) IS DISTINCT FROM '442c41dd3fac62e3470229fc4345c5a2' THEN RAISE EXCEPTION 'c80_check_failed: the function course_system_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_set_stop()'::regprocedure)) IS DISTINCT FROM '35fb158afa1de1c10898db4b5f4417f5' THEN RAISE EXCEPTION 'c80_check_failed: the function course_set_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_proof_stop()'::regprocedure)) IS DISTINCT FROM '17510cc0e578569c0d0c45ea0b79af58' THEN RAISE EXCEPTION 'c80_check_failed: the function course_proof_stop is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_correct(uuid, text, jsonb, text, jsonb)'::regprocedure)) IS DISTINCT FROM '06b3b1c9b8d48f86afd1d08f60bbbaf6' THEN RAISE EXCEPTION 'c80_check_failed: the function course_lesson_correct is not as designed'; END IF;
  SELECT count(*) INTO n FROM public.courses WHERE release_chapters IS NOT NULL OR live_chapters IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c80_check_failed: % courses have a number already', n; END IF;
  SELECT count(*) INTO n FROM pg_index WHERE indexrelid = 'public.course_signoffs_one_in_force'::regclass AND indisunique AND indisvalid AND pg_get_expr(indpred, indrelid) LIKE '%went_live_at IS NULL%';
  IF n <> 1 THEN RAISE EXCEPTION 'c80_check_failed: the index of the sign-offs is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.course_files'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.course_files'::regclass) THEN RAISE EXCEPTION 'c80_check_failed: the rights on course_files are not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgenabled = 'O' AND g.tgname IN ('course_proof_stop', 'course_set_stop', 'course_system_stop');
  IF n <> 10 THEN RAISE EXCEPTION 'c80_check_failed: % of the ten triggers stand', n; END IF;
  -- Nothing that stands was touched, and every course has the fingerprints it had.
  IF (SELECT (b.courses, b.signoffs, b.checks, b.articles, b.sets, b.questions) IS DISTINCT FROM ((SELECT count(*) FROM public.courses), (SELECT count(*) FROM public.course_signoffs), (SELECT count(*) FROM public.course_checks), (SELECT count(*) FROM public.articles), (SELECT count(*) FROM public.question_sets), (SELECT count(*) FROM public.questions)) FROM c80_before b) THEN RAISE EXCEPTION 'c80_check_failed: a row count changed'; END IF;
  IF (SELECT b.stamps FROM c80_before b) IS DISTINCT FROM (SELECT coalesce(jsonb_agg(jsonb_build_array(c.id, public.course_review_stamp(c.id), public.course_state_stamp(c.id)) ORDER BY c.id), '[]'::jsonb) FROM public.courses c WHERE c.kind = 'planned') THEN RAISE EXCEPTION 'c80_check_failed: a fingerprint changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
