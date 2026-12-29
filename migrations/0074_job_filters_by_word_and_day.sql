-- ============================================================================
-- 0074_job_filters_by_word_and_day.sql
-- Date: 29 Dec 2026 (the filters of the job list, release WK-6)
--
-- NOT APPLIED when this file was committed. It is run ONCE (from BEGIN to
-- COMMIT) by the database step of its release, after a fresh backup and
-- BEFORE the release (this file) is merged. The outcome is recorded in
-- ab-control. Do not run it again: it stops itself when it has already run.
--
-- Why:
--   1. The filter "ACCA" also found "baccalaureate", and "CIMA" found
--      "decimal": the text was searched for the letters, not for the word.
--   2. The import stores the label ACA for "ICAEW" and "chartered
--      accountant"; the filter "ICAEW" did not look for it.
--   3. "Last 7 days" compared the day the row was made (created_at); the card
--      shows the day the job was posted (published_at). The order "Most
--      recent" did the same.
--
-- What changes: four pieces of text in each live body of
-- public.search_jobs_ranked and public.search_jobs_ranked_primary; everything
-- else of the two functions stays: inputs, output, rights, owner and comment.
-- No row changes. The app's code of the day before works with it unchanged.
--
-- It stops, changing nothing, unless both live bodies are the ones that 0073
-- left (with either kind of line ending).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $do$
DECLARE
  f record;
  v_def text;
  i integer;
  n integer := 0;
  args constant text := '(text, text, text, text, text[], text[], boolean, integer, integer, integer, text[], text[], text, integer, integer)';
  word constant text := $t$~* (''[[:<:]]'' || regexp_replace(q, ''[^[:alnum:] -]'', '''', ''g'') || ''[[:>:]]'')$t$;
  old_texts constant text[] := ARRAY[
    $t$WHERE j.title ILIKE ''%%'' || q || ''%%'' OR j.description ILIKE ''%%'' || q || ''%%'' OR j.qualifications_required @> ARRAY[upper(q)])$t$,
    $t$AND j.created_at >= now() - (%L$t$,
    $t$THEN f.created_at END AS k1$t$,
    $t$j.quality_score,$t$
  ];
  new_texts constant text[] := ARRAY[
    $t$WHERE (j.title ILIKE ''%%'' || q || ''%%'' AND j.title $t$ || word || $t$) OR (j.description ILIKE ''%%'' || q || ''%%'' AND j.description $t$ || word
      || $t$) OR j.qualifications_required && CASE upper(q) WHEN ''ICAEW'' THEN ARRAY[''ICAEW'', ''ACA''] ELSE ARRAY[upper(q)] END)$t$,
    $t$AND j.published_at >= now() - (%L$t$,
    $t$THEN f.published_at END AS k1$t$,
    $t$j.quality_score, j.published_at,$t$
  ];
BEGIN
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, w.md5s
    FROM (VALUES
      ('public.search_jobs_ranked', ARRAY['f7bd5a4a0fab7ab6562aef8316104eb4', 'dad521f83fc92098fcfca666ca9b844c']),
      ('public.search_jobs_ranked_primary', ARRAY['e65ae09516ffd9a50a2e6abd20eeb606', 'e672e470e3d95c73337effa8182a9711'])
    ) AS w(name, md5s)
    JOIN pg_proc p ON p.oid = to_regprocedure(w.name || args)::oid
  LOOP
    IF NOT (md5(f.prosrc) = ANY (f.md5s)) THEN
      RAISE EXCEPTION 'c74_stop: the body of % is not the one on record (md5 %)', f.proname, md5(f.prosrc);
    END IF;
    v_def := pg_get_functiondef(f.oid);
    FOR i IN 1..array_length(old_texts, 1) LOOP
      IF (length(v_def) - length(replace(v_def, old_texts[i], ''))) <> length(old_texts[i]) THEN
        RAISE EXCEPTION 'c74_stop: text % to change does not stand once in %', i, f.proname;
      END IF;
      v_def := replace(v_def, old_texts[i], new_texts[i]);
    END LOOP;
    EXECUTE v_def;
    n := n + 1;
  END LOOP;
  IF n <> 2 THEN RAISE EXCEPTION 'c74_stop: % of the two functions found', n; END IF;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
