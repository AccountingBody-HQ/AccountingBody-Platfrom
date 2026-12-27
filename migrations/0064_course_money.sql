-- ============================================================================
-- 0064_course_money.sql
-- Date: 26 Dec 2026 (the course system: what a making cost is a SUM kept by
-- the database, one lesson of a course is written at a time, and a lesson's
-- address cannot collide; adviser study prework/s87/ecosystem/m64/STUDY-M64.md
-- in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: (1) two presses in the same moment could start two makings of a lesson
-- (or of a design) for one course; (2) a saved lesson's record had its cost SET, so a cost
-- added to it before was overwritten (the code now adds each request's cost
-- when it is paid and no longer writes a total); (3) two
-- courses saving their first lesson in the same moment could pick the same
-- lesson address.
--
-- What changes:
--   1. One partial unique index on production_jobs: one RUNNING record of a
--      lesson's making, and one of a design's, for each course.
--   2. One new function: course_lesson_store (course_lesson_save of
--      migration 0063 with the cost ADDED and one lock while addresses are
--      picked).
--   3. One function of migration 0063 is replaced: course_design_keep ADDS
--      the cost. course_lesson_save and job_cost_add are not changed.
-- No row of any table changes: no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the index
-- and the new function are dropped and course_design_keep of
-- migrations/0063 is put back.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('public.production_jobs') IS NULL OR to_regclass('public.course_lessons_one_key') IS NULL THEN RAISE EXCEPTION 'c64_stop: migration 0063 is not applied (0063 first)'; END IF;
  IF to_regclass('public.production_jobs_one_course_making') IS NOT NULL THEN RAISE EXCEPTION 'c64_stop: the index production_jobs_one_course_making already exists (already applied)'; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'course_lesson_store';
  IF n <> 0 THEN RAISE EXCEPTION 'c64_stop: the new function already exists (% found)', n; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)'))) IS DISTINCT FROM '053dd591714fc5fa242b2c801f9e82dc' THEN
    RAISE EXCEPTION 'c64_stop: the function course_design_keep is not the one migration 0063 made (0063 first, or already applied)';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_lesson_save(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'))) IS DISTINCT FROM '124304197467e542726de23da3608edd' THEN
    RAISE EXCEPTION 'c64_stop: the function course_lesson_save is not the one migration 0063 made';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.job_cost_add(uuid, bigint)'))) IS DISTINCT FROM '2d7437e65246983c7e5acd0be57262b7' THEN
    RAISE EXCEPTION 'c64_stop: the function job_cost_add is not the one migration 0063 made';
  END IF;
  SELECT (SELECT count(*) FROM (SELECT subject_id, kind FROM public.production_jobs WHERE kind IN ('course-lesson', 'course-design') AND subject_kind = 'course' AND state = 'running' GROUP BY subject_id, kind HAVING count(*) > 1) x) INTO n;
  IF n <> 0 THEN RAISE EXCEPTION 'c64_stop: % courses hold two running records of one kind of making: the index cannot be made', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename = 'production_jobs';
  IF n <> 0 THEN RAISE EXCEPTION 'c64_stop: % policies on production_jobs, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'production_jobs' AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c64_stop: a browser role holds % rights on production_jobs', n; END IF;
  CREATE TEMP TABLE c64_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(cost_micros), 0) FROM public.production_jobs) AS cost,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash,
           (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT count(*) FROM public.articles) AS articles;
END $$;

-- 1. One lesson of a course is being written at a time, and one design is being made at a time: a second running record of the same kind for the same course is refused by the database.
CREATE UNIQUE INDEX production_jobs_one_course_making ON public.production_jobs (subject_id, kind) WHERE kind IN ('course-lesson', 'course-design') AND subject_kind = 'course' AND state = 'running';

-- 2. A lesson is saved as by course_lesson_save of migration 0063, with two differences: what the call paid is ADDED to the
--    record's cost, and one first lesson at a time picks the lessons' addresses (they are unique over all courses).
--    course_lesson_save stays for the code that is live until this release is merged; a later migration drops it.
CREATE FUNCTION public.course_lesson_store(p_course uuid, p_version integer, p_key text, p_item jsonb, p_cited jsonb, p_job uuid, p_claim text, p_steps jsonb, p_paid bigint) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  course   public.courses%ROWTYPE;
  design   jsonb;
  lessons  jsonb;
  n        integer;      -- the place of p_key in the design, from 1
  total    integer;
  written  integer;      -- how many lessons of the course are written (they are the first ones, in order)
  les      record;
  ch       record;
  chapter  uuid;
  place    integer;
  v_base   text;
  v_slug   text;
  row_id   uuid;
  item     uuid;
  cite     jsonb;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  IF p_job IS NOT NULL AND (p_paid IS NULL OR p_paid < 0 OR p_paid > 1000000000) THEN RAISE EXCEPTION 'not a cost' USING ERRCODE = 'CS003'; END IF;
  SELECT * INTO course FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT d.design -> 'courseDesign' INTO design FROM public.course_designs d WHERE d.course_id = p_course AND d.state = 'approved' AND d.version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the approved design of this course' USING ERRCODE = 'CS003'; END IF;
  lessons := design -> 'lessons';
  IF jsonb_typeof(lessons) IS DISTINCT FROM 'array' OR jsonb_typeof(design -> 'chapters') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the approved design cannot be read' USING ERRCODE = 'CS003';
  END IF;
  total := jsonb_array_length(lessons);
  SELECT x.ord INTO n FROM jsonb_array_elements(lessons) WITH ORDINALITY AS x(l, ord) WHERE x.l ->> 'id' = p_key;
  IF n IS NULL OR p_key IS DISTINCT FROM 'l' || n THEN RAISE EXCEPTION 'not a lesson of the approved design' USING ERRCODE = 'CS003'; END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' OR coalesce(btrim(p_item ->> 'title'), '') = '' OR coalesce(p_item ->> 'content', '') = ''
     OR jsonb_typeof(p_item -> 'content_blocks') IS DISTINCT FROM 'object' OR jsonb_typeof(coalesce(p_cited, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'not a lesson item' USING ERRCODE = 'CS003';
  END IF;

  -- The first lesson makes the course's chapters and lesson rows, exactly as the approved design plans them.
  IF NOT EXISTS (SELECT 1 FROM public.course_chapters c WHERE c.course_id = p_course) THEN
    IF EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.course_id = p_course) THEN RAISE EXCEPTION 'the course holds lessons without chapters' USING ERRCODE = 'CS003'; END IF;
    -- A lesson's address is unique over ALL courses: one first lesson at a time picks addresses (the lock ends with the transaction).
    PERFORM pg_advisory_xact_lock(hashtext('public.course_lessons.slug'));
    FOR ch IN SELECT x.c ->> 'id' AS id, x.c ->> 'title' AS title, x.ord FROM jsonb_array_elements(design -> 'chapters') WITH ORDINALITY AS x(c, ord) ORDER BY x.ord LOOP
      INSERT INTO public.course_chapters (course_id, chapter_title, chapter_order) VALUES (p_course, ch.title, ch.ord) RETURNING id INTO chapter;
      place := 0;
      FOR les IN SELECT x.l ->> 'id' AS key, x.l ->> 'title' AS title FROM jsonb_array_elements(lessons) WITH ORDINALITY AS x(l, ord) WHERE x.l ->> 'chapter' = ch.id ORDER BY x.ord LOOP
        place := place + 1;
        -- The lesson's own address: from its title; the course's address is put before it when that one is taken.
        v_base := left(btrim(regexp_replace(lower(les.title), '[^a-z0-9]+', '-', 'g'), '-'), 80);
        v_slug := v_base;
        IF v_slug = '' OR EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.slug = v_slug) THEN v_slug := btrim(course.slug || '-' || v_base, '-'); END IF;
        IF EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.slug = v_slug) THEN v_slug := btrim(course.slug || '-' || les.key || '-' || v_base, '-'); END IF;
        INSERT INTO public.course_lessons (chapter_id, course_id, title, slug, lesson_order, lesson_key) VALUES (chapter, p_course, les.title, v_slug, place, les.key);
      END LOOP;
    END LOOP;
    IF (SELECT count(*) FROM public.course_lessons l WHERE l.course_id = p_course AND l.lesson_key IS NOT NULL) <> total THEN
      RAISE EXCEPTION 'the approved design names a chapter that is not there' USING ERRCODE = 'CS003';
    END IF;
  END IF;

  SELECT l.id INTO row_id FROM public.course_lessons l WHERE l.course_id = p_course AND l.lesson_key = p_key;
  IF row_id IS NULL THEN RAISE EXCEPTION 'the course has no row for that lesson' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) INTO written FROM public.course_lessons l WHERE l.course_id = p_course AND EXISTS (SELECT 1 FROM public.course_lesson_articles la WHERE la.lesson_id = l.id);
  -- In order: the next lesson, or the last written one again.
  IF n <> written + 1 AND NOT (n = written AND written > 0) THEN RAISE EXCEPTION 'lessons are written in order' USING ERRCODE = 'CS003'; END IF;

  IF n = written THEN
    SELECT la.article_id INTO item FROM public.course_lesson_articles la WHERE la.lesson_id = row_id;
    UPDATE public.articles a SET
        title = btrim(p_item ->> 'title'), content = p_item ->> 'content', excerpt = p_item ->> 'excerpt', content_blocks = p_item -> 'content_blocks',
        read_time = (p_item ->> 'read_time')::integer, ai_summary = p_item ->> 'ai_summary',
        ai_key_terms = CASE WHEN jsonb_typeof(p_item -> 'ai_key_terms') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(p_item -> 'ai_key_terms')) ELSE NULL END,
        blueprint = p_item ->> 'blueprint', prompt_id = p_item ->> 'prompt_id', prompt_version = p_item ->> 'prompt_version', model = p_item ->> 'model',
        quality_score = (p_item ->> 'quality_score')::smallint, valid_as_at = (p_item ->> 'valid_as_at')::date, difficulty = p_item ->> 'difficulty',
        updated_at = now()
      WHERE a.id = item AND a.status = 'lesson-draft';
    IF NOT FOUND THEN RAISE EXCEPTION 'the written lesson is not a draft' USING ERRCODE = 'CS003'; END IF;
    DELETE FROM public.content_source_uses u WHERE u.article_id = item;
  ELSE
    INSERT INTO public.articles (title, slug, content, excerpt, category, category_title, status, content_type, content_id, ai_searchable, published_at,
                                 show_on_sites, platform, canonical_owner, content_blocks, read_time, ai_summary, ai_key_terms,
                                 blueprint, prompt_id, prompt_version, model, quality_score, valid_as_at, difficulty)
      VALUES (btrim(p_item ->> 'title'), 'lesson-' || course.slug || '-' || p_key, p_item ->> 'content', p_item ->> 'excerpt', 'course-lesson', 'Course lesson',
              'lesson-draft', 'course-lesson', NULL, false, NULL,
              coalesce(course.show_on_sites, ARRAY['ab']), coalesce(course.platform, 'ab'), coalesce(course.canonical_owner, 'accountingbody'),
              p_item -> 'content_blocks', (p_item ->> 'read_time')::integer, p_item ->> 'ai_summary',
              CASE WHEN jsonb_typeof(p_item -> 'ai_key_terms') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(p_item -> 'ai_key_terms')) ELSE NULL END,
              p_item ->> 'blueprint', p_item ->> 'prompt_id', p_item ->> 'prompt_version', p_item ->> 'model',
              (p_item ->> 'quality_score')::smallint, (p_item ->> 'valid_as_at')::date, p_item ->> 'difficulty')
      RETURNING id INTO item;
    INSERT INTO public.course_lesson_articles (lesson_id, article_id, article_order) VALUES (row_id, item, 1);
  END IF;

  -- What the lesson cites: each source is one the course keeps; its mark ("s1") is kept with the use (D-B3-8).
  FOR cite IN SELECT x.c FROM jsonb_array_elements(coalesce(p_cited, '[]'::jsonb)) AS x(c) LOOP
    IF coalesce(cite ->> 'mark', '') !~ '^s[1-9][0-9]?$' OR NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.course_id = p_course AND cs.source_id::text = lower(cite ->> 'source')) THEN
      RAISE EXCEPTION 'a cited source is not kept for this course' USING ERRCODE = 'CS003';
    END IF;
    INSERT INTO public.content_source_uses (source_id, article_id, used_for) VALUES ((cite ->> 'source')::uuid, item, cite ->> 'mark');
  END LOOP;

  IF p_job IS NOT NULL THEN
    UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, steps = p_steps, cost_micros = cost_micros + p_paid
      WHERE id = p_job AND kind = 'course-lesson' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
    IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN item;
END;
$fn$;

-- 3. A design kept together with its making's record ADDS what the call paid (no code calls this function yet).
CREATE OR REPLACE FUNCTION public.course_design_keep(p_course uuid, p_design jsonb, p_job uuid, p_claim text, p_steps jsonb, p_cost bigint) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  next_version integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT coalesce(max(d.version), 0) + 1 INTO next_version FROM public.course_designs d WHERE d.course_id = p_course;
  -- The record is closed under the claim the caller holds; it keeps the version this design becomes.
  UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, cost_micros = cost_micros + p_cost,
      steps = CASE WHEN jsonb_typeof(p_steps -> 0) = 'object' THEN jsonb_set(p_steps, '{0,version}', to_jsonb(next_version)) ELSE p_steps END
    WHERE id = p_job AND kind = 'course-design' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'draft';
  INSERT INTO public.course_designs (course_id, version, state, design) VALUES (p_course, next_version, 'draft', p_design);
  RETURN next_version;
END;
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

DO $$
DECLARE
  n integer;
  f text;
  b record;
  a record;
BEGIN
  SELECT * INTO b FROM c64_before;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid = 'public.production_jobs_one_course_making'::regclass AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL AND i.indnatts = 2;
  IF n <> 1 THEN RAISE EXCEPTION 'c64_check_failed: the index is not as designed'; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)', 'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c64_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c64_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '44b8d4d22cc1c49aec0937a92240cc34' THEN RAISE EXCEPTION 'c64_check_failed: the function course_design_keep is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_store(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '7fa0a1ba34962c60233bbea87446e856' THEN RAISE EXCEPTION 'c64_check_failed: the function course_lesson_store is not as designed'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_save(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '124304197467e542726de23da3608edd' THEN RAISE EXCEPTION 'c64_check_failed: the function course_lesson_save changed'; END IF;
  SELECT (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(cost_micros), 0) FROM public.production_jobs) AS cost,
           (SELECT coalesce(sum(hashtext(to_jsonb(j)::text)::bigint), 0) FROM public.production_jobs j) AS jobs_hash,
           (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT count(*) FROM public.articles) AS articles INTO a;
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'c64_check_failed: a record of a making, a cost or a row count changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
