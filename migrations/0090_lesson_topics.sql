-- ============================================================================
-- 0090_lesson_topics.sql
-- Date: 1 Jan 2027 (release ED1)
--
-- NOT APPLIED when this file was committed. It is run ONCE by the database
-- step of its release, after a fresh backup and BEFORE the release (this
-- file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: it stops itself when the table stands.
--
-- Why: the main part of a course lesson stood under one general name on its
-- page and in the book. A reader needs headings that name the topics. The
-- lessons of the first course are approved and signed, and their text must
-- not be touched, so their headings are kept beside them, not in them.
--
-- What changes: ONE new table, public.course_lesson_topics, with the topic
-- headings of the 12 lessons of the first course (53 rows). A row names the
-- lesson, the order, the first words of the block the heading stands over,
-- the heading, and whether those first words are the heading themselves.
-- A heading whose block is changed later is simply not shown.
-- No existing table, function, right or text is changed: no fingerprint of a
-- lesson, no check and no signature moves.
--
-- Undo: DROP TABLE public.course_lesson_topics; (the site of before ED1 does not read it).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.course_lesson_topics') IS NOT NULL THEN RAISE EXCEPTION 'c90_stop: it has run already'; END IF;
END $$;

CREATE TABLE public.course_lesson_topics (
  article_id uuid     NOT NULL REFERENCES public.articles (id) ON DELETE CASCADE,
  place      smallint NOT NULL CHECK (place BETWEEN 1 AND 20),
  opens      text     NOT NULL CHECK (length(opens) BETWEEN 3 AND 80),
  heading    text     NOT NULL CHECK (length(btrim(heading)) BETWEEN 3 AND 100 AND heading !~ '[<>*]'),
  lead       boolean  NOT NULL DEFAULT false,
  PRIMARY KEY (article_id, place)
);
COMMENT ON TABLE public.course_lesson_topics IS 'ED1: the topic headings of a lesson that was approved before lessons brought their own. Course material only, no personal data.';
ALTER TABLE public.course_lesson_topics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.course_lesson_topics FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.course_lesson_topics TO service_role;

DO $$
DECLARE
  wanted  integer;
  put     integer;
  lessons integer;
  astray  text;
BEGIN
  CREATE TEMP TABLE t90 (title text, place smallint, opens text, heading text, lead boolean) ON COMMIT DROP;
  INSERT INTO t90 VALUES
    ('Records every small business must keep', 1, 'Every figure in your accounts should trace back ', 'Source documents and what they prove', false),
    ('Records every small business must keep', 2, 'Records do two jobs. They let you work out the p', 'Why records are kept', false),
    ('Records every small business must keep', 3, 'The records in the last row of the table exist b', 'Separating the owner''s money from the business', false),
    ('Records every small business must keep', 4, 'In a company, money reaches the owner by one of ', 'How a company pays its owner', false),
    ('Double entry from invoice to ledger', 1, 'A ledger account is the record of one kind of it', 'Debits and credits', false),
    ('Double entry from invoice to ledger', 2, 'The accounting equation comes before double entr', 'The accounting equation', false),
    ('Double entry from invoice to ledger', 3, 'nominal ledger', 'From document to ledger entry', false),
    ('Double entry from invoice to ledger', 4, 'sales tax', 'Recording sales tax', false),
    ('Double entry from invoice to ledger', 5, '**Purchases.** Suppose Quillbrook receives a tim', 'Recording purchases and wages', false),
    ('Reconciling bank and ledger balances', 1, 'Your records have to support the profit you repo', 'Checking records against outside evidence', false),
    ('Reconciling bank and ledger balances', 2, 'Start with the bank. The **cash book** is the le', 'Reconciling the bank balance', false),
    ('Reconciling bank and ledger balances', 3, 'Almost every difference belongs to one of two gr', 'Timing differences and errors', false),
    ('Reconciling bank and ledger balances', 4, 'The same idea checks what customers owe you and ', 'Control accounts for customers and suppliers', false),
    ('Accruals, prepayments and matching', 1, 'Suppose you counted a cost on the day you happen', 'The accruals basis and matching', false),
    ('Accruals, prepayments and matching', 2, '**Costs used but not yet billed.** Go through th', 'Costs used but not yet billed', true),
    ('Accruals, prepayments and matching', 3, '**Costs paid but not yet used.** Now look at wha', 'Costs paid but not yet used', true),
    ('Accruals, prepayments and matching', 4, 'Both reverse in the next year. When the electric', 'Reversals and small amounts', false),
    ('Depreciation, inventory and doubtful debts', 1, '**Equipment and vehicles.** A van bought this ye', 'Equipment and vehicles', true),
    ('Depreciation, inventory and doubtful debts', 2, '**Unsold stock.** What you bought but have not s', 'Unsold stock', true),
    ('Depreciation, inventory and doubtful debts', 3, '**Customers who may not pay.** A credit sale was', 'Customers who may not pay', true),
    ('Depreciation, inventory and doubtful debts', 4, 'The three estimates side by side', 'What the three adjustments have in common', false),
    ('Preparing the income statement and position statement', 1, 'Start by listing every ledger account with its b', 'From trial balance to financial statements', false),
    ('Preparing the income statement and position statement', 2, 'income statement', 'The income statement', false),
    ('Preparing the income statement and position statement', 3, 'statement of financial position', 'The statement of financial position', false),
    ('Preparing the income statement and position statement', 4, 'The line that joins the two statements', 'How the two statements connect', false),
    ('Preparing the income statement and position statement', 5, 'You may meet other names. In the UK the two stat', 'Other names for the statements', false),
    ('Why profit and cash move in opposite directions', 1, 'Profit asks whether the year''s income was more t', 'Two different questions: profit and cash', false),
    ('Why profit and cash move in opposite directions', 2, '**Group 1: costs that moved no money.** Some exp', 'Group 1: costs that moved no money', true),
    ('Why profit and cash move in opposite directions', 3, '**Group 2: money tied up in trading, or released', 'Group 2: money tied up in trading, or released from it', true),
    ('Why profit and cash move in opposite directions', 4, '**Group 3: money that never passes through profi', 'Group 3: money that never passes through profit', true),
    ('Why profit and cash move in opposite directions', 5, 'Change in the bank balance = profit for the year', 'Putting the three groups together', false),
    ('Margins, liquidity and working capital days', 1, 'The measures come in three groups: what you keep', 'Three groups of measures', false),
    ('Margins, liquidity and working capital days', 2, '**What you keep of each sale.** A margin is a pr', 'What you keep of each sale', true),
    ('Margins, liquidity and working capital days', 3, '**Whether you can pay what falls due soon.** A p', 'Whether you can pay what falls due soon', true),
    ('Margins, liquidity and working capital days', 4, '**How long your money waits.** Compare a year-en', 'How long your money waits', true),
    ('Margins, liquidity and working capital days', 5, '**Which figure needs action?** Compare each one ', 'Which figure needs action?', true),
    ('Reading the accounts as an owner', 1, 'Financial accounting and management accounting s', 'Five questions, in order', false),
    ('Reading the accounts as an owner', 2, 'The last question is where most of the value lie', 'Putting an amount on each action', false),
    ('Reading the accounts as an owner', 3, 'Keep two kinds of improvement apart. Faster coll', 'Two kinds of improvement', false),
    ('Reading the accounts as an owner', 4, 'Finish by writing one line: the action, the targ', 'Recording the decision', false),
    ('Contribution, break-even and pricing decisions', 1, 'Accounts for the year and figures for a decision', 'Variable and fixed costs', false),
    ('Contribution, break-even and pricing decisions', 2, 'contribution', 'Contribution and the break-even point', false),
    ('Contribution, break-even and pricing decisions', 3, '**Judging a price.** Two questions are easily co', 'Judging a price', true),
    ('Building a budget and monthly cash forecast', 1, 'budget', 'Preparing the budget', false),
    ('Building a budget and monthly cash forecast', 2, 'The budget says whether the month should earn a ', 'Preparing the cash forecast', false),
    ('Building a budget and monthly cash forecast', 3, 'When the first month is over, put the actual fig', 'Comparing actual results with the plan', false),
    ('Deciding on the builder''s contract and funding it', 1, 'A large order can be good for profit and dangero', 'Four questions before you accept', false),
    ('Deciding on the builder''s contract and funding it', 2, '**Does it add profit?** Use contribution, and on', 'Does it add profit?', true),
    ('Deciding on the builder''s contract and funding it', 3, '**Can the bank balance carry it?** Add the contr', 'Can the bank balance carry it?', true),
    ('Deciding on the builder''s contract and funding it', 4, '**What could go wrong?** Change one assumption a', 'What could go wrong?', true),
    ('Deciding on the builder''s contract and funding it', 5, '**How will it be paid for?** Look for the money ', 'How will it be paid for?', true),
    ('Deciding on the builder''s contract and funding it', 6, '**Questions for your accountant.** You know your', 'Questions for your accountant', true),
    ('Deciding on the builder''s contract and funding it', 7, 'Signing first and arranging the money afterwards', 'Before you sign', false);
  SELECT count(*) INTO wanted FROM t90;
  -- Each heading must find its block in the lesson of that title, or nothing is done.
  SELECT string_agg(t.title || ' ' || t.place, '; ') INTO astray FROM t90 t
   WHERE (SELECT count(*) FROM public.articles a
            CROSS JOIN LATERAL jsonb_array_elements(a.content_blocks -> 'sections') s CROSS JOIN LATERAL jsonb_array_elements(s -> 'blocks') b
           WHERE a.title = t.title AND a.status IN ('lesson-draft', 'lesson') AND s ->> 'id' = 'teaching'
             AND starts_with(coalesce(b ->> 'text', b ->> 'caption', b ->> 'title', b ->> 'mistake', ''), CASE WHEN b ->> 'type' = 'definition' THEN '' ELSE t.opens END)
             AND (b ->> 'type' <> 'definition' OR b ->> 'term' = t.opens)) <> 1;
  IF astray IS NOT NULL THEN RAISE EXCEPTION 'c90_stop: no single block for: %', astray; END IF;
  INSERT INTO public.course_lesson_topics (article_id, place, opens, heading, lead)
    SELECT a.id, t.place, t.opens, t.heading, t.lead FROM t90 t JOIN public.articles a ON a.title = t.title AND a.status IN ('lesson-draft', 'lesson')
     WHERE EXISTS (SELECT 1 FROM public.course_lesson_articles la JOIN public.course_lessons l ON l.id = la.lesson_id JOIN public.courses c ON c.id = l.course_id WHERE la.article_id = a.id AND c.kind = 'planned');
  GET DIAGNOSTICS put = ROW_COUNT;
  SELECT count(DISTINCT article_id) INTO lessons FROM public.course_lesson_topics;
  IF put <> wanted OR lessons <> 12 THEN RAISE EXCEPTION 'c90_stop: % of % headings, % lessons', put, wanted, lessons; END IF;
END $$;

COMMIT;
