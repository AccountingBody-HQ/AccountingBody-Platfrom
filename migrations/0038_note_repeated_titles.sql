-- ============================================================================
-- 0038_note_repeated_titles.sql
-- Date: 2 Dec 2026 (owner decision D391)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved database step, after a fresh backup and before this release
-- is merged. The outcome is recorded in ab-control. Running Part B again finds
-- nothing to do and stops itself.
--
-- Why: a note made in the Content Studio prints each section's title, and the
-- AI's answer often started the section with a heading that repeated that
-- title, so the page showed every section title twice. From this release the
-- page leaves such a repeated heading out (lib/content-engine/render.ts,
-- sectionBlocks). This file brings the notes already published into line.
--
-- What changes: ONLY the content column of notes made by the Content Studio
-- (blueprint is set), and in it ONLY a heading that comes straight after a
-- section title and repeats it (the same words, ignoring case, runs of spaces
-- and a closing colon or full stop). Each such heading is removed with the
-- line break before it; nothing else in the text changes. The result is
-- exactly what this release's renderer writes for the same answer. No other
-- column, row, table, policy or grant changes: content_blocks (the answer as
-- the AI gave it) and updated_at are not touched.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> this release is merged -> the pages catch up within 1 hour.
-- Undo: restore the content of the notes Part A listed from the backup taken
-- just before Part B (Part C), only with the owner's approval.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|published|' || count(*) FROM public.articles WHERE status = 'published';
-- SELECT 'a|studio_notes|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') FROM public.articles WHERE blueprint IS NOT NULL;
-- SELECT 'a|repeated|notes|' || count(DISTINCT x.id) || '|headings|' || count(*) FROM (SELECT a.id, m FROM public.articles a, regexp_matches(a.content, '<h2>([^<\n]*)</h2>\n(<h([23]) class="ce-heading">([^<\n]*)</h\3>)', 'g') m WHERE a.blueprint IS NOT NULL) x WHERE lower(btrim(regexp_replace(btrim(regexp_replace(x.m[1], '\s+', ' ', 'g')), '[:.]+$', ''))) = lower(btrim(regexp_replace(btrim(regexp_replace(x.m[4], '\s+', ' ', 'g')), '[:.]+$', '')));
-- SELECT 'a|notes|' || coalesce(string_agg(content_id || ':' || md5(content), ',' ORDER BY content_id), '-') FROM public.articles WHERE blueprint IS NOT NULL;
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.articles'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  pat       constant text := '<h2>([^<\n]*)</h2>\n(<h([23]) class="ce-heading">([^<\n]*)</h\3>)';
  r         record;
  m         text[];
  c         text;
  old_text  text;
  n_notes   integer := 0;
  n_heads   integer := 0;
  n_here    integer;
  n_cut     integer;
  n_changed integer;
  n_left    integer;
BEGIN
  FOR r IN
    SELECT a.id, a.content_id, a.content FROM public.articles a
     WHERE a.blueprint IS NOT NULL AND a.content ~ pat
     ORDER BY a.content_id
  LOOP
    c := r.content;
    n_here := 0;
    n_cut := 0;
    FOR m IN SELECT regexp_matches(r.content, pat, 'g') LOOP
      IF lower(btrim(regexp_replace(btrim(regexp_replace(m[1], '\s+', ' ', 'g')), '[:.]+$', '')))
       = lower(btrim(regexp_replace(btrim(regexp_replace(m[4], '\s+', ' ', 'g')), '[:.]+$', ''))) THEN
        n_here := n_here + 1;
        n_cut := n_cut + 1 + length(m[2]);
        old_text := '<h2>' || m[1] || E'</h2>\n' || m[2];
        c := replace(c, old_text, '<h2>' || m[1] || '</h2>');
      END IF;
    END LOOP;
    CONTINUE WHEN n_here = 0;
    IF length(r.content) - length(c) <> n_cut THEN
      RAISE EXCEPTION 'd391_check_failed: % lost % characters, expected exactly %', r.content_id, length(r.content) - length(c), n_cut;
    END IF;
    SELECT count(*) INTO n_left FROM regexp_matches(c, pat, 'g') x(m)
     WHERE lower(btrim(regexp_replace(btrim(regexp_replace(x.m[1], '\s+', ' ', 'g')), '[:.]+$', '')))
         = lower(btrim(regexp_replace(btrim(regexp_replace(x.m[4], '\s+', ' ', 'g')), '[:.]+$', '')));
    IF n_left <> 0 THEN
      RAISE EXCEPTION 'd391_check_failed: % still has % repeated headings', r.content_id, n_left;
    END IF;
    UPDATE public.articles a SET content = c
     WHERE a.id = r.id AND a.blueprint IS NOT NULL AND md5(a.content) = md5(r.content);
    GET DIAGNOSTICS n_changed = ROW_COUNT;
    IF n_changed <> 1 THEN
      RAISE EXCEPTION 'd391_stop: % rows changed for %, expected 1', n_changed, r.content_id;
    END IF;
    n_notes := n_notes + 1;
    n_heads := n_heads + n_here;
  END LOOP;
  IF n_notes < 1 OR n_notes > 50 THEN
    RAISE EXCEPTION 'd391_stop: % notes to repair, expected 1 to 50', n_notes;
  END IF;
  PERFORM set_config('d391.done', n_notes || '|headings|' || n_heads, true);
END $$;

SELECT 'b|repaired|notes|' || current_setting('d391.done')
       || '|published|' || (SELECT count(*) FROM public.articles WHERE status = 'published');
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval): put back the content of
-- the notes Part A listed (a|notes|) from the backup taken just before Part B,
-- one UPDATE per note, each only where its content no longer has a repeated
-- heading. content_blocks still holds every answer as the AI gave it.
-- ----------------------------------------------------------------------------
