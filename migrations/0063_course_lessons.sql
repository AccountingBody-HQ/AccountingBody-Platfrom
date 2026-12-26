-- ============================================================================
-- 0063_course_lessons.sql
-- Date: 26 Dec 2026 (the course system, the lessons release: the database
-- rules of a WRITTEN LESSON of a planned course; adviser study
-- prework/s87/ecosystem/b3/STUDY-B3.md, parts 4 and 5, in ab-control)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of the lessons release, after a fresh backup and BEFORE the
-- release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: the lessons tool is the first code that writes a lesson of a planned
-- course. Its rules are made true in the database first, and each write is
-- one database function, so a lesson is never left half saved and what a
-- making cost is never lost.
--
-- What changes:
--   1. course_lessons gets one column, lesson_key: which lesson of the
--      approved design a row is ("l1", "l2", ...). Empty for every lesson
--      that exists today and for every ordinary course. One index on the
--      links table, so that a lesson item is found from its article.
--   2. Five new functions: a lesson is saved (the first one makes the
--      course's chapters and lesson rows from the approved design; lessons
--      are saved in order; only the last written one is saved again), the
--      last written lesson is taken away, every lesson of a course is taken
--      away, a design is kept together with its making's record, and a cost
--      is added to a making's record in any state.
--   3. Three functions of migration 0062 are replaced: while a planned
--      course holds lessons its plan is not changed and no other design is
--      approved; a source that a written lesson cites is not removed; a plan
--      row that is missing is made when the plan is saved.
-- No row of any table changes: no UPDATE, INSERT or DELETE runs, and the new
-- column is empty in every row.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the five
-- functions, the two indexes, the rule and the column are dropped and the
-- three functions of migrations/0062 are put back. Part C stops if a written
-- lesson exists.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources', 'admin_recycle_bin'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c63_stop: public.% does not exist (0062 first)', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_lessons' AND column_name = 'lesson_key';
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: course_lessons.lesson_key already exists (already applied)'; END IF;
  IF to_regclass('public.course_lessons_one_key') IS NOT NULL OR to_regclass('public.course_lesson_articles_article') IS NOT NULL THEN RAISE EXCEPTION 'c63_stop: a new index already exists'; END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('job_cost_add', 'course_design_keep', 'course_lesson_save', 'course_lesson_remove', 'course_lessons_clear');
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: % of the new functions already exist', n; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_plan_update(uuid, text, text, text, jsonb)'))) IS DISTINCT FROM 'd47b658771101d4db2e90ba02e6706b9' THEN
    RAISE EXCEPTION 'c63_stop: the function course_plan_update is not the one migration 0062 made (0062 first, or already applied)';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_design_approve(uuid, integer)'))) IS DISTINCT FROM '1c4e1fcedca3decdae3911dcc9f4ef6e' THEN
    RAISE EXCEPTION 'c63_stop: the function course_design_approve is not the one migration 0062 made (0062 first, or already applied)';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('public.course_source_remove(uuid, uuid)'))) IS DISTINCT FROM '18af372811f0dd8a3d013cd9584e9cfb' THEN
    RAISE EXCEPTION 'c63_stop: the function course_source_remove is not the one migration 0062 made (0062 first, or already applied)';
  END IF;
  SELECT count(*) INTO n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT g.tgisinternal AND g.tgname = 'course_system_stop' AND g.tgenabled = 'O';
  IF n <> 5 THEN RAISE EXCEPTION 'c63_stop: % of the five triggers of migration 0062 stand, expected 5', n; END IF;
  SELECT count(*) INTO n FROM public.articles WHERE status IN ('lesson-draft', 'lesson');
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: % lesson items exist: this change was designed for none', n; END IF;
  SELECT count(*) INTO n FROM public.content_source_uses;
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: public.content_source_uses is not empty (% rows): this change was designed for none', n; END IF;
  SELECT count(*) INTO n FROM public.production_jobs WHERE kind = 'course-lesson';
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: % records of a lesson''s making exist: this change was designed for none', n; END IF;
  SELECT count(*) INTO n FROM public.courses c WHERE c.kind = 'planned' AND (EXISTS (SELECT 1 FROM public.course_chapters ch WHERE ch.course_id = c.id) OR EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.course_id = c.id));
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: % planned courses hold chapters or lessons: this change was designed for none', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources');
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: % policies on the thirteen tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c63_stop: a browser role holds % rights on the thirteen tables', n; END IF;
  CREATE TEMP TABLE c63_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_chapters) AS chapters,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT coalesce(sum(hashtext((to_jsonb(l) - 'lesson_key')::text)::bigint), 0) FROM public.course_lessons l) AS lessons_hash,
           (SELECT count(*) FROM public.course_lesson_articles) AS links,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.course_plans) AS plans,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.course_sources) AS sources,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(cost_micros), 0) FROM public.production_jobs) AS cost;
END $$;

-- 1. The tie between a lesson row and the design's lesson (D-B3-1). Empty for every ordinary course.
ALTER TABLE public.course_lessons
  ADD COLUMN lesson_key text,
  ADD CONSTRAINT course_lessons_key_format CHECK (lesson_key IS NULL OR lesson_key ~ '^l[1-9][0-9]?$');
CREATE UNIQUE INDEX course_lessons_one_key ON public.course_lessons (course_id, lesson_key) WHERE lesson_key IS NOT NULL;
-- A lesson item is found from its article without reading every link.
CREATE INDEX course_lesson_articles_article ON public.course_lesson_articles (article_id);

-- 2. What a making cost is never lost: a cost is added to a record in any state, in one statement (C8).
CREATE FUNCTION public.job_cost_add(p_job uuid, p_micros bigint) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF p_micros IS NULL OR p_micros < 0 OR p_micros > 1000000000 THEN RAISE EXCEPTION 'not a cost' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.production_jobs SET cost_micros = cost_micros + p_micros WHERE id = p_job;
  RETURN FOUND;
END;
$fn$;

-- 3. A design is saved AND its making's record closed in one transaction, under the caller's claim (C4 with N8(b)).
CREATE FUNCTION public.course_design_keep(p_course uuid, p_design jsonb, p_job uuid, p_claim text, p_steps jsonb, p_cost bigint) RETURNS integer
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
  UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, cost_micros = p_cost,
      steps = CASE WHEN jsonb_typeof(p_steps -> 0) = 'object' THEN jsonb_set(p_steps, '{0,version}', to_jsonb(next_version)) ELSE p_steps END
    WHERE id = p_job AND kind = 'course-design' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
  IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'draft';
  INSERT INTO public.course_designs (course_id, version, state, design) VALUES (p_course, next_version, 'draft', p_design);
  RETURN next_version;
END;
$fn$;

-- 4. One lesson saved: the lesson item, its link, the sources it cites; the first one makes the chapters and
--    the lesson rows from the ONE approved design. Lessons are saved in order; only the last written one is
--    saved again (its item keeps its id). With p_job, that making's record is closed in the same transaction.
CREATE FUNCTION public.course_lesson_save(p_course uuid, p_version integer, p_key text, p_item jsonb, p_cited jsonb, p_job uuid, p_claim text, p_steps jsonb, p_cost bigint) RETURNS uuid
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
    UPDATE public.production_jobs SET state = 'done', finished_at = now(), error_code = NULL, steps = p_steps, cost_micros = p_cost
      WHERE id = p_job AND kind = 'course-lesson' AND subject_kind = 'course' AND subject_id = p_course AND state = 'running' AND error_code = p_claim;
    IF NOT FOUND THEN RAISE EXCEPTION 'the making is not running under that claim' USING ERRCODE = 'CS003'; END IF;
  END IF;
  UPDATE public.courses SET updated_at = now() WHERE id = p_course;
  RETURN item;
END;
$fn$;

-- 5. The last written lesson is taken away (its item, link and source uses). When none is left, the chapters
--    and lesson rows go too, so that the plan and the design can be changed again.
CREATE FUNCTION public.course_lesson_remove(p_course uuid, p_key text) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  row_id  uuid;
  item    uuid;
  written integer;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT count(*) INTO written FROM public.course_lessons l WHERE l.course_id = p_course AND EXISTS (SELECT 1 FROM public.course_lesson_articles la WHERE la.lesson_id = l.id);
  SELECT l.id INTO row_id FROM public.course_lessons l WHERE l.course_id = p_course AND l.lesson_key = p_key;
  IF row_id IS NULL OR written = 0 OR p_key IS DISTINCT FROM 'l' || written THEN RAISE EXCEPTION 'only the last written lesson is taken away' USING ERRCODE = 'CS003'; END IF;
  SELECT la.article_id INTO item FROM public.course_lesson_articles la WHERE la.lesson_id = row_id;
  PERFORM 1 FROM public.articles a WHERE a.id = item AND a.status = 'lesson-draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'the written lesson is not a draft' USING ERRCODE = 'CS003'; END IF;
  DELETE FROM public.content_source_uses u WHERE u.article_id = item;
  DELETE FROM public.course_lesson_articles la WHERE la.lesson_id = row_id;
  DELETE FROM public.articles a WHERE a.id = item;
  IF written = 1 THEN DELETE FROM public.course_chapters c WHERE c.course_id = p_course; END IF;
  RETURN written - 1;
END;
$fn$;

-- 6. Every lesson of a planned course is taken away at once: the way back to a changed plan or a new design.
CREATE FUNCTION public.course_lessons_clear(p_course uuid) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  items uuid[];
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  SELECT coalesce(array_agg(la.article_id), '{}') INTO items FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id WHERE l.course_id = p_course;
  IF EXISTS (SELECT 1 FROM public.articles a WHERE a.id = ANY (items) AND a.status IS DISTINCT FROM 'lesson-draft') THEN
    RAISE EXCEPTION 'a lesson of this course is not a draft' USING ERRCODE = 'CS003';
  END IF;
  DELETE FROM public.content_source_uses u WHERE u.article_id = ANY (items);
  DELETE FROM public.course_lesson_articles la WHERE la.article_id = ANY (items);
  DELETE FROM public.articles a WHERE a.id = ANY (items);
  DELETE FROM public.course_chapters c WHERE c.course_id = p_course;
  DELETE FROM public.course_lessons l WHERE l.course_id = p_course;
  RETURN coalesce(array_length(items, 1), 0);
END;
$fn$;

-- 7. Once a course holds lessons its plan and its approved design stand still (D-B3-9); a plan row that is
--    missing is made (C5); a source a written lesson cites stays kept (D-B3-8).
CREATE OR REPLACE FUNCTION public.course_plan_update(p_course uuid, p_title text, p_description text, p_level text, p_brief jsonb) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF EXISTS (SELECT 1 FROM public.course_chapters ch WHERE ch.course_id = p_course) THEN RAISE EXCEPTION 'the planned course holds lessons' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET title = p_title, description = p_description, level = p_level, updated_at = now() WHERE id = p_course;
  INSERT INTO public.course_plans (course_id, brief) VALUES (p_course, p_brief)
    ON CONFLICT (course_id) DO UPDATE SET brief = EXCLUDED.brief, updated_at = now();
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_design_approve(p_course uuid, p_version integer) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF EXISTS (SELECT 1 FROM public.course_chapters ch WHERE ch.course_id = p_course) THEN RAISE EXCEPTION 'the planned course holds lessons' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.version = p_version AND d.state = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the draft of this course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'approved';
  UPDATE public.course_designs SET state = 'approved', approved_at = now() WHERE course_id = p_course AND version = p_version;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.course_source_remove(p_course uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF EXISTS (SELECT 1 FROM public.content_source_uses u JOIN public.course_lesson_articles la ON la.article_id = u.article_id
             JOIN public.course_lessons l ON l.id = la.lesson_id WHERE u.source_id = p_source AND l.course_id = p_course) THEN
    RAISE EXCEPTION 'a written lesson of this course cites that source' USING ERRCODE = 'CS003';
  END IF;
  DELETE FROM public.course_sources WHERE course_id = p_course AND source_id = p_source;
  DELETE FROM public.content_sources s
    WHERE s.id = p_source
      AND NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM public.content_source_uses u WHERE u.source_id = s.id);
END;
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.job_cost_add(uuid, bigint)', 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)', 'public.course_lesson_save(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)', 'public.course_lesson_remove(uuid, text)', 'public.course_lessons_clear(uuid)'] LOOP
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
  SELECT * INTO b FROM c63_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_lessons' AND column_name = 'lesson_key' AND data_type = 'text' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c63_check_failed: the column lesson_key is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.course_lessons'::regclass AND conname = 'course_lessons_key_format' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c63_check_failed: the rule on lesson_key is not there'; END IF;
  SELECT count(*) INTO n FROM pg_index i WHERE i.indexrelid IN ('public.course_lessons_one_key'::regclass, 'public.course_lesson_articles_article'::regclass) AND i.indisvalid AND i.indisunique = (i.indexrelid = 'public.course_lessons_one_key'::regclass);
  IF n <> 2 THEN RAISE EXCEPTION 'c63_check_failed: the two indexes are not as designed'; END IF;
  SELECT count(*) INTO n FROM public.course_lessons WHERE lesson_key IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c63_check_failed: % lesson rows hold a key', n; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_plan_update(uuid, text, text, text, jsonb)', 'public.course_design_approve(uuid, integer)', 'public.course_source_remove(uuid, uuid)', 'public.job_cost_add(uuid, bigint)', 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)', 'public.course_lesson_save(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)', 'public.course_lesson_remove(uuid, text)', 'public.course_lessons_clear(uuid)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c63_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c63_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_plan_update(uuid, text, text, text, jsonb)'::regprocedure)) IS DISTINCT FROM '5fb70a35c1dc3d89f3e7387d3e01cc5b' THEN RAISE EXCEPTION 'c63_check_failed: the function course_plan_update is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_design_approve(uuid, integer)'::regprocedure)) IS DISTINCT FROM 'd7505cf3317a6908f924e6aaf51eca09' THEN RAISE EXCEPTION 'c63_check_failed: the function course_design_approve is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_source_remove(uuid, uuid)'::regprocedure)) IS DISTINCT FROM '99a694c434f33097b602a6969a0a1c80' THEN RAISE EXCEPTION 'c63_check_failed: the function course_source_remove is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.job_cost_add(uuid, bigint)'::regprocedure)) IS DISTINCT FROM '2d7437e65246983c7e5acd0be57262b7' THEN RAISE EXCEPTION 'c63_check_failed: the function job_cost_add is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_design_keep(uuid, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '053dd591714fc5fa242b2c801f9e82dc' THEN RAISE EXCEPTION 'c63_check_failed: the function course_design_keep is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_save(uuid, integer, text, jsonb, jsonb, uuid, text, jsonb, bigint)'::regprocedure)) IS DISTINCT FROM '124304197467e542726de23da3608edd' THEN RAISE EXCEPTION 'c63_check_failed: the function course_lesson_save is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lesson_remove(uuid, text)'::regprocedure)) IS DISTINCT FROM '5cad33cc76a2fecf746238a733e28748' THEN RAISE EXCEPTION 'c63_check_failed: the function course_lesson_remove is not the new one'; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.course_lessons_clear(uuid)'::regprocedure)) IS DISTINCT FROM '8575830f416a4e33f9e8315c5c3b688b' THEN RAISE EXCEPTION 'c63_check_failed: the function course_lessons_clear is not the new one'; END IF;
  SELECT count(*) INTO n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT g.tgisinternal;
  IF n <> 5 THEN RAISE EXCEPTION 'c63_check_failed: % triggers on the five tables, expected 5', n; END IF;
  SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT count(*) FROM public.course_chapters) AS chapters,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT coalesce(sum(hashtext((to_jsonb(l) - 'lesson_key')::text)::bigint), 0) FROM public.course_lessons l) AS lessons_hash,
           (SELECT count(*) FROM public.course_lesson_articles) AS links,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.course_plans) AS plans,
           (SELECT count(*) FROM public.course_designs) AS designs,
           (SELECT count(*) FROM public.course_sources) AS sources,
           (SELECT count(*) FROM public.production_jobs) AS jobs,
           (SELECT coalesce(sum(cost_micros), 0) FROM public.production_jobs) AS cost INTO a;
  IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'c63_check_failed: a row count, a lesson row or a cost changed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
