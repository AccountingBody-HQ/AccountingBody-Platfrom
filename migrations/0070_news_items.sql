-- ============================================================================
-- 0070_news_items.sql
-- Date: 28 Dec 2026 (the News desk, release D1b)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- What changes: one new, empty table, news_items, with the rules of a news
-- item that must hold whatever a tool does:
--   1. It starts as a draft, and only the site's server reads or writes it.
--   2. It is published only when its facts were checked and a person signed
--      THIS text, and said whether an interest in the story is held.
--   3. Once published, its address, kind and day stand; its text or state
--      changes only together with a correction that says what changed; a
--      correction stays; the item is withdrawn, never deleted.
-- No other table changes, and no row of any table changes.
--
-- What it keeps of persons: the name of the person who signed (never shown)
-- and, in the text, persons named with their public role.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the table
-- and its function go. It stops while an item was ever published.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.news_items') IS NOT NULL OR to_regprocedure('public.news_items_guard()') IS NOT NULL THEN
    RAISE EXCEPTION 'c70_stop: the table or its function already exists (already applied)';
  END IF;
  CREATE TEMP TABLE c70_before ON COMMIT DROP AS SELECT (SELECT count(*) FROM public.articles) AS articles, (SELECT count(*) FROM public.content_sources) AS sources;
END $$;

CREATE TABLE public.news_items (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text        NOT NULL UNIQUE,
  kind           text        NOT NULL,
  status         text        NOT NULL DEFAULT 'draft',
  title          text        NOT NULL,
  summary        text        NOT NULL,
  key_terms      text[]      NOT NULL DEFAULT '{}',
  sections       jsonb       NOT NULL,
  sources        jsonb       NOT NULL,
  happened_on    date        NOT NULL,
  subject        text        NOT NULL,
  show_on_sites  text[]      NOT NULL DEFAULT '{ab}',
  text_mark      text        NOT NULL DEFAULT '',
  corrections    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  interest       text,
  brief          jsonb       NOT NULL,
  prompt_id      text        NOT NULL,
  prompt_version text        NOT NULL,
  model          text        NOT NULL,
  quality_score  integer     NOT NULL,
  facts_check    jsonb,
  checked_at     timestamptz,
  checked_mark   text,
  signed_by      text,
  signed_at      timestamptz,
  signed_mark    text,
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT news_items_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 90 AND slug <> 'corrections'),
  CONSTRAINT news_items_kind CHECK (kind IN ('analysis', 'brief')),
  CONSTRAINT news_items_status CHECK (status IN ('draft', 'published', 'withdrawn')),
  CONSTRAINT news_items_texts CHECK (char_length(title) BETWEEN 3 AND 110 AND title = btrim(title) AND char_length(summary) BETWEEN 20 AND 400 AND char_length(subject) BETWEEN 1 AND 60),
  CONSTRAINT news_items_terms CHECK (coalesce(array_ndims(key_terms), 1) = 1 AND cardinality(key_terms) <= 12),
  CONSTRAINT news_items_sites CHECK (cardinality(show_on_sites) >= 1 AND show_on_sites <@ ARRAY['ab', 'et']::text[]),
  CONSTRAINT news_items_sections CHECK (jsonb_typeof(sections) = 'array' AND jsonb_array_length(sections) BETWEEN 1 AND 12 AND octet_length(sections::text) <= 200000),
  CONSTRAINT news_items_sources CHECK (jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) BETWEEN 1 AND 12 AND octet_length(sources::text) <= 40000),
  CONSTRAINT news_items_corrections CHECK (jsonb_typeof(corrections) = 'array' AND jsonb_array_length(corrections) <= 50 AND octet_length(corrections::text) <= 60000),
  CONSTRAINT news_items_brief CHECK (jsonb_typeof(brief) = 'object' AND octet_length(brief::text) <= 400000),
  CONSTRAINT news_items_check CHECK ((facts_check IS NULL) = (checked_at IS NULL) AND (facts_check IS NULL OR octet_length(facts_check::text) <= 200000)),
  CONSTRAINT news_items_signed CHECK ((signed_by IS NULL) = (signed_at IS NULL) AND (signed_by IS NULL OR char_length(btrim(signed_by)) BETWEEN 2 AND 120)),
  CONSTRAINT news_items_interest CHECK (interest IS NULL OR (char_length(btrim(interest)) BETWEEN 2 AND 400)),
  CONSTRAINT news_items_published CHECK (status <> 'published' OR (published_at IS NOT NULL AND signed_mark = text_mark AND signed_mark IS NOT NULL AND interest IS NOT NULL))
);
CREATE INDEX news_items_public ON public.news_items (published_at DESC) WHERE status = 'published';

CREATE FUNCTION public.news_items_guard() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_before integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.published_at IS NOT NULL THEN RAISE EXCEPTION 'an item that was published is withdrawn, never deleted' USING ERRCODE = 'NW001'; END IF;
    RETURN OLD;
  END IF;
  -- The mark of the text a visitor reads: whatever is checked or signed is checked or signed for THIS text.
  NEW.text_mark := md5(jsonb_build_array(NEW.kind, NEW.title, NEW.summary, NEW.sections, NEW.sources, NEW.happened_on)::text);
  NEW.updated_at := now();
  -- A check and a signature are of the text as it stands in that same write.
  IF NEW.checked_at IS NULL THEN NEW.checked_mark := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.checked_at IS DISTINCT FROM OLD.checked_at THEN NEW.checked_mark := NEW.text_mark;
  ELSE NEW.checked_mark := OLD.checked_mark; END IF;
  IF NEW.signed_at IS NULL THEN NEW.signed_mark := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.signed_at IS DISTINCT FROM OLD.signed_at THEN NEW.signed_mark := NEW.text_mark;
  ELSE NEW.signed_mark := OLD.signed_mark; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.published_at IS NOT NULL OR jsonb_array_length(NEW.corrections) <> 0 THEN RAISE EXCEPTION 'a news item starts as a draft' USING ERRCODE = 'NW002'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.status = 'published' AND OLD.status = 'draft' THEN
    IF NEW.checked_mark IS DISTINCT FROM NEW.text_mark THEN RAISE EXCEPTION 'the facts of this text were not checked' USING ERRCODE = 'NW003'; END IF;
    NEW.published_at := now();
  END IF;
  IF OLD.published_at IS NULL THEN
    IF NEW.status = 'withdrawn' THEN RAISE EXCEPTION 'a draft is deleted, not withdrawn' USING ERRCODE = 'NW002'; END IF;
    RETURN NEW;
  END IF;
  -- From here on: the item has been published once.
  IF NEW.status = 'draft' OR NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.slug <> OLD.slug OR NEW.kind <> OLD.kind THEN
    RAISE EXCEPTION 'the address, the kind and the day of a published item stand' USING ERRCODE = 'NW004';
  END IF;
  v_before := jsonb_array_length(OLD.corrections);
  IF jsonb_array_length(NEW.corrections) NOT IN (v_before, v_before + 1)
     OR EXISTS (SELECT 1 FROM generate_series(0, v_before - 1) i WHERE NEW.corrections -> i IS DISTINCT FROM OLD.corrections -> i) THEN
    RAISE EXCEPTION 'a correction that was published stays' USING ERRCODE = 'NW005';
  END IF;
  IF (NEW.text_mark IS DISTINCT FROM OLD.text_mark OR NEW.status IS DISTINCT FROM OLD.status) AND jsonb_array_length(NEW.corrections) = v_before THEN
    RAISE EXCEPTION 'a published item changes only with a correction that says what changed' USING ERRCODE = 'NW006';
  END IF;
  RETURN NEW;
END;
$fn$;
CREATE TRIGGER news_items_guard BEFORE INSERT OR UPDATE OR DELETE ON public.news_items FOR EACH ROW EXECUTE FUNCTION public.news_items_guard();

ALTER TABLE public.news_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.news_items FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.news_items FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.news_items TO service_role;
REVOKE ALL ON FUNCTION public.news_items_guard() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  n integer;
  s text;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'news_items';
  IF n <> 29 THEN RAISE EXCEPTION 'c70_check_failed: % columns, expected 29', n; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = 'public.news_items'::regclass AND contype = 'c' AND convalidated;
  IF n <> 14 THEN RAISE EXCEPTION 'c70_check_failed: % rules, expected 14', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.news_items'::regclass AND NOT tgisinternal AND tgenabled = 'O';
  IF n <> 1 THEN RAISE EXCEPTION 'c70_check_failed: the trigger is not as designed'; END IF;
  SELECT count(*) INTO n FROM pg_proc WHERE oid = 'public.news_items_guard()'::regprocedure AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'] AND md5(prosrc) = 'db1b00b4587be8de5d22d0069750c8cc';
  IF n <> 1 THEN RAISE EXCEPTION 'c70_check_failed: the function is not as designed'; END IF;
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO s FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.news_items'::regclass AND a.grantee = 'service_role'::regrole::oid;
  IF s IS DISTINCT FROM 'DELETE,INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'c70_check_failed: the rights of the server are %', s; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.news_items'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.news_items'::regclass) OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'news_items') THEN
    RAISE EXCEPTION 'c70_check_failed: a browser role can reach the table';
  END IF;
  IF (SELECT (b.articles, b.sources) IS DISTINCT FROM ((SELECT count(*) FROM public.articles), (SELECT count(*) FROM public.content_sources)) FROM c70_before b) OR EXISTS (SELECT 1 FROM public.news_items) THEN
    RAISE EXCEPTION 'c70_check_failed: a row count changed';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
