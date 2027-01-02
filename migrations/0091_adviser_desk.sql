-- ============================================================================
-- 0091_adviser_desk.sql
-- Date: 1 Jan 2027 (part 3, the wave systems: release DS1, the adviser's desk;
-- the owner's decisions D1364, D1365 and D1368; the study is
-- ab-control prework/s87/part3/STUDY-ADVISER-DESK.md)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when it has already run.
--
-- Why: the adviser may check an employer's job listing and lay the check
-- beside it, and may approve a genuine one ONLY while the owner's second
-- switch is on. That switch starts OFF.
--
-- What changes:
--   1. public.adviser_door gains two columns: may_approve_jobs (OFF) and the
--      moment it was last changed. The door's own state is not touched.
--      No rule ties the two switches: the site as it stood before this release
--      must always be able to close the door. The site reads the second one
--      only while the first is on, and closing the door puts both off.
--   2. ONE new table, public.adviser_advice, empty: the written check of an
--      item (a job listing). Written once, never changed, never deleted by the
--      site. It holds no person's data: the site refuses an address or a
--      number in it.
--   3. public.adviser_acts gains one column, item_id (which listing an act was
--      about), and its list of names of acts grows from 35 to 39. The 35 names
--      stay in it, so the site as it stands keeps working.
-- No existing row changes but for the new columns' empty values. No other table.
--
-- Undo (kept in ab-control, never run without the owner): db/undo91.sql
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.adviser_advice') IS NOT NULL THEN RAISE EXCEPTION 'c91_stop: it has run already'; END IF;
  IF to_regclass('public.adviser_door') IS NULL OR to_regclass('public.adviser_acts') IS NULL THEN RAISE EXCEPTION 'c91_stop: the door''s tables are not there (0084 comes first)'; END IF;
  IF to_regclass('public.course_lesson_topics') IS NULL THEN RAISE EXCEPTION 'c91_stop: 0090 comes first'; END IF;
  IF coalesce((SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act'), '') NOT LIKE '%studio.keep%' THEN RAISE EXCEPTION 'c91_stop: 0088 comes first'; END IF;
END $$;

ALTER TABLE public.adviser_door
  ADD COLUMN may_approve_jobs boolean NOT NULL DEFAULT false,
  ADD COLUMN may_approve_changed_at timestamptz;
COMMENT ON TABLE public.adviser_door IS 'one row: whether the adviser''s door is open, and whether the adviser may approve employers'' job listings through it; both off until the owner puts them on (0084, 0091)';

CREATE TABLE public.adviser_advice (
  id      uuid        NOT NULL DEFAULT gen_random_uuid(),
  at      timestamptz NOT NULL DEFAULT now(),
  kind    text        NOT NULL CONSTRAINT adviser_advice_kind CHECK (kind IN ('job')),
  item_id uuid        NOT NULL,
  mark    text        NOT NULL CONSTRAINT adviser_advice_mark CHECK (mark ~ '^[0-9a-f]{32}$'),
  verdict text        NOT NULL CONSTRAINT adviser_advice_verdict CHECK (verdict IN ('approve', 'reject', 'ask')),
  reason  text        NOT NULL CONSTRAINT adviser_advice_reason CHECK (char_length(reason) BETWEEN 10 AND 1000),
  checked jsonb       NOT NULL CONSTRAINT adviser_advice_checked CHECK (jsonb_typeof(checked) = 'array' AND jsonb_array_length(checked) BETWEEN 1 AND 20),
  CONSTRAINT adviser_advice_pkey PRIMARY KEY (id)
);
COMMENT ON TABLE public.adviser_advice IS 'the adviser''s written check of an item, shown to the owner beside it; written once; no person''s data (0091)';
CREATE INDEX adviser_advice_item ON public.adviser_advice (kind, item_id, at DESC);
ALTER TABLE public.adviser_advice ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.adviser_advice FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.adviser_advice TO service_role;

ALTER TABLE public.adviser_acts ADD COLUMN item_id uuid;
ALTER TABLE public.adviser_acts DROP CONSTRAINT adviser_acts_act;
ALTER TABLE public.adviser_acts ADD CONSTRAINT adviser_acts_act CHECK (act IN (
  'lessons.read', 'lessons.text', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'lessons.correct',
  'assessments.read', 'assessments.text', 'assessments.start', 'assessments.again', 'assessments.prompt', 'assessments.answer',
  'quality.read', 'quality.part', 'quality.start', 'quality.prompt', 'quality.answer',
  'news.read', 'news.text', 'news.prompt', 'news.save', 'news.edit', 'news.checkprompt', 'news.checksave',
  'studio.plan', 'studio.list', 'studio.search', 'studio.lookup', 'studio.note', 'studio.news', 'studio.prompt', 'studio.check', 'studio.shelf', 'studio.keep',
  'desk.read', 'desk.listing', 'desk.advise', 'desk.approve',
  'refused'));
COMMENT ON TABLE public.adviser_acts IS 'every request the site took from the post box through the adviser''s door; no person''s data, no answer text (0084 to 0091)';

DO $$
DECLARE
  d text;
  n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_door';
  IF n <> 5 THEN RAISE EXCEPTION 'c91_check_failed: adviser_door has % columns, not 5', n; END IF;
  SELECT count(*) INTO n FROM public.adviser_door WHERE id = 1 AND may_approve_jobs = false AND may_approve_changed_at IS NULL;
  IF n <> 1 OR (SELECT count(*) FROM public.adviser_door) <> 1 THEN RAISE EXCEPTION 'c91_check_failed: the second switch does not stand as off'; END IF;
  SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint WHERE conrelid = 'public.adviser_acts'::regclass AND conname = 'adviser_acts_act' AND convalidated;
  IF d IS NULL THEN RAISE EXCEPTION 'c91_check_failed: the rule does not stand, or is not proved on the rows'; END IF;
  SELECT count(*) INTO n FROM regexp_matches(d, '''[a-z.]+''', 'g');
  IF n <> 39 THEN RAISE EXCEPTION 'c91_check_failed: the rule names % acts, not 39', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_acts';
  IF n <> 11 THEN RAISE EXCEPTION 'c91_check_failed: adviser_acts has % columns, not 11', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'adviser_advice';
  IF n <> 8 THEN RAISE EXCEPTION 'c91_check_failed: adviser_advice has % columns, not 8', n; END IF;
  IF (SELECT count(*) FROM public.adviser_advice) <> 0 THEN RAISE EXCEPTION 'c91_check_failed: adviser_advice is not empty'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.adviser_advice'::regclass) THEN RAISE EXCEPTION 'c91_check_failed: row security is off'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_advice'::regclass AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole);
  IF n <> 0 THEN RAISE EXCEPTION 'c91_check_failed: a browser role holds a right'; END IF;
  SELECT count(*) INTO n FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_advice'::regclass AND a.grantee = 'service_role'::regrole AND a.privilege_type IN ('SELECT', 'INSERT');
  IF n <> 2 OR (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = 'public.adviser_advice'::regclass AND a.grantee = 'service_role'::regrole) <> 2 THEN RAISE EXCEPTION 'c91_check_failed: the server''s rights on adviser_advice are not as designed'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
