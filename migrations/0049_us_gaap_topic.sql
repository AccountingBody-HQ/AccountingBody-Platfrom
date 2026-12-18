-- ============================================================================
-- 0049_us_gaap_topic.sql
-- Date: 18 Dec 2026 (TP-3; owner decisions D618, D619, D621, D622)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved TP-3 database step, after a fresh backup and BEFORE the
-- TP-3 release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when the new topic already exists
-- or when any of the rows below no longer holds the topics it expects.
--
-- Why: three study notes are written under US GAAP, not IFRS. 0048 placed them
-- on IFRS topics, so the new public exam-paper pages (TP-3) would list them
-- under IFRS papers. They move to a new topic that sits only on the US CPA FAR
-- paper (hidden until US-specific notes exist, D619).
--
-- What changes:
--  1. public.study_topics: 1 NEW row (158 -> 159): us-gaap-financial-reporting
--     "US GAAP: financial reporting" under financial-accounting.
--  2. public.articles: 3 published notes get it as their ONLY topic
--     (each currently has exactly one IFRS topic, checked first):
--       3a58e432-ca6c-4df7-af59-7ebb9aa5e887  revenue-from-contracts
--       e49266d8-f861-412c-9b24-abb2d71b04eb  leases
--       f56ed3ef-6990-4213-a7ba-8d07e0b67c70  accounting-principles-and-concepts
--  3. public.qualification_papers: us-cpa-far gets it as its first topic
--     (it stays hidden).
--  Only those columns change; updated_at and every other column keep their
--  values. No address, no other row, table, policy, grant or trigger changes.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|topics|' || count(*) || '|us_gaap|' || count(*) FILTER (WHERE slug = 'us-gaap-financial-reporting') FROM public.study_topics;
-- SELECT 'a|note|' || left(id::text, 8) || '|' || status || '|' || array_to_string(topics, ',') FROM public.articles WHERE id IN ('3a58e432-ca6c-4df7-af59-7ebb9aa5e887', 'e49266d8-f861-412c-9b24-abb2d71b04eb', 'f56ed3ef-6990-4213-a7ba-8d07e0b67c70') ORDER BY id;
-- SELECT 'a|far|' || shown || '|' || array_to_string(topics, ',') FROM public.qualification_papers WHERE slug = 'us-cpa-far';
-- SELECT 'a|papers_shown|' || count(*) FILTER (WHERE shown) || '|tagged_notes|' || (SELECT count(*) FROM public.articles WHERE topics <> '{}') FROM public.qualification_papers;
-- SELECT 'a|updated_at|' || md5(string_agg(id::text || updated_at::text, ',' ORDER BY id)) FROM public.articles WHERE status = 'published';


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.study_topics WHERE slug = 'us-gaap-financial-reporting';
  IF n <> 0 THEN RAISE EXCEPTION 'tp3_stop: the new topic already exists'; END IF;
  SELECT count(*) INTO n FROM public.study_subjects WHERE slug = 'financial-accounting' AND kind = 'subject';
  IF n <> 1 THEN RAISE EXCEPTION 'tp3_stop: subject financial-accounting missing'; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid IN ('public.articles'::regclass, 'public.qualification_papers'::regclass) AND NOT tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'tp3_stop: % triggers on articles/qualification_papers, expected 0', n; END IF;
  SELECT count(*) INTO n FROM public.articles WHERE status = 'published' AND (
       (id = '3a58e432-ca6c-4df7-af59-7ebb9aa5e887' AND topics = '{revenue-from-contracts}')
    OR (id = 'e49266d8-f861-412c-9b24-abb2d71b04eb' AND topics = '{leases}')
    OR (id = 'f56ed3ef-6990-4213-a7ba-8d07e0b67c70' AND topics = '{accounting-principles-and-concepts}'));
  IF n <> 3 THEN RAISE EXCEPTION 'tp3_stop: % of the 3 notes are published with the expected topics, expected 3', n; END IF;
  SELECT count(*) INTO n FROM public.qualification_papers
   WHERE slug = 'us-cpa-far' AND NOT shown AND topics = '{us-gaap-for-state-and-local-government,not-for-profit-accounting}';
  IF n <> 1 THEN RAISE EXCEPTION 'tp3_stop: us-cpa-far is not hidden with the expected topics'; END IF;
END $$;

INSERT INTO public.study_topics (slug, subject_slug, name, sort_order, shown) VALUES
  ('us-gaap-financial-reporting', 'financial-accounting', 'US GAAP: financial reporting', 37, true);

UPDATE public.articles SET topics = '{us-gaap-financial-reporting}'
 WHERE id IN ('3a58e432-ca6c-4df7-af59-7ebb9aa5e887', 'e49266d8-f861-412c-9b24-abb2d71b04eb', 'f56ed3ef-6990-4213-a7ba-8d07e0b67c70')
   AND status = 'published';

UPDATE public.qualification_papers SET topics = '{us-gaap-financial-reporting,us-gaap-for-state-and-local-government,not-for-profit-accounting}'
 WHERE slug = 'us-cpa-far' AND NOT shown;

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.articles WHERE topics @> '{us-gaap-financial-reporting}';
  IF n <> 3 THEN RAISE EXCEPTION 'tp3_check_failed: % notes carry the new topic, expected 3', n; END IF;
  SELECT count(*) INTO n FROM public.qualification_papers WHERE topics @> '{us-gaap-financial-reporting}';
  IF n <> 1 THEN RAISE EXCEPTION 'tp3_check_failed: % papers carry the new topic, expected 1', n; END IF;
  SELECT count(*) INTO n FROM public.qualification_papers WHERE shown AND topics @> '{us-gaap-financial-reporting}';
  IF n <> 0 THEN RAISE EXCEPTION 'tp3_check_failed: a shown paper carries the new topic'; END IF;
END $$;

SELECT 'b|topic|us-gaap-financial-reporting|notes|3|far|1';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- UPDATE public.articles SET topics = '{revenue-from-contracts}' WHERE id = '3a58e432-ca6c-4df7-af59-7ebb9aa5e887' AND topics = '{us-gaap-financial-reporting}';
-- UPDATE public.articles SET topics = '{leases}' WHERE id = 'e49266d8-f861-412c-9b24-abb2d71b04eb' AND topics = '{us-gaap-financial-reporting}';
-- UPDATE public.articles SET topics = '{accounting-principles-and-concepts}' WHERE id = 'f56ed3ef-6990-4213-a7ba-8d07e0b67c70' AND topics = '{us-gaap-financial-reporting}';
-- UPDATE public.qualification_papers SET topics = array_remove(topics, 'us-gaap-financial-reporting') WHERE slug = 'us-cpa-far';
-- DELETE FROM public.study_topics WHERE slug = 'us-gaap-financial-reporting' AND NOT EXISTS (SELECT 1 FROM public.articles WHERE topics @> '{us-gaap-financial-reporting}') AND NOT EXISTS (SELECT 1 FROM public.question_sets WHERE topics @> '{us-gaap-financial-reporting}');
-- COMMIT;
