-- ============================================================================
-- 0035_question_set_summary_count_two.sql
-- Date: 2 Dec 2026 (owner decisions D381, D382)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved database step, after a fresh backup and before this release
-- is merged. The outcome is recorded in ab-control. Do not run it again:
-- Part B stops itself unless both sets still have their old summaries.
--
-- Why: a practice set's summary must not state how many questions the set
-- has (D381). After migration 0034, two published sets still did: AB-QZ-00182
-- ("25 exam-standard practice questions ...") and AB-QZ-00184 ("Twenty
-- exam-standard questions on petty cash ..."). The owner approved the exact
-- new wording on 2 Dec 2026 (D382): the number is removed and nothing else.
--
-- What changes: ONLY those two published sets, and ONLY two columns each:
-- excerpt is set to the approved text, and seo_description is set from it by
-- the rule the publish route uses (the excerpt itself when it is 160
-- characters or fewer, else cut at 160 characters at a word and ended with
-- "..."). Each row changes only if BOTH its old values are exactly as read on
-- 2 Dec 2026. No other column, row, table, policy or grant is changed.
-- updated_at is not touched.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> this release is merged -> the public pages catch up within
-- 1 hour.
-- Undo: Part C, only with the owner's approval.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|columns|' || count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'question_sets' AND column_name IN ('content_id', 'status', 'excerpt', 'seo_description');
-- SELECT 'a|published|' || count(*) FROM public.question_sets WHERE status = 'published';
-- SELECT 'a|targets|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') FROM public.question_sets WHERE content_id IN ('AB-QZ-00182', 'AB-QZ-00184');
-- SELECT 'a|old_values|' || count(*) FROM public.question_sets WHERE (content_id = 'AB-QZ-00182' AND excerpt = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$ AND seo_description = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in...$t$) OR (content_id = 'AB-QZ-00184' AND excerpt = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ AND seo_description = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$);
-- SELECT 'a|new_values|' || count(*) FROM public.question_sets WHERE (content_id = 'AB-QZ-00182' AND excerpt = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$ AND seo_description = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting...$t$) OR (content_id = 'AB-QZ-00184' AND excerpt = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ AND seo_description = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$);
-- SELECT 'a|summary_count|' || count(*) FROM public.question_sets WHERE status = 'published' AND excerpt ~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y';
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.question_sets'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  n_old     integer;
  n_changed integer;
  n_new     integer;
BEGIN
  SELECT count(*) INTO n_old FROM public.question_sets
   WHERE status = 'published'
     AND ((content_id = 'AB-QZ-00182' AND excerpt = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$ AND seo_description = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in...$t$)
       OR (content_id = 'AB-QZ-00184' AND excerpt = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ AND seo_description = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$));
  IF n_old <> 2 THEN
    RAISE EXCEPTION 'd382_stop: % of the two sets have their old published summaries, expected 2', n_old;
  END IF;

  UPDATE public.question_sets
     SET excerpt = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$,
         seo_description = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting...$t$
   WHERE content_id = 'AB-QZ-00182' AND status = 'published'
     AND excerpt = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$ AND seo_description = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in...$t$;
  GET DIAGNOSTICS n_changed = ROW_COUNT;
  IF n_changed <> 1 THEN
    RAISE EXCEPTION 'd382_stop: % rows changed for AB-QZ-00182, expected 1', n_changed;
  END IF;

  UPDATE public.question_sets
     SET excerpt = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$,
         seo_description = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$
   WHERE content_id = 'AB-QZ-00184' AND status = 'published'
     AND excerpt = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ AND seo_description = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$;
  GET DIAGNOSTICS n_changed = ROW_COUNT;
  IF n_changed <> 1 THEN
    RAISE EXCEPTION 'd382_stop: % rows changed for AB-QZ-00184, expected 1', n_changed;
  END IF;

  SELECT count(*) INTO n_new FROM public.question_sets
   WHERE (content_id = 'AB-QZ-00182' AND excerpt = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$ AND seo_description = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting...$t$)
      OR (content_id = 'AB-QZ-00184' AND excerpt = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ AND seo_description = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$);
  IF n_new <> 2 THEN
    RAISE EXCEPTION 'd382_check_failed: % sets have the new summaries, expected 2', n_new;
  END IF;
END $$;

SELECT 'b|changed|2|summary_count|' || count(*) FROM public.question_sets
 WHERE status = 'published' AND excerpt ~* '\y(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-(one|two|three|four|five|six|seven|eight|nine))?(-|(\s+(?!of\y|the\y)[a-z][a-z-]*){0,3}\s+)questions?\y';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval): the old values are written
-- in Part B's guards above; put each set's old excerpt and seo_description
-- back WHERE content_id matches and its values are the new ones.
-- ----------------------------------------------------------------------------
-- BEGIN;
-- UPDATE public.question_sets SET excerpt = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$, seo_description = $t$25 exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in...$t$ WHERE content_id = 'AB-QZ-00182' AND excerpt = $t$Exam-standard practice questions covering Financial Accounting concepts from the article: Base Currency Explained — What It Is and How It Works in Accounting and Finance. Tests understanding across beginner, intermediate and advanced levels.$t$;
-- UPDATE public.question_sets SET excerpt = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$, seo_description = $t$Twenty exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$ WHERE content_id = 'AB-QZ-00184' AND excerpt = $t$Exam-standard questions on petty cash: imprest top-ups, reconciliations, sales tax on vouchers, journals, fund sizing and the controls that stop misuse.$t$;
-- -- expect UPDATE 1 twice; any other count → ROLLBACK;
-- COMMIT;
