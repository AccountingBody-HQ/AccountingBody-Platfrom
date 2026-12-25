-- ============================================================================
-- 0062_course_planner.sql
-- Date: 25 Dec 2026 (the course system, the planner release: the records and
-- the database rules of a PLANNED course; adviser study
-- prework/s87/ecosystem/b2/STUDY-B2.md, part 5, in ab-control; written from
-- the live shape read by migration 0061's checks on 25 Dec 2026)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of the planner release, after a fresh backup and BEFORE the
-- release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: the planner is the first code that saves a planned course. Its rules
-- are made true in the database first, so that none rests on a habit of the
-- code, and its writes are made whole: each is one database function, so a
-- planned course is never left half saved.
--
-- What changes:
--   1. Two tables. course_plans: one row for each planned course (the words
--      it was asked for). course_sources: the sources kept for a course.
--      Row security on, no policy, the site's role alone.
--   2. courses: a planned course is never "published" (the releases that
--      publish a course will change this rule).
--   3. Seven functions, the ONLY way a planned course, its plan, its designs
--      and its sources are written: make, change and delete a planned
--      course; save and approve a design; add and remove a source.
--   4. One trigger function on courses, course_chapters, course_lessons,
--      course_lesson_articles and articles: outside those functions a planned
--      course and its rows, and a lesson item, are never made, changed or
--      deleted; an article used by a planned course is never deleted; a
--      lesson item is never linked into a course that is not planned.
--      An ordinary course and an ordinary article are untouched by it.
--   5. The recycle bin's restore function: ids are compared without case, a
--      saved link whose article is a lesson item by now is refused too, and
--      the refusal has a code of its own (so the admin is told why).
-- No row of any table changes: no planned course and no lesson item exists
-- (Part B stops if one does), and no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the
-- triggers, the eight functions, the rule and the two tables are dropped and
-- the restore function of migrations/0061 is put back. Part C stops if a
-- planned course exists.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'admin_recycle_bin'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c62_stop: public.% does not exist', t; END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['course_plans', 'course_sources'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN RAISE EXCEPTION 'c62_stop: public.% already exists (already applied)', t; END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM '4727fda5b31c960b545beec08cca7980' THEN
    RAISE EXCEPTION 'c62_stop: the recycle bin restore function is not the one migration 0061 made (0061 first, or already applied)';
  END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('course_system_stop', 'course_plan_create', 'course_plan_update', 'course_plan_delete', 'course_design_save', 'course_design_approve', 'course_source_add', 'course_source_remove');
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: % of the new functions already exist', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT g.tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: % triggers on the five tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_planned_not_published';
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: the new rule on courses already exists'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.course_designs'::regclass AND conname = 'course_designs_approval_date';
  IF n <> 1 THEN RAISE EXCEPTION 'c62_stop: the approval rule of migration 0061 is not there'; END IF;
  IF to_regclass('public.content_sources_one_address') IS NULL THEN RAISE EXCEPTION 'c62_stop: the index content_sources_one_address of migration 0061 is not there'; END IF;
  SELECT count(*) INTO n FROM public.courses WHERE kind IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: % planned courses exist: this change was designed for none', n; END IF;
  SELECT count(*) INTO n FROM public.articles WHERE status IN ('lesson-draft', 'lesson');
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: % lesson items exist: this change was designed for none', n; END IF;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: public.% is not empty (% rows): this change was designed for empty tables', t, n; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs');
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: % policies on the eleven tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c62_stop: a browser role holds % rights on the eleven tables', n; END IF;
  CREATE TEMP TABLE c62_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT coalesce(sum(hashtext(to_jsonb(c)::text)::bigint), 0) FROM public.courses c) AS courses_hash,
           (SELECT count(*) FROM public.course_chapters) AS chapters,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT count(*) FROM public.course_lesson_articles) AS links,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.admin_recycle_bin) AS bin;
END $$;

CREATE TABLE public.course_plans (
  course_id  uuid        PRIMARY KEY REFERENCES public.courses(id) ON DELETE RESTRICT,
  brief      jsonb       NOT NULL CHECK (jsonb_typeof(brief) = 'object' AND octet_length(brief::text) <= 20000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.course_sources (
  course_id uuid        NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  source_id uuid        NOT NULL REFERENCES public.content_sources(id) ON DELETE RESTRICT,
  used_for  text        CHECK (used_for IS NULL OR char_length(used_for) <= 1000),
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, source_id)
);
CREATE INDEX course_sources_source ON public.course_sources (source_id);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['course_plans', 'course_sources'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

ALTER TABLE public.courses
  ADD CONSTRAINT courses_planned_not_published CHECK (kind IS NULL OR status IS DISTINCT FROM 'published');

CREATE FUNCTION public.course_system_stop() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  inside boolean := coalesce(current_setting('ab.course_system', true), '') = 'on';
  planned boolean;
BEGIN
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
CREATE FUNCTION public.course_plan_create(p_title text, p_slug text, p_description text, p_level text, p_brief jsonb) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  new_id uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  INSERT INTO public.courses (title, slug, description, level, status, kind)
    VALUES (p_title, p_slug, p_description, p_level, 'draft', 'planned')
    RETURNING id INTO new_id;
  INSERT INTO public.course_plans (course_id, brief) VALUES (new_id, p_brief);
  RETURN new_id;
END;
$fn$;

CREATE FUNCTION public.course_plan_update(p_course uuid, p_title text, p_description text, p_level text, p_brief jsonb) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.courses SET title = p_title, description = p_description, level = p_level, updated_at = now() WHERE id = p_course;
  UPDATE public.course_plans SET brief = p_brief, updated_at = now() WHERE course_id = p_course;
  IF NOT FOUND THEN RAISE EXCEPTION 'the planned course has no plan' USING ERRCODE = 'CS003'; END IF;
END;
$fn$;

CREATE FUNCTION public.course_plan_delete(p_course uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  -- A planned course that already holds chapters or lessons is taken apart by
  -- the release that makes them, not here.
  IF EXISTS (SELECT 1 FROM public.course_chapters ch WHERE ch.course_id = p_course)
     OR EXISTS (SELECT 1 FROM public.course_lessons l WHERE l.course_id = p_course) THEN
    RAISE EXCEPTION 'the planned course holds lessons' USING ERRCODE = 'CS003';
  END IF;
  DELETE FROM public.course_sources WHERE course_id = p_course;
  DELETE FROM public.content_sources s
    WHERE NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM public.content_source_uses u WHERE u.source_id = s.id);
  DELETE FROM public.course_designs WHERE course_id = p_course;
  DELETE FROM public.course_plans WHERE course_id = p_course;
  DELETE FROM public.content_family_links WHERE item_kind = 'course' AND item_id = p_course;
  DELETE FROM public.production_jobs WHERE subject_kind = 'course' AND subject_id = p_course;
  DELETE FROM public.courses WHERE id = p_course;
END;
$fn$;

CREATE FUNCTION public.course_design_save(p_course uuid, p_design jsonb) RETURNS integer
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
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'draft';
  INSERT INTO public.course_designs (course_id, version, state, design) VALUES (p_course, next_version, 'draft', p_design);
  RETURN next_version;
END;
$fn$;

CREATE FUNCTION public.course_design_approve(p_course uuid, p_version integer) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  PERFORM 1 FROM public.course_designs d WHERE d.course_id = p_course AND d.version = p_version AND d.state = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'that version is not the draft of this course' USING ERRCODE = 'CS003'; END IF;
  UPDATE public.course_designs SET state = 'replaced' WHERE course_id = p_course AND state = 'approved';
  UPDATE public.course_designs SET state = 'approved', approved_at = now() WHERE course_id = p_course AND version = p_version;
END;
$fn$;

CREATE FUNCTION public.course_source_add(p_course uuid, p_title text, p_publisher text, p_address text, p_read_on date, p_passage text, p_used_for text) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  source uuid;
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  IF p_address IS NOT NULL THEN
    SELECT s.id INTO source FROM public.content_sources s WHERE s.address = p_address;
  END IF;
  IF source IS NULL THEN
    INSERT INTO public.content_sources (title, publisher, address, read_on, passage)
      VALUES (p_title, p_publisher, p_address, p_read_on, p_passage)
      RETURNING id INTO source;
  END IF;
  INSERT INTO public.course_sources (course_id, source_id, used_for) VALUES (p_course, source, p_used_for)
    ON CONFLICT (course_id, source_id) DO UPDATE SET used_for = EXCLUDED.used_for;
  RETURN source;
END;
$fn$;

CREATE FUNCTION public.course_source_remove(p_course uuid, p_source uuid) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  PERFORM set_config('ab.course_system', 'on', true);
  PERFORM 1 FROM public.courses c WHERE c.id = p_course AND c.kind = 'planned' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not a planned course' USING ERRCODE = 'CS003'; END IF;
  DELETE FROM public.course_sources WHERE course_id = p_course AND source_id = p_source;
  DELETE FROM public.content_sources s
    WHERE s.id = p_source
      AND NOT EXISTS (SELECT 1 FROM public.course_sources cs WHERE cs.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM public.content_source_uses u WHERE u.source_id = s.id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_recycle_restore(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  item   public.admin_recycle_bin%ROWTYPE;
  t      text;
  n      integer;
  counts jsonb := '{}'::jsonb;
  blocked boolean;
  allowed constant text[] := ARRAY[
    'courses', 'course_chapters', 'course_lessons', 'articles', 'course_lesson_articles',
    'question_sets', 'questions', 'question_cases',
    'job_providers', 'provider_runs',
    'studio_references',
    'help_requests', 'contact_submissions', 'firms_applications', 'email_subscribers',
    'job_seeker_registrations', 'employer_briefs'
  ];
BEGIN
  SELECT * INTO item FROM public.admin_recycle_bin WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'recycle bin item not found' USING ERRCODE = 'P0002';
  END IF;
  IF item.restored_at IS NOT NULL THEN
    RAISE EXCEPTION 'recycle bin item already restored' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(item.payload) AS k(key) WHERE NOT (k.key = ANY (allowed))) THEN
    RAISE EXCEPTION 'recycle bin item names a table that cannot be restored' USING ERRCODE = 'P0001';
  END IF;
  -- The gate (migrations/0061, tightened by 0062): a copy that holds a course planned in the
  -- course system or one of its lessons, or whose rows would go back into a
  -- course that is planned by now, is never restored here.
  WITH saved AS (
    SELECT k.key AS t, e.value AS r
    FROM jsonb_each(item.payload) AS k(key, value)
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(k.value) = 'array' THEN k.value ELSE '[]'::jsonb END) AS e(value)
    WHERE k.key IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles')
      AND jsonb_typeof(e.value) = 'object'
  )
  SELECT EXISTS (
           SELECT 1 FROM saved s
           WHERE (s.t = 'courses' AND s.r ->> 'kind' = 'planned')
              OR (s.t = 'articles' AND s.r ->> 'status' IN ('lesson-draft', 'lesson'))
         )
      OR EXISTS (
           SELECT 1 FROM public.courses c
           WHERE c.kind = 'planned'
             AND (c.id::text IN (SELECT lower(s.r ->> 'id') FROM saved s WHERE s.t = 'courses')
               OR c.id::text IN (SELECT lower(s.r ->> 'course_id') FROM saved s WHERE s.t IN ('course_chapters', 'course_lessons'))
               OR c.id IN (SELECT ch.course_id FROM public.course_chapters ch
                           WHERE ch.id::text IN (SELECT lower(s.r ->> 'chapter_id') FROM saved s WHERE s.t = 'course_lessons'))
               OR c.id IN (SELECT l.course_id FROM public.course_lessons l
                           WHERE l.id::text IN (SELECT lower(s.r ->> 'lesson_id') FROM saved s WHERE s.t = 'course_lesson_articles')))
         )
      OR EXISTS (
           SELECT 1 FROM public.articles a
           WHERE a.status IN ('lesson-draft', 'lesson')
             AND a.id::text IN (SELECT lower(s.r ->> 'article_id') FROM saved s WHERE s.t = 'course_lesson_articles')
         )
    INTO blocked;
  IF blocked THEN
    RAISE EXCEPTION 'recycle bin item belongs to a planned course' USING ERRCODE = 'CS002';
  END IF;
  FOREACH t IN ARRAY allowed LOOP
    IF item.payload ? t AND jsonb_typeof(item.payload -> t) = 'array' AND jsonb_array_length(item.payload -> t) > 0 THEN
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1)', t, t)
        USING item.payload -> t;
      GET DIAGNOSTICS n = ROW_COUNT;
      counts := counts || jsonb_build_object(t, n);
    END IF;
  END LOOP;
  UPDATE public.admin_recycle_bin SET restored_at = now() WHERE id = p_id;
  RETURN counts;
END
$fn$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.course_system_stop()', 'public.course_plan_create(text, text, text, text, jsonb)', 'public.course_plan_update(uuid, text, text, text, jsonb)', 'public.course_plan_delete(uuid)', 'public.course_design_save(uuid, jsonb)', 'public.course_design_approve(uuid, integer)', 'public.course_source_add(uuid, text, text, text, date, text, text)', 'public.course_source_remove(uuid, uuid)', 'public.admin_recycle_restore(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.course_system_stop();
CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public.course_chapters FOR EACH ROW EXECUTE FUNCTION public.course_system_stop();
CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public.course_lessons FOR EACH ROW EXECUTE FUNCTION public.course_system_stop();
CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public.course_lesson_articles FOR EACH ROW EXECUTE FUNCTION public.course_system_stop();
CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public.articles FOR EACH ROW EXECUTE FUNCTION public.course_system_stop();

DO $$
DECLARE
  n integer;
  h bigint;
  f text;
  t text;
  b record;
BEGIN
  SELECT * INTO b FROM c62_before;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources') AND c.relrowsecurity;
  IF n <> 13 THEN RAISE EXCEPTION 'c62_check_failed: row level security is on for % of the thirteen tables, expected 13', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources');
  IF n <> 0 THEN RAISE EXCEPTION 'c62_check_failed: % policies on the thirteen tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c62_check_failed: a browser role holds % rights on the thirteen tables', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_plans', 'course_sources') AND a.grantee::regrole::text = 'service_role' AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  IF n <> 8 THEN RAISE EXCEPTION 'c62_check_failed: the site''s role holds % of the eight data rights on the two tables', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_planned_not_published' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c62_check_failed: the rule on courses is not there'; END IF;
  SELECT count(*) INTO n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT g.tgisinternal AND g.tgname = 'course_system_stop' AND g.tgenabled = 'O' AND g.tgfoid = 'public.course_system_stop()'::regprocedure;
  IF n <> 5 THEN RAISE EXCEPTION 'c62_check_failed: % of the five triggers exist, expected 5', n; END IF;
  FOREACH f IN ARRAY ARRAY['public.course_system_stop()', 'public.course_plan_create(text, text, text, text, jsonb)', 'public.course_plan_update(uuid, text, text, text, jsonb)', 'public.course_plan_delete(uuid)', 'public.course_design_save(uuid, jsonb)', 'public.course_design_approve(uuid, integer)', 'public.course_source_add(uuid, text, text, text, date, text, text)', 'public.course_source_remove(uuid, uuid)', 'public.admin_recycle_restore(uuid)'] LOOP
    SELECT count(*) INTO n FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
    IF n <> 1 THEN RAISE EXCEPTION 'c62_check_failed: % is not SECURITY INVOKER with its search path', f; END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('public', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'c62_check_failed: the rights on % are not as designed', f;
    END IF;
  END LOOP;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM 'eac71496c2b7cbfee04efdb671bf3045' THEN
    RAISE EXCEPTION 'c62_check_failed: the recycle bin restore function is not the new one';
  END IF;
  SELECT count(*), coalesce(sum(hashtext(to_jsonb(c)::text)::bigint), 0) INTO n, h FROM public.courses c;
  IF n <> b.courses OR h <> b.courses_hash THEN RAISE EXCEPTION 'c62_check_failed: a row of courses changed'; END IF;
  IF (SELECT count(*) FROM public.course_chapters) <> b.chapters OR (SELECT count(*) FROM public.course_lessons) <> b.lessons
     OR (SELECT count(*) FROM public.course_lesson_articles) <> b.links OR (SELECT count(*) FROM public.articles) <> b.articles
     OR (SELECT count(*) FROM public.admin_recycle_bin) <> b.bin THEN
    RAISE EXCEPTION 'c62_check_failed: a row count changed';
  END IF;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs', 'course_plans', 'course_sources'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c62_check_failed: public.% is not empty', t; END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
