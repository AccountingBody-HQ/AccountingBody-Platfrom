-- ============================================================================
-- 0061_course_system_gate.sql
-- Date: 25 Dec 2026 (the course system, the gate release: what must hold
-- BEFORE the first planned course is ever saved; adviser study
-- prework/s87/ecosystem/gate/STUDY-GATE.md in ab-control; written from the
-- live shape read by migration 0060's checks on 25 Dec 2026)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of the gate release, after a fresh backup and BEFORE the
-- release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- Why: migration 0060 made the course system's records. Nothing writes them
-- yet. Before the planner does, five small rules are made true in the
-- database, so that none of them rests on a habit of the code.
--
-- What changes:
--   1. The policy "Public read access" is removed from courses,
--      course_chapters, course_lessons and course_lesson_articles. It allowed
--      every row to be read by a browser role; no browser role holds a right
--      on these tables, so it did nothing, and it would have opened every row
--      (a planned course included) the day a right was granted. Row security
--      stays on; the site reads these tables on the server, as before.
--   2. course_designs: a draft has no approval date and an approved design
--      has one (so a draft that is replaced without ever being approved can
--      be marked replaced, which the first rule forbade).
--   3. content_sources: an address is kept once.
--   4. media_items: an item that is made, approved or published names its
--      file, and a file is named once.
--   5. The recycle bin's restore function refuses a copy that holds a course
--      planned in the course system or one of its lessons, or whose rows
--      would go back into a course that is planned by now. Everything else is
--      restored exactly as before (the body is otherwise unchanged).
-- No row of any table changes: the six course system tables are empty (Part B
-- stops if one is not), and no UPDATE, INSERT or DELETE runs.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the four
-- policies, the first rule, and the function body of migrations/0027 are put
-- back; the two indexes and the file rule are dropped.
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
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c61_stop: public.% does not exist', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'kind';
  IF n <> 1 THEN RAISE EXCEPTION 'c61_stop: the column courses.kind does not exist (migration 0060 first)'; END IF;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c61_stop: public.% is not empty (% rows): this change was designed for empty tables', t, n; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM public.courses WHERE kind IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c61_stop: % courses already hold a kind', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles') AND policyname = 'Public read access' AND cmd = 'SELECT';
  IF n <> 4 THEN RAISE EXCEPTION 'c61_stop: % of the four policies "Public read access" exist, expected 4 (already applied, or not the database this change was designed against)', n; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs');
  IF n <> 4 THEN RAISE EXCEPTION 'c61_stop: % policies on the eleven tables, expected 4', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.course_designs'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%approved_at IS NULL%';
  IF n <> 1 THEN RAISE EXCEPTION 'c61_stop: % approval rules on course_designs, expected 1', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid IN ('public.course_designs'::regclass, 'public.media_items'::regclass) AND conname IN ('course_designs_approval_date', 'media_items_file_named');
  IF n <> 0 THEN RAISE EXCEPTION 'c61_stop: a new rule already exists'; END IF;
  IF to_regclass('public.content_sources_one_address') IS NOT NULL OR to_regclass('public.media_items_one_file') IS NOT NULL THEN
    RAISE EXCEPTION 'c61_stop: a new index already exists';
  END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM 'a8b9c218df97aa3a197a580d260f5dfb' THEN
    RAISE EXCEPTION 'c61_stop: the recycle bin restore function is not the one this change was designed against';
  END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c61_stop: a browser role holds % rights on the eleven tables', n; END IF;
  CREATE TEMP TABLE c61_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT coalesce(sum(hashtext(to_jsonb(c)::text)::bigint), 0) FROM public.courses c) AS courses_hash,
           (SELECT count(*) FROM public.course_chapters) AS chapters,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT count(*) FROM public.course_lesson_articles) AS links,
           (SELECT count(*) FROM public.articles) AS articles,
           (SELECT count(*) FROM public.admin_recycle_bin) AS bin;
END $$;

DROP POLICY "Public read access" ON public.courses;
DROP POLICY "Public read access" ON public.course_chapters;
DROP POLICY "Public read access" ON public.course_lessons;
DROP POLICY "Public read access" ON public.course_lesson_articles;

DO $$
DECLARE
  old_rule text;
BEGIN
  SELECT conname INTO STRICT old_rule FROM pg_constraint WHERE conrelid = 'public.course_designs'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%approved_at IS NULL%';
  EXECUTE format('ALTER TABLE public.course_designs DROP CONSTRAINT %I', old_rule);
END $$;
ALTER TABLE public.course_designs
  ADD CONSTRAINT course_designs_approval_date CHECK ((state <> 'draft' OR approved_at IS NULL) AND (state <> 'approved' OR approved_at IS NOT NULL));

CREATE UNIQUE INDEX content_sources_one_address ON public.content_sources (address) WHERE address IS NOT NULL;

ALTER TABLE public.media_items
  ADD CONSTRAINT media_items_file_named CHECK (state IN ('planned', 'withdrawn') OR file_key IS NOT NULL);
CREATE UNIQUE INDEX media_items_one_file ON public.media_items (file_key) WHERE file_key IS NOT NULL;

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
  -- The gate (migrations/0061): a copy that holds a course planned in the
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
             AND (c.id::text IN (SELECT s.r ->> 'id' FROM saved s WHERE s.t = 'courses')
               OR c.id::text IN (SELECT s.r ->> 'course_id' FROM saved s WHERE s.t IN ('course_chapters', 'course_lessons'))
               OR c.id IN (SELECT ch.course_id FROM public.course_chapters ch
                           WHERE ch.id::text IN (SELECT s.r ->> 'chapter_id' FROM saved s WHERE s.t = 'course_lessons'))
               OR c.id IN (SELECT l.course_id FROM public.course_lessons l
                           WHERE l.id::text IN (SELECT s.r ->> 'lesson_id' FROM saved s WHERE s.t = 'course_lesson_articles')))
         )
    INTO blocked;
  IF blocked THEN
    RAISE EXCEPTION 'recycle bin item belongs to a planned course' USING ERRCODE = 'P0001';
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

REVOKE ALL ON FUNCTION public.admin_recycle_restore(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_recycle_restore(uuid) TO service_role;

DO $$
DECLARE
  n integer;
  h bigint;
  t text;
  b record;
BEGIN
  SELECT * INTO b FROM c61_before;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs');
  IF n <> 0 THEN RAISE EXCEPTION 'c61_check_failed: % policies on the eleven tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND c.relrowsecurity;
  IF n <> 11 THEN RAISE EXCEPTION 'c61_check_failed: row level security is on for % of the eleven tables, expected 11', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.course_designs'::regclass AND contype = 'c' AND convalidated AND pg_get_constraintdef(oid) LIKE '%approved_at IS%';
  IF n <> 1 THEN RAISE EXCEPTION 'c61_check_failed: % approval rules on course_designs, expected 1', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE convalidated AND ((conrelid = 'public.course_designs'::regclass AND conname = 'course_designs_approval_date') OR (conrelid = 'public.media_items'::regclass AND conname = 'media_items_file_named'));
  IF n <> 2 THEN RAISE EXCEPTION 'c61_check_failed: % of the two new rules exist, expected 2', n; END IF;
  SELECT count(*) INTO n FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('content_sources_one_address', 'media_items_one_file') AND i.indisunique AND i.indisvalid AND i.indpred IS NOT NULL;
  IF n <> 2 THEN RAISE EXCEPTION 'c61_check_failed: % of the two new indexes exist, expected 2', n; END IF;
  IF md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM '4727fda5b31c960b545beec08cca7980' THEN
    RAISE EXCEPTION 'c61_check_failed: the recycle bin restore function is not the new one';
  END IF;
  SELECT count(*) INTO n FROM pg_proc WHERE oid = 'public.admin_recycle_restore(uuid)'::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'];
  IF n <> 1 THEN RAISE EXCEPTION 'c61_check_failed: the restore function is not SECURITY INVOKER with its search path'; END IF;
  IF has_function_privilege('anon', 'public.admin_recycle_restore(uuid)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.admin_recycle_restore(uuid)', 'EXECUTE')
     OR has_function_privilege('public', 'public.admin_recycle_restore(uuid)', 'EXECUTE') OR NOT has_function_privilege('service_role', 'public.admin_recycle_restore(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'c61_check_failed: the rights on the restore function are not as designed';
  END IF;
  SELECT count(*), coalesce(sum(hashtext(to_jsonb(c)::text)::bigint), 0) INTO n, h FROM public.courses c;
  IF n <> b.courses OR h <> b.courses_hash THEN RAISE EXCEPTION 'c61_check_failed: a row of courses changed'; END IF;
  IF (SELECT count(*) FROM public.course_chapters) <> b.chapters OR (SELECT count(*) FROM public.course_lessons) <> b.lessons
     OR (SELECT count(*) FROM public.course_lesson_articles) <> b.links OR (SELECT count(*) FROM public.articles) <> b.articles
     OR (SELECT count(*) FROM public.admin_recycle_bin) <> b.bin THEN
    RAISE EXCEPTION 'c61_check_failed: a row count changed';
  END IF;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c61_check_failed: public.% is not empty', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles', 'course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND (a.grantee = 0 OR a.grantee::regrole::text IN ('anon', 'authenticated'));
  IF n <> 0 THEN RAISE EXCEPTION 'c61_check_failed: a browser role holds % rights on the eleven tables', n; END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
