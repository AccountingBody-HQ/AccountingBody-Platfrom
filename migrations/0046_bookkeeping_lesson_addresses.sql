-- ============================================================================
-- 0046_bookkeeping_lesson_addresses.sql
-- Date: 16 Dec 2026 (W3-5b; owner decisions D570 (4), D571, D575)
--
-- NOT APPLIED when this file was committed. It was run ONCE (Part B) by the
-- owner-approved W3-5b database step, after a fresh backup, after the W3-5b
-- commit and BEFORE that commit was pushed (D576), so that no preview build
-- could keep the old lesson data under the new cache keys. Applied
-- 16 Dec 2026, 23:09 UTC. The outcome is recorded in ab-control. Do not run it again: Part B stops itself
-- when the lessons no longer have their old addresses.
--
-- Why: the 18 lessons of the course "Bookkeeping Essentials: Recording
-- Financial Transactions" still have the addresses they were first saved with,
-- test-3-ch1-l1 ... test-3-ch18-l1 (the course address itself was fixed in
-- M-98). Every other course uses the house pattern <course-address>-chN-lM.
-- This step gives the 18 lessons that pattern:
--   test-3-chN-l1 -> bookkeeping-essentials-recording-financial-transactions-chN-l1
-- The W3-5b release forwards every old address permanently (308) to its new
-- one (lib/course-display.ts movedLessonSlug), keeps visitors' saved progress
-- under the old addresses, and reads the course pages under new cache keys,
-- so nothing read before this step is served after it.
--
-- What changes: ONLY the slug of those 18 rows of public.course_lessons. No
-- other value, row, table, policy, grant or trigger is changed.
--
-- Order (as run, D576): fresh backup -> commit -> Part A (read-only) ->
-- Part B once -> Part A again (read-only) -> push, pull request, merge.
-- Undo: Part C, only with the owner's approval and only together with a
-- rollback of the W3-5b release.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A - read-only check (run as: BEGIN READ ONLY; ... ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|course|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') FROM public.courses WHERE slug = 'bookkeeping-essentials-recording-financial-transactions';
-- SELECT 'a|lessons|' || count(*) FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE c.slug = 'bookkeeping-essentials-recording-financial-transactions';
-- SELECT 'a|old_addresses|' || count(*) FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE c.slug = 'bookkeeping-essentials-recording-financial-transactions' AND l.slug IN (SELECT 'test-3-ch' || g || '-l1' FROM generate_series(1, 18) g);
-- SELECT 'a|new_addresses|' || count(*) FROM public.course_lessons l JOIN public.courses c ON c.id = l.course_id WHERE c.slug = 'bookkeeping-essentials-recording-financial-transactions' AND l.slug IN (SELECT 'bookkeeping-essentials-recording-financial-transactions-ch' || g || '-l1' FROM generate_series(1, 18) g);
-- SELECT 'a|new_addresses_anywhere|' || count(*) FROM public.course_lessons WHERE slug IN (SELECT 'bookkeeping-essentials-recording-financial-transactions-ch' || g || '-l1' FROM generate_series(1, 18) g);
-- SELECT 'a|test3_anywhere|' || count(*) FROM public.course_lessons WHERE slug LIKE 'test-3-%';
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.course_lessons'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B - the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  c_id     public.courses.id%TYPE;
  n_course integer;
  n_all    integer;
  n_old    integer;
  n_new    integer;
  n_moved  integer;
BEGIN
  SELECT count(*) INTO n_course FROM public.courses
   WHERE slug = 'bookkeeping-essentials-recording-financial-transactions';
  IF n_course <> 1 THEN
    RAISE EXCEPTION 'w35b_stop: % courses with the Bookkeeping address, expected 1', n_course;
  END IF;
  SELECT id INTO c_id FROM public.courses
   WHERE slug = 'bookkeeping-essentials-recording-financial-transactions';
  SELECT count(*) INTO n_all FROM public.course_lessons WHERE course_id = c_id;
  SELECT count(*) INTO n_old FROM public.course_lessons
   WHERE course_id = c_id AND slug IN (SELECT 'test-3-ch' || g || '-l1' FROM generate_series(1, 18) g);
  SELECT count(*) INTO n_new FROM public.course_lessons
   WHERE slug IN (SELECT 'bookkeeping-essentials-recording-financial-transactions-ch' || g || '-l1' FROM generate_series(1, 18) g);
  IF n_all <> 18 OR n_old <> 18 OR n_new <> 0 THEN
    RAISE EXCEPTION 'w35b_stop: course has % lessons, % at the old addresses, % new addresses already taken; expected 18, 18 and 0', n_all, n_old, n_new;
  END IF;

  UPDATE public.course_lessons
     SET slug = 'bookkeeping-essentials-recording-financial-transactions-' || substring(slug FROM 8)
   WHERE course_id = c_id
     AND slug IN (SELECT 'test-3-ch' || g || '-l1' FROM generate_series(1, 18) g);
  GET DIAGNOSTICS n_moved = ROW_COUNT;

  SELECT count(*) INTO n_old FROM public.course_lessons
   WHERE course_id = c_id AND slug LIKE 'test-3-%';
  SELECT count(*) INTO n_new FROM public.course_lessons
   WHERE course_id = c_id AND slug IN (SELECT 'bookkeeping-essentials-recording-financial-transactions-ch' || g || '-l1' FROM generate_series(1, 18) g);
  SELECT count(*) INTO n_all FROM public.course_lessons WHERE course_id = c_id;
  IF n_moved <> 18 OR n_old <> 0 OR n_new <> 18 OR n_all <> 18 THEN
    RAISE EXCEPTION 'w35b_stop: self-check failed: moved %, old left %, new %, lessons %; expected 18, 0, 18, 18', n_moved, n_old, n_new, n_all;
  END IF;
END $$;

SELECT 'b|done|moved|18';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C - undo (owner decision only; together with a rollback of W3-5b)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- DO $$
-- DECLARE n integer;
-- BEGIN
--   UPDATE public.course_lessons l
--      SET slug = 'test-3-' || substring(l.slug FROM 57)
--     FROM public.courses c
--    WHERE c.id = l.course_id AND c.slug = 'bookkeeping-essentials-recording-financial-transactions'
--      AND l.slug IN (SELECT 'bookkeeping-essentials-recording-financial-transactions-ch' || g || '-l1' FROM generate_series(1, 18) g);
--   GET DIAGNOSTICS n = ROW_COUNT;
--   IF n <> 18 THEN RAISE EXCEPTION 'w35b_undo_stop: % lessons changed back, expected 18', n; END IF;
-- END $$;
-- COMMIT;
