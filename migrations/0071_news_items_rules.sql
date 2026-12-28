-- ============================================================================
-- 0071_news_items_rules.sql
-- Date: 28 Dec 2026 (the News desk, release D1c)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- database step of its release, after a fresh backup and BEFORE the release
-- (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when it has already run.
--
-- What changes: the rules of the table news_items (migration 0070), before
-- any item exists. No other table changes, and no row of any table changes.
--   1. A corrected text needs a check of its facts of its own, as the first
--      text did, and so does an item that is published again.
--   2. A check that found something wrong does not open the way to visitors.
--   3. A correction gives its day and says what changed, in words.
--   4. A draft carries no day of publishing and no correction.
--   5. What visitors are told of an interest, the sites an item stands on and
--      the name of the person who signed change only with a correction.
--   6. A full list of corrections never stands in the way of a withdrawal.
--
-- Undo (Part C, kept in ab-control, never run without the owner): the rules of
-- migration 0070 come back. It stops while an item was ever published.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE oid = to_regprocedure('public.news_items_guard()') AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'] AND md5(prosrc) = 'db1b00b4587be8de5d22d0069750c8cc';
  IF n <> 1 THEN RAISE EXCEPTION 'c71_stop: the function is not as expected'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = to_regclass('public.news_items') AND conname = 'news_items_corrections' AND convalidated AND pg_get_constraintdef(oid) LIKE '%<= 50)%';
  IF n <> 1 THEN RAISE EXCEPTION 'c71_stop: the rule of the corrections is not as expected'; END IF;
  IF EXISTS (SELECT 1 FROM public.news_items WHERE published_at IS NOT NULL) THEN RAISE EXCEPTION 'c71_stop: an item was published already'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.news_items_guard() RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_before integer;
  v_added  jsonb;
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
  -- A text goes before visitors (published, published again, or corrected) only with a check of THIS text that found nothing wrong.
  IF NEW.status = 'published' AND (OLD.status <> 'published' OR NEW.text_mark IS DISTINCT FROM OLD.text_mark) THEN
    IF NEW.checked_mark IS DISTINCT FROM NEW.text_mark THEN RAISE EXCEPTION 'the facts of this text were not checked' USING ERRCODE = 'NW003'; END IF;
    IF jsonb_typeof(NEW.facts_check -> 'statements') IS DISTINCT FROM 'array' OR NEW.facts_check -> 'statements' = '[]'::jsonb
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.facts_check -> 'statements') s WHERE coalesce(s ->> 'verdict', '') NOT IN ('supported', 'no-source', 'calculation-right')) THEN
      RAISE EXCEPTION 'the check of the facts found something wrong, or found nothing to read' USING ERRCODE = 'NW007';
    END IF;
  END IF;
  IF OLD.published_at IS NULL THEN
    IF NEW.status = 'withdrawn' THEN RAISE EXCEPTION 'a draft is deleted, not withdrawn' USING ERRCODE = 'NW002'; END IF;
    -- The day comes from publishing alone, and a draft has nothing to correct.
    IF NEW.published_at IS NOT NULL OR jsonb_array_length(NEW.corrections) <> 0 THEN RAISE EXCEPTION 'a draft has no day of publishing and no correction' USING ERRCODE = 'NW002'; END IF;
    IF NEW.status = 'published' THEN NEW.published_at := now(); END IF;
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
  IF jsonb_array_length(NEW.corrections) > v_before THEN
    -- A correction says its day and what changed, in words.
    v_added := NEW.corrections -> v_before;
    IF jsonb_typeof(v_added) IS DISTINCT FROM 'object' OR jsonb_typeof(v_added -> 'text') IS DISTINCT FROM 'string' OR jsonb_typeof(v_added -> 'on') IS DISTINCT FROM 'string'
       OR char_length(btrim(v_added ->> 'text')) NOT BETWEEN 10 AND 500 OR v_added ->> 'on' <> to_char(now() AT TIME ZONE 'Europe/London', 'YYYY-MM-DD') THEN
      RAISE EXCEPTION 'a correction gives its day and says what changed' USING ERRCODE = 'NW008';
    END IF;
    -- The last place of a full list is kept for a withdrawal.
    IF v_before >= 50 AND NEW.status <> 'withdrawn' THEN RAISE EXCEPTION 'fifty corrections: the item can only be withdrawn' USING ERRCODE = 'NW009'; END IF;
  ELSIF NEW.text_mark IS DISTINCT FROM OLD.text_mark OR NEW.status IS DISTINCT FROM OLD.status OR NEW.interest IS DISTINCT FROM OLD.interest
     OR NEW.show_on_sites IS DISTINCT FROM OLD.show_on_sites OR NEW.signed_by IS DISTINCT FROM OLD.signed_by THEN
    RAISE EXCEPTION 'a published item changes only with a correction that says what changed' USING ERRCODE = 'NW006';
  END IF;
  -- A new name is a new signature, never a swap of the name under the old one.
  IF NEW.signed_by IS DISTINCT FROM OLD.signed_by AND NEW.signed_at IS NOT DISTINCT FROM OLD.signed_at THEN
    RAISE EXCEPTION 'the name under a signature stands' USING ERRCODE = 'NW006';
  END IF;
  RETURN NEW;
END;
$fn$;

ALTER TABLE public.news_items DROP CONSTRAINT news_items_corrections;
ALTER TABLE public.news_items ADD CONSTRAINT news_items_corrections CHECK (jsonb_typeof(corrections) = 'array' AND jsonb_array_length(corrections) <= 51 AND octet_length(corrections::text) <= 130000);

DO $$
DECLARE
  n integer;
  s text;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE oid = to_regprocedure('public.news_items_guard()') AND NOT prosecdef AND proconfig = ARRAY['search_path=public, pg_temp'] AND md5(prosrc) = '12c663e470ed7b98f6d7a7f9d787ea82';
  IF n <> 1 THEN RAISE EXCEPTION 'c71_check_failed: the function is not as expected'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conrelid = to_regclass('public.news_items') AND conname = 'news_items_corrections' AND convalidated AND pg_get_constraintdef(oid) LIKE '%<= 51)%';
  IF n <> 1 THEN RAISE EXCEPTION 'c71_check_failed: the rule of the corrections is not as expected'; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid = 'public.news_items'::regclass AND NOT tgisinternal AND tgenabled = 'O';
  IF n <> 1 THEN RAISE EXCEPTION 'c71_check_failed: the trigger is not as designed'; END IF;
  SELECT string_agg(a.privilege_type, ',' ORDER BY a.privilege_type) INTO s FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.news_items'::regclass AND a.grantee = 'service_role'::regrole::oid;
  IF s IS DISTINCT FROM 'DELETE,INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'c71_check_failed: the rights of the server are %', s; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.news_items'::regclass AND a.grantee IN ('anon'::regrole::oid, 'authenticated'::regrole::oid, 0);
  IF n <> 0 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.news_items'::regclass) THEN RAISE EXCEPTION 'c71_check_failed: a browser role can reach the table'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
