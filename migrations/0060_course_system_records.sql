-- ============================================================================
-- 0060_course_system_records.sql
-- Date: 25 Dec 2026 (the course system, release A1: the new records; adviser
-- study prework/s87/ecosystem/a1/STUDY-A1.md in ab-control, section 9; written
-- from the live shape of the five course tables read on 25 Dec 2026)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved database step of release A1, after a fresh backup and BEFORE
-- the release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself if the column or a table exists.
--
-- Why: the course system plans a course before it is written. It needs a
-- place for the course design, for the sources a lesson relies on, for the
-- media made from a lesson, for the links between items that belong
-- together, and for the long jobs that produce them. Nothing here is shown
-- on any public page, and no existing course, lesson or article changes.
--
-- What changes:
--   public.courses gains ONE column: kind text, nullable, no default, with
--   the check courses_kind_known (empty, or 'planned'). Empty = a course as
--   today. No existing value or row changes (no UPDATE runs).
--   Six NEW tables, all empty: course_designs, content_sources,
--   content_source_uses, media_items, content_family_links, production_jobs.
--   Ties go to courses and articles only, and never delete with the parent
--   (ON DELETE RESTRICT): a course with a design, and an article with a source
--   or a media item, cannot be deleted until those records are removed.
--   Rights on the six: service_role SELECT, INSERT, UPDATE, DELETE and nothing
--   else; PUBLIC, anon and authenticated hold nothing; row security on, no
--   policy. No media file and no learner data is kept in any of them.
-- Nothing changes on articles, course_chapters, course_lessons or
-- course_lesson_articles: no column, rule, index, right, policy or row.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged. The code before this
-- release never names the new column or tables, so the database goes first.
-- Undo: Part C, only with the owner's approval, after the code is rolled
-- back, and only while the six tables are empty and no course is planned (it
-- stops itself otherwise: a record is never dropped by an undo).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|version|' || current_setting('server_version') || '|read_only|' || current_setting('transaction_read_only') || '|user|' || current_user;
-- SELECT 'a|kind_column|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'kind';
-- SELECT 'a|kind_check|' || count(*) FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_kind_known';
-- SELECT 'a|courses_columns|' || count(*) || '|' || md5(string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY ordinal_position)) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses';
-- SELECT 'a|courses_constraints|' || count(*) FROM pg_constraint WHERE conrelid = 'public.courses'::regclass;
-- SELECT 'a|new_tables|' || count(*) || '|row_security_on|' || count(*) FILTER (WHERE relrowsecurity) || '|policies|' || coalesce(sum((SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid)), 0) FROM pg_class c WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs');
-- SELECT 'a|new_tables_browser_rights|' || count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid));
-- SELECT 'a|new_tables_service_rights|' || count(*) || '|data_rights|' || count(*) FILTER (WHERE a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')) FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND a.grantee = 'service_role'::regrole::oid;
-- SELECT 'a|rows|courses|' || (SELECT count(*) FROM public.courses) || '|chapters|' || (SELECT count(*) FROM public.course_chapters) || '|lessons|' || (SELECT count(*) FROM public.course_lessons) || '|links|' || (SELECT count(*) FROM public.course_lesson_articles) || '|articles|' || (SELECT count(*) FROM public.articles);
-- SELECT 'a|planned_courses|' || count(*) FROM public.courses c WHERE to_jsonb(c) ->> 'kind' IS NOT NULL;
-- SELECT 'a|restore_function|' || md5(pg_get_functiondef('public.admin_recycle_restore(uuid)'::regprocedure));
-- SELECT 'a|five_browser_rights|' || count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid));
-- SELECT 'a|owner|' || c.relname || '|' || c.relowner::regrole::text || '|forced|' || c.relforcerowsecurity FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') ORDER BY 1;
-- SELECT 'a|policy|' || tablename || '|' || policyname || '|' || cmd || '|' || permissive || '|roles:' || array_to_string(roles, ',') || '|using:' || coalesce(qual, '-') || '|check:' || coalesce(with_check, '-') FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') ORDER BY 1;
-- SELECT 'a|default_rights|' || d.defaclrole::regrole::text || '|' || d.defaclobjtype::text || '|' || coalesce(d.defaclacl::text, '-') FROM pg_default_acl d WHERE d.defaclnamespace = 'public'::regnamespace ORDER BY 1;
-- SELECT 'a|depends_view|' || c.relname || '|' || v.relkind::text || '|' || v.oid::regclass::text FROM pg_class c JOIN pg_depend d ON d.refobjid = c.oid AND d.refclassid = 'pg_class'::regclass AND d.classid = 'pg_rewrite'::regclass JOIN pg_rewrite w ON w.oid = d.objid JOIN pg_class v ON v.oid = w.ev_class WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND v.oid <> c.oid GROUP BY c.relname, v.relkind, v.oid ORDER BY 1;
-- SELECT 'a|depends_function|' || c.relname || '|' || p.oid::regprocedure::text FROM pg_class c JOIN pg_proc p ON p.prorettype = c.reltype OR c.reltype = ANY (p.proargtypes::oid[]) WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') ORDER BY 1;
-- SELECT 'a|publication|' || pubname || '|' || tablename FROM pg_publication_tables WHERE schemaname = 'public' AND tablename IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') ORDER BY 1;
-- SELECT 'a|rules_not_valid|' || count(*) FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT k.convalidated;
-- SELECT 'a|special_columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND (is_identity = 'YES' OR is_generated <> 'NEVER');
-- SELECT 'a|empty_parents|chapter_course|' || (SELECT count(*) FROM public.course_chapters WHERE course_id IS NULL) || '|lesson_chapter|' || (SELECT count(*) FROM public.course_lessons WHERE chapter_id IS NULL) || '|lesson_course|' || (SELECT count(*) FROM public.course_lessons WHERE course_id IS NULL) || '|link_lesson|' || (SELECT count(*) FROM public.course_lesson_articles WHERE lesson_id IS NULL) || '|link_article|' || (SELECT count(*) FROM public.course_lesson_articles WHERE article_id IS NULL);
-- SELECT 'a|end|ok';


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
  s text;
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c60_stop: public.% does not exist', t; END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN RAISE EXCEPTION 'c60_stop: public.% already exists', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'kind';
  IF n <> 0 THEN RAISE EXCEPTION 'c60_stop: the column courses.kind already exists'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_kind_known';
  IF n <> 0 THEN RAISE EXCEPTION 'c60_stop: the check courses_kind_known already exists'; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses';
  IF n <> 12 THEN RAISE EXCEPTION 'c60_stop: % columns on courses before the change, expected 12', n; END IF;
  SELECT string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY ordinal_position) INTO s FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses';
  IF s IS DISTINCT FROM 'id:uuid:NO,title:text:NO,slug:text:NO,description:text:YES,level:text:YES,status:text:YES,is_featured:bool:YES,show_on_sites:_text:YES,canonical_owner:text:YES,platform:text:YES,created_at:timestamptz:YES,updated_at:timestamptz:YES' THEN
    RAISE EXCEPTION 'c60_stop: the columns of courses are not the expected twelve';
  END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass;
  IF n <> 2 THEN RAISE EXCEPTION 'c60_stop: % constraints on courses before the change, expected 2', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND NOT g.tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'c60_stop: % triggers on the five tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND c.relrowsecurity;
  IF n <> 5 THEN RAISE EXCEPTION 'c60_stop: row level security is on for % of the five tables, expected 5', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles') AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid));
  IF n <> 0 THEN RAISE EXCEPTION 'c60_stop: a browser role holds % rights on the five tables', n; END IF;
  IF md5(pg_get_functiondef('public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM 'ce2372c4d0e2091acc39b9afc4bf73f9' THEN
    RAISE EXCEPTION 'c60_stop: the recycle bin restore function is not the one this change was designed against';
  END IF;
  CREATE TEMP TABLE c60_before ON COMMIT DROP AS
    SELECT (SELECT count(*) FROM public.courses) AS courses,
           (SELECT coalesce(sum(hashtext(to_jsonb(c)::text)::bigint), 0) FROM public.courses c) AS courses_hash,
           (SELECT count(*) FROM public.course_chapters) AS chapters,
           (SELECT count(*) FROM public.course_lessons) AS lessons,
           (SELECT count(*) FROM public.course_lesson_articles) AS links,
           (SELECT count(*) FROM public.articles) AS articles;
END $$;

ALTER TABLE public.courses
  ADD COLUMN kind text,
  ADD CONSTRAINT courses_kind_known CHECK (kind IS NULL OR kind = 'planned');

CREATE TABLE public.course_designs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id   uuid        NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  version     integer     NOT NULL CHECK (version BETWEEN 1 AND 500),
  state       text        NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'approved', 'replaced')),
  design      jsonb       NOT NULL CHECK (jsonb_typeof(design) = 'object' AND octet_length(design::text) <= 500000),
  approved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, version),
  CHECK ((state = 'draft') = (approved_at IS NULL))
);
CREATE UNIQUE INDEX course_designs_one_approved ON public.course_designs (course_id) WHERE state = 'approved';

CREATE TABLE public.content_sources (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title      text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 500),
  publisher  text        CHECK (publisher IS NULL OR char_length(publisher) <= 300),
  address    text        CHECK (address IS NULL OR (address ~ '^https://' AND char_length(address) <= 2000)),
  read_on    date        NOT NULL,
  passage    text        CHECK (passage IS NULL OR char_length(passage) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.content_source_uses (
  source_id  uuid NOT NULL REFERENCES public.content_sources(id) ON DELETE RESTRICT,
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE RESTRICT,
  used_for   text CHECK (used_for IS NULL OR char_length(used_for) <= 1000),
  PRIMARY KEY (source_id, article_id)
);
CREATE INDEX content_source_uses_article ON public.content_source_uses (article_id);

CREATE TABLE public.media_items (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text        NOT NULL CHECK (kind IN ('lesson-video', 'short', 'documentary', 'news-video', 'episode')),
  made_from       uuid        REFERENCES public.articles(id) ON DELETE RESTRICT,
  made_from_stamp timestamptz,
  state           text        NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'made', 'approved', 'published', 'withdrawn')),
  file_key        text        CHECK (file_key IS NULL OR char_length(file_key) <= 500),
  public_address  text        CHECK (public_address IS NULL OR (public_address ~ '^https://' AND char_length(public_address) <= 2000)),
  seconds         integer     CHECK (seconds IS NULL OR seconds BETWEEN 1 AND 14400),
  transcript      text        CHECK (transcript IS NULL OR char_length(transcript) <= 200000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (state <> 'published' OR public_address IS NOT NULL)
);
CREATE INDEX media_items_made_from ON public.media_items (made_from);

CREATE TABLE public.content_family_links (
  family_id uuid        NOT NULL,
  item_kind text        NOT NULL CHECK (item_kind IN ('course', 'article', 'media')),
  item_id   uuid        NOT NULL,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, item_kind, item_id)
);
CREATE INDEX content_family_links_item ON public.content_family_links (item_kind, item_id);

CREATE TABLE public.production_jobs (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text        NOT NULL CHECK (kind ~ '^[a-z][a-z-]{0,39}$'),
  state        text        NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'waiting-review', 'done', 'failed', 'cancelled')),
  subject_kind text        NOT NULL CHECK (subject_kind IN ('course', 'article', 'media')),
  subject_id   uuid        NOT NULL,
  steps        jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(steps) = 'array' AND octet_length(steps::text) <= 200000),
  cost_micros  bigint      NOT NULL DEFAULT 0 CHECK (cost_micros >= 0),
  error_code   text        CHECK (error_code IS NULL OR error_code ~ '^[A-Za-z0-9_.-]{1,60}$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  CHECK ((state IN ('done', 'failed', 'cancelled')) = (finished_at IS NOT NULL))
);
CREATE INDEX production_jobs_state_created ON public.production_jobs (state, created_at);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

DO $$
DECLARE
  n integer;
  h bigint;
  t text;
  b record;
BEGIN
  SELECT * INTO b FROM c60_before;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses';
  IF n <> 13 THEN RAISE EXCEPTION 'c60_check_failed: % columns on courses, expected 13', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'kind' AND data_type = 'text' AND is_nullable = 'YES' AND column_default IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'c60_check_failed: the new column is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass AND conname = 'courses_kind_known' AND contype = 'c' AND convalidated;
  IF n <> 1 THEN RAISE EXCEPTION 'c60_check_failed: the check courses_kind_known is missing'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.courses'::regclass;
  IF n <> 3 THEN RAISE EXCEPTION 'c60_check_failed: % constraints on courses, expected 3', n; END IF;
  SELECT count(*), coalesce(sum(hashtext((to_jsonb(c) - 'kind')::text)::bigint), 0) INTO n, h FROM public.courses c;
  IF n <> b.courses OR h <> b.courses_hash THEN RAISE EXCEPTION 'c60_check_failed: courses rows % (before %), a row changed', n, b.courses; END IF;
  SELECT count(*) INTO n FROM public.courses WHERE kind IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'c60_check_failed: % courses already hold a kind', n; END IF;
  IF (SELECT count(*) FROM public.course_chapters) <> b.chapters OR (SELECT count(*) FROM public.course_lessons) <> b.lessons
     OR (SELECT count(*) FROM public.course_lesson_articles) <> b.links OR (SELECT count(*) FROM public.articles) <> b.articles THEN
    RAISE EXCEPTION 'c60_check_failed: a row count of the other four tables changed';
  END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND c.relrowsecurity;
  IF n <> 6 THEN RAISE EXCEPTION 'c60_check_failed: % of the six new tables exist with row level security on, expected 6', n; END IF;
  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs');
  IF n <> 0 THEN RAISE EXCEPTION 'c60_check_failed: % policies on the new tables, expected 0', n; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid));
  IF n <> 0 THEN RAISE EXCEPTION 'c60_check_failed: a browser role holds % rights on the new tables', n; END IF;
  FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP
    IF has_table_privilege('anon', 'public.' || t, 'SELECT') OR has_table_privilege('authenticated', 'public.' || t, 'SELECT')
       OR has_table_privilege('anon', 'public.' || t, 'INSERT') OR has_table_privilege('authenticated', 'public.' || t, 'INSERT')
       OR has_table_privilege('anon', 'public.' || t, 'UPDATE') OR has_table_privilege('authenticated', 'public.' || t, 'UPDATE')
       OR has_table_privilege('anon', 'public.' || t, 'DELETE') OR has_table_privilege('authenticated', 'public.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'c60_check_failed: a browser role can read or change public.%', t;
    END IF;
    IF NOT (has_table_privilege('service_role', 'public.' || t, 'SELECT') AND has_table_privilege('service_role', 'public.' || t, 'INSERT')
       AND has_table_privilege('service_role', 'public.' || t, 'UPDATE') AND has_table_privilege('service_role', 'public.' || t, 'DELETE')) THEN
      RAISE EXCEPTION 'c60_check_failed: service_role lacks a data right on public.%', t;
    END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION 'c60_check_failed: public.% is not empty', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs') AND a.grantee = 'service_role'::regrole::oid;
  IF n <> 24 THEN RAISE EXCEPTION 'c60_check_failed: service_role holds % rights on the new tables, expected 24', n; END IF;
  IF md5(pg_get_functiondef('public.admin_recycle_restore(uuid)'::regprocedure)) IS DISTINCT FROM 'ce2372c4d0e2091acc39b9afc4bf73f9' THEN
    RAISE EXCEPTION 'c60_check_failed: the recycle bin restore function changed';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (owner decision only; after the code is rolled back)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- DO $$ DECLARE t text; n integer; BEGIN FOREACH t IN ARRAY ARRAY['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs'] LOOP IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'c60_undo_stop: public.% does not exist', t; END IF; EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n; IF n <> 0 THEN RAISE EXCEPTION 'c60_undo_stop: public.% holds % rows - a record is never dropped by an undo', t, n; END IF; END LOOP; SELECT count(*) INTO n FROM public.courses WHERE kind IS NOT NULL; IF n <> 0 THEN RAISE EXCEPTION 'c60_undo_stop: % courses are planned', n; END IF; END $$;
-- DROP TABLE public.content_source_uses, public.course_designs, public.media_items, public.content_family_links, public.production_jobs, public.content_sources;
-- ALTER TABLE public.courses DROP CONSTRAINT courses_kind_known, DROP COLUMN kind;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
