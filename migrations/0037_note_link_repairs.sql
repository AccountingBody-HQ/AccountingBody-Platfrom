-- ============================================================================
-- 0037_note_link_repairs.sql
-- Date: 2 Dec 2026 (owner decisions D373 batch E4, D389)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved database step, after a fresh backup and before this release
-- is merged. The outcome is recorded in ab-control. Do not run it again:
-- Part B stops itself unless all 68 notes are exactly as read on 2 Dec 2026.
--
-- Why: 83 links in 68 published study notes point to notes that do not exist
-- (old addresses such as /articles/bond or /articles/cost-centre), so a reader
-- who follows them reaches a page that is not found. Each link now points to
-- the existing note on the same subject (78 links), or, where no single note
-- fits ("expense", "receipt", "income", "beta"), the link is removed and its
-- words are kept (5 links).
--
-- What changes: ONLY the content column of those 68 published notes, and in
-- it ONLY the exact link texts listed in Part B (79 replacements). A note
-- changes only if its whole content is exactly as read on 2 Dec 2026 (its md5
-- is checked), and the result must be exactly the expected text (its md5 is
-- checked again); otherwise nothing at all is changed. No other column, row,
-- table, policy or grant is changed. updated_at is not touched.
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> this release is merged -> the pages catch up within 1 hour.
-- Undo: restore the content of these 68 notes from the backup taken just
-- before Part B (Part C), only with the owner's approval.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|published|' || count(*) FROM public.articles WHERE status = 'published';
-- SELECT 'a|targets|' || count(*) || '|published|' || count(*) FILTER (WHERE status = 'published') FROM public.articles WHERE content_id IN ('AB-ART-00313', 'AB-ART-00314', 'AB-ART-00315', 'AB-ART-00333', 'AB-ART-00347', 'AB-ART-00354', 'AB-ART-00355', 'AB-ART-00357', 'AB-ART-00359', 'AB-ART-00360', 'AB-ART-00367', 'AB-ART-00372', 'AB-ART-00378', 'AB-ART-00382', 'AB-ART-00383', 'AB-ART-00386', 'AB-ART-00388', 'AB-ART-00397', 'AB-ART-00407', 'AB-ART-00408', 'AB-ART-00439', 'AB-ART-00476', 'AB-ART-00492', 'AB-ART-00501', 'AB-ART-00506', 'AB-ART-00507', 'AB-ART-00512', 'AB-ART-00513', 'AB-ART-00517', 'AB-ART-00534', 'AB-ART-00549', 'AB-ART-00550', 'AB-ART-00559', 'AB-ART-00560', 'AB-ART-00566', 'AB-ART-00568', 'AB-ART-00569', 'AB-ART-00571', 'AB-ART-00575', 'AB-ART-00577', 'AB-ART-00586', 'AB-ART-00587', 'AB-ART-00588', 'AB-ART-00590', 'AB-ART-00605', 'AB-ART-00612', 'AB-ART-00631', 'AB-ART-00639', 'AB-ART-00640', 'AB-ART-00642', 'AB-ART-00643', 'AB-ART-00662', 'AB-ART-00663', 'AB-ART-00665', 'AB-ART-00673', 'AB-ART-00680', 'AB-ART-00685', 'AB-ART-00686', 'AB-ART-00689', 'AB-ART-00691', 'AB-ART-00692', 'AB-ART-00694', 'AB-ART-00710', 'AB-ART-00718', 'AB-ART-00720', 'AB-ART-00721', 'AB-ART-00729', 'AB-ART-00733');
-- SELECT 'a|as_read|' || count(*) FROM public.articles WHERE status = 'published' AND ((content_id = 'AB-ART-00313' AND md5(content) = '71768a9c1beed26a86027502537c905c') OR (content_id = 'AB-ART-00314' AND md5(content) = 'cfc85d0685f7669a5d768339464ec998') OR (content_id = 'AB-ART-00315' AND md5(content) = 'c1b354427bcd887c194c6bc9f21d53ac') OR (content_id = 'AB-ART-00333' AND md5(content) = '0f8280e6c757270e27e8fb05cd56b312') OR (content_id = 'AB-ART-00347' AND md5(content) = 'd70cff5d5a1c28bcdd972335f563b6b5') OR (content_id = 'AB-ART-00354' AND md5(content) = 'c500e449fbe1dddc88a9373423b74632') OR (content_id = 'AB-ART-00355' AND md5(content) = '4878fe1e77c71c6b48d07ca270ce878e') OR (content_id = 'AB-ART-00357' AND md5(content) = '41394901f80d8154647fc37ece98c17b') OR (content_id = 'AB-ART-00359' AND md5(content) = 'e5549ee19de3ccfe7b9228db818a0f6f') OR (content_id = 'AB-ART-00360' AND md5(content) = '5c619e36c9729c74d89b2239f9fcb9fd') OR (content_id = 'AB-ART-00367' AND md5(content) = '3c49035ad6c05121ebe28cb2bf6bba8f') OR (content_id = 'AB-ART-00372' AND md5(content) = 'e7273d716ff9dec2e8d422140cef97b7') OR (content_id = 'AB-ART-00378' AND md5(content) = '73ab9cbfabeda8263394883def9e59d0') OR (content_id = 'AB-ART-00382' AND md5(content) = '9573a5f7fd9d552cb5ff934ebfd801d7') OR (content_id = 'AB-ART-00383' AND md5(content) = 'ef767097fe83745887c7c3eae913d83f') OR (content_id = 'AB-ART-00386' AND md5(content) = '0b64c325fe50fc00a69a751c9a4cc2f8') OR (content_id = 'AB-ART-00388' AND md5(content) = '7db4a7aa65f93988bc6e2dcb090b32e5') OR (content_id = 'AB-ART-00397' AND md5(content) = '4786c71f44e305952241584782229e1e') OR (content_id = 'AB-ART-00407' AND md5(content) = '7a88d5c954032c7ea64a178a0d4fa57a') OR (content_id = 'AB-ART-00408' AND md5(content) = 'bf5683cba870bd45291936ac851ea289') OR (content_id = 'AB-ART-00439' AND md5(content) = '08ae119098158904afa4ef4c81433b74') OR (content_id = 'AB-ART-00476' AND md5(content) = 'ff4ff0fac1111662956fa18d37d486f9') OR (content_id = 'AB-ART-00492' AND md5(content) = '03d404fa1ad0b7665d325a9296f393d8') OR (content_id = 'AB-ART-00501' AND md5(content) = '2d256cd9e01aab7943e7d49342f0fe60') OR (content_id = 'AB-ART-00506' AND md5(content) = '04343f6eeef963a54b974ece7b31b7b3') OR (content_id = 'AB-ART-00507' AND md5(content) = '89b02e5e1319edb0f44b5f914474567a') OR (content_id = 'AB-ART-00512' AND md5(content) = 'cc6f7c62aca9c18a90515cc1202f733b') OR (content_id = 'AB-ART-00513' AND md5(content) = '9147c90f1c489f98db9ba5567d59c202') OR (content_id = 'AB-ART-00517' AND md5(content) = 'f8a82d78888e5b89683d949501cf2f00') OR (content_id = 'AB-ART-00534' AND md5(content) = '332611f526a7e0d40597a47d576397a8') OR (content_id = 'AB-ART-00549' AND md5(content) = '0f3daf82bd8a883825b694dc9730e09a') OR (content_id = 'AB-ART-00550' AND md5(content) = 'ef2c60e67b00003094559d93a0902ab6') OR (content_id = 'AB-ART-00559' AND md5(content) = 'f3d8d055e890916e639da43cd534c0d7') OR (content_id = 'AB-ART-00560' AND md5(content) = 'e286a427918744cffc099ba61a64aa9d') OR (content_id = 'AB-ART-00566' AND md5(content) = '884bf3ad89135821a977a561079c313f') OR (content_id = 'AB-ART-00568' AND md5(content) = 'e9cedf50da017dab850916a039364e6b') OR (content_id = 'AB-ART-00569' AND md5(content) = '262c3306e40c9714064e6e04440dad06') OR (content_id = 'AB-ART-00571' AND md5(content) = '1bcd579498dc100b7002a28297d2aba5') OR (content_id = 'AB-ART-00575' AND md5(content) = '229f5f215772f3c53840a47f15843e44') OR (content_id = 'AB-ART-00577' AND md5(content) = '7625ab2802f061842973c9b408a4acda') OR (content_id = 'AB-ART-00586' AND md5(content) = '4a868593d775cfc0df393e2d9beb2567') OR (content_id = 'AB-ART-00587' AND md5(content) = '7e4b8230266a096c43dfbe7b9e4b62f4') OR (content_id = 'AB-ART-00588' AND md5(content) = 'df3a4e0def2ac7fbdfd212e367ee06b3') OR (content_id = 'AB-ART-00590' AND md5(content) = '473708393a37c4a944fc0261993ad6bc') OR (content_id = 'AB-ART-00605' AND md5(content) = '9d9f784bd215e407658996a2848f69d5') OR (content_id = 'AB-ART-00612' AND md5(content) = 'c49ee8e400e9c4217fda4120830137de') OR (content_id = 'AB-ART-00631' AND md5(content) = '8029acc59612f9ac43b3347972719417') OR (content_id = 'AB-ART-00639' AND md5(content) = '9a50c6f4f9f92066b6100bbd8d61c925') OR (content_id = 'AB-ART-00640' AND md5(content) = 'a276d783acdbb6f87dd18e1e33daae06') OR (content_id = 'AB-ART-00642' AND md5(content) = 'd048712afb76e037e74ea7b3f0d3eecf') OR (content_id = 'AB-ART-00643' AND md5(content) = '1a224fbca95541b621cff99e713511fc') OR (content_id = 'AB-ART-00662' AND md5(content) = 'ad6fc7bf8d488f4b0a943b5861b62299') OR (content_id = 'AB-ART-00663' AND md5(content) = '6b34e1d2ca387b3212139010e0fee8c8') OR (content_id = 'AB-ART-00665' AND md5(content) = '90df1890699e961c4d66437390c633af') OR (content_id = 'AB-ART-00673' AND md5(content) = '2cf9b30be36005ddd019f6de3e53ccd7') OR (content_id = 'AB-ART-00680' AND md5(content) = '277e5abbff8cec741f86af16babd5bcd') OR (content_id = 'AB-ART-00685' AND md5(content) = 'f084e93a19efd1b77cbf2803b101ab0a') OR (content_id = 'AB-ART-00686' AND md5(content) = '35f774cea74b7af63d87e49aa78e1c2d') OR (content_id = 'AB-ART-00689' AND md5(content) = 'e3df90dfa92865660e8a14b4deb969d5') OR (content_id = 'AB-ART-00691' AND md5(content) = '5464f134d90f4b1033076565ce4a1e9d') OR (content_id = 'AB-ART-00692' AND md5(content) = '570d325fbc65346f8ef1c46a592f369f') OR (content_id = 'AB-ART-00694' AND md5(content) = '7f34b40c05cfdbc1b27c487adaa22e4d') OR (content_id = 'AB-ART-00710' AND md5(content) = 'c153d54f1e2efe675e693832b1b5a4be') OR (content_id = 'AB-ART-00718' AND md5(content) = '9b2f9492dec8c41a57236f858de8d6cb') OR (content_id = 'AB-ART-00720' AND md5(content) = '273188e6415bf78b82cae30be088c3fc') OR (content_id = 'AB-ART-00721' AND md5(content) = '63a5b944c8512c52d17cc54db97a86d3') OR (content_id = 'AB-ART-00729' AND md5(content) = 'ec6226529c8198424e9919a646e6ea3d') OR (content_id = 'AB-ART-00733' AND md5(content) = '137970521b8a08d27199b85b614334b6'));
-- SELECT 'a|repaired|' || count(*) FROM public.articles WHERE status = 'published' AND ((content_id = 'AB-ART-00313' AND md5(content) = '7f04b585f3fe64ebb409b14a282d7bd5') OR (content_id = 'AB-ART-00314' AND md5(content) = '0775cd090c58f924b39f46f7ad6f4a28') OR (content_id = 'AB-ART-00315' AND md5(content) = '128ab782e77f4ad80802d200804c2b54') OR (content_id = 'AB-ART-00333' AND md5(content) = '940c9c293174a55c38a44c2ffae94282') OR (content_id = 'AB-ART-00347' AND md5(content) = 'a3fd6c868783982f7944ede342185025') OR (content_id = 'AB-ART-00354' AND md5(content) = '2e3c8d16bf4c3702a0e66b74eb70c6d2') OR (content_id = 'AB-ART-00355' AND md5(content) = 'dc8baad0854ff723695b762c343af0dc') OR (content_id = 'AB-ART-00357' AND md5(content) = '7b179f99adaf90df85533c7c869d6a95') OR (content_id = 'AB-ART-00359' AND md5(content) = '5f350ec9aa43f0abe77ce94ae4ee4507') OR (content_id = 'AB-ART-00360' AND md5(content) = '878d6fe2ec247f623e3e6915378e1541') OR (content_id = 'AB-ART-00367' AND md5(content) = 'ea197f339c621416f13f061b076c6fc7') OR (content_id = 'AB-ART-00372' AND md5(content) = 'f3f6e11a66bda1f5cc65e302c1068c0e') OR (content_id = 'AB-ART-00378' AND md5(content) = 'c71ad7a0223b5860b3b946708069c263') OR (content_id = 'AB-ART-00382' AND md5(content) = 'e9e8bc29c15f3b7f4f1ec264079d1efa') OR (content_id = 'AB-ART-00383' AND md5(content) = 'abbe9bcba8f6ebbbf6aa2e32fe26c3c3') OR (content_id = 'AB-ART-00386' AND md5(content) = '84f4cf9677e8288dcb06e2de8c1ac80e') OR (content_id = 'AB-ART-00388' AND md5(content) = 'd17d02015cf405b1be3ad0de619fc1d3') OR (content_id = 'AB-ART-00397' AND md5(content) = '2c3fd0845b949782c526d178d8b47268') OR (content_id = 'AB-ART-00407' AND md5(content) = 'ee766dd4c58fd0dd63dbd52eacb4328e') OR (content_id = 'AB-ART-00408' AND md5(content) = 'ed4e21685cfbde0734ef360d0fc1986a') OR (content_id = 'AB-ART-00439' AND md5(content) = 'fd9f3d57338ca2982728e0661f0c29c0') OR (content_id = 'AB-ART-00476' AND md5(content) = 'cf07d7cfbed26b969fcc371e1e9c584d') OR (content_id = 'AB-ART-00492' AND md5(content) = 'c1c8f0e0052ec90c1679679851b94932') OR (content_id = 'AB-ART-00501' AND md5(content) = 'bacc309a8c454a8bd0855ef2eeb86a6c') OR (content_id = 'AB-ART-00506' AND md5(content) = '47a49c06d65653ec3b8ba1cb1e4dbb47') OR (content_id = 'AB-ART-00507' AND md5(content) = '37909d3a587d50ac85ca908abe8c42de') OR (content_id = 'AB-ART-00512' AND md5(content) = '40de9b6c8f75e58edbdd53581ae9ee5f') OR (content_id = 'AB-ART-00513' AND md5(content) = '3f7ff2c8d01ae33edeba610ea3263590') OR (content_id = 'AB-ART-00517' AND md5(content) = '36bbf441f47252b1194e2bd4084f4d63') OR (content_id = 'AB-ART-00534' AND md5(content) = 'd8f2837de4509a367d2f7e33fd314d38') OR (content_id = 'AB-ART-00549' AND md5(content) = '956d71f9881cb148de7b99ccabbf2333') OR (content_id = 'AB-ART-00550' AND md5(content) = '63f039637c99e5c2e9ff562d48ccc8cf') OR (content_id = 'AB-ART-00559' AND md5(content) = 'c89c546e2f0c3274738d4cfd69301704') OR (content_id = 'AB-ART-00560' AND md5(content) = '052939e86b9aa662e8e8350be39a8636') OR (content_id = 'AB-ART-00566' AND md5(content) = 'ce79ac4cfe459d7a6c0b99e4a6d11770') OR (content_id = 'AB-ART-00568' AND md5(content) = '9f5653815e236f5f2fbc2a91e8c22af4') OR (content_id = 'AB-ART-00569' AND md5(content) = '63832e842e7a407ab6029ab8fe0aba29') OR (content_id = 'AB-ART-00571' AND md5(content) = '1e6f68c910aa844a6cec9cf8f6d801bb') OR (content_id = 'AB-ART-00575' AND md5(content) = '41ece23b99f6f7370aeadf7153043afb') OR (content_id = 'AB-ART-00577' AND md5(content) = '284d7eb2bb9b4e66db89ad36b3c0389a') OR (content_id = 'AB-ART-00586' AND md5(content) = '81026428e90f5fde096f0ba588ef45a4') OR (content_id = 'AB-ART-00587' AND md5(content) = '393c3fde12cf784c89c530f57d3db069') OR (content_id = 'AB-ART-00588' AND md5(content) = '075d0055d854accfa8cde214cca61ea0') OR (content_id = 'AB-ART-00590' AND md5(content) = '6391a9d01604dd1fb19b7695855af751') OR (content_id = 'AB-ART-00605' AND md5(content) = '700d274e0e474635d1795eda431fd154') OR (content_id = 'AB-ART-00612' AND md5(content) = '210dd5f8551d656a7c3f709111cc4a7f') OR (content_id = 'AB-ART-00631' AND md5(content) = 'aee5969dfe7fe72fcde4256b3c7b8cca') OR (content_id = 'AB-ART-00639' AND md5(content) = '43946f86a79d6bdf3d39f7efbf66f099') OR (content_id = 'AB-ART-00640' AND md5(content) = '78f2594013e856c06912bdbbc04e6076') OR (content_id = 'AB-ART-00642' AND md5(content) = '2d616dab83266b55452b64cd83d7f4fe') OR (content_id = 'AB-ART-00643' AND md5(content) = '78af06661fe88718757d4edd1dc0434d') OR (content_id = 'AB-ART-00662' AND md5(content) = 'f00075574ccdf0fb415e7eed3eb2a78f') OR (content_id = 'AB-ART-00663' AND md5(content) = '781a8f7ea843204dffd86a1a8f6d28c0') OR (content_id = 'AB-ART-00665' AND md5(content) = '640458179ae37fe0b01c00353b48da7e') OR (content_id = 'AB-ART-00673' AND md5(content) = '184afa3feae52bd83f8dd56bf99b3e91') OR (content_id = 'AB-ART-00680' AND md5(content) = 'f9f5606c1570500b64b6c256fbe72cdb') OR (content_id = 'AB-ART-00685' AND md5(content) = '91b969469945c030ee732ed8c046fe33') OR (content_id = 'AB-ART-00686' AND md5(content) = '79394e3f761c2790f8fb671d12203a86') OR (content_id = 'AB-ART-00689' AND md5(content) = '3a2eae86afd5f02e6c7e804a90176357') OR (content_id = 'AB-ART-00691' AND md5(content) = '421f47cccda07a89a0a664a9c0ae9f0c') OR (content_id = 'AB-ART-00692' AND md5(content) = 'e0d7f222d7b26ed182c32548309a4cdd') OR (content_id = 'AB-ART-00694' AND md5(content) = '361dd27a6da6055d65c85587f7a25fc0') OR (content_id = 'AB-ART-00710' AND md5(content) = '28d2c3c0abcb3d49656c6a25c105643f') OR (content_id = 'AB-ART-00718' AND md5(content) = 'a530009a6131e255b7d4e0a517a763f3') OR (content_id = 'AB-ART-00720' AND md5(content) = 'd7b5111ba25616ddd25283a1c3997491') OR (content_id = 'AB-ART-00721' AND md5(content) = '69ee8b36f1d639f2abc775563a305e9a') OR (content_id = 'AB-ART-00729' AND md5(content) = '8768bf9411f24745d2602cf178799f85') OR (content_id = 'AB-ART-00733' AND md5(content) = 'cebdfdab0cea229bc77e4c470313872d'));
-- SELECT 'a|broken_links|' || count(*) || '|notes|' || count(DISTINCT note_id) FROM (WITH pubslugs AS (SELECT DISTINCT slug FROM public.articles WHERE status = 'published' AND slug IS NOT NULL), l AS (SELECT a.id AS note_id, m[1] AS href FROM public.articles a, regexp_matches(coalesce(a.content, ''), 'href\s*=\s*["'']([^"'']*)["'']', 'gi') m WHERE a.status = 'published'), n AS (SELECT note_id, regexp_replace(regexp_replace(regexp_replace(trim(href), '^https?://(www\.)?(accountingbody\.com|ethiotax\.com)', '', 'i'), '[?#].*$', ''), '/+$', '') AS path FROM l), c AS (SELECT note_id, string_to_array(substr(path, 2), '/') AS segs FROM n WHERE path ~ '^/(study|articles)(/|$)') SELECT note_id FROM c WHERE ((segs[1] = 'study' AND cardinality(segs) >= 3) OR (segs[1] = 'articles' AND cardinality(segs) >= 2)) AND NOT EXISTS (SELECT 1 FROM pubslugs ps WHERE ps.slug = segs[cardinality(segs)])) x;
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid = 'public.articles'::regclass AND NOT tgisinternal;


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TEMP TABLE e4a_notes (content_id text PRIMARY KEY, old_md5 text NOT NULL, new_md5 text NOT NULL) ON COMMIT DROP;
INSERT INTO e4a_notes (content_id, old_md5, new_md5) VALUES
  ('AB-ART-00313', '71768a9c1beed26a86027502537c905c', '7f04b585f3fe64ebb409b14a282d7bd5'),
  ('AB-ART-00314', 'cfc85d0685f7669a5d768339464ec998', '0775cd090c58f924b39f46f7ad6f4a28'),
  ('AB-ART-00315', 'c1b354427bcd887c194c6bc9f21d53ac', '128ab782e77f4ad80802d200804c2b54'),
  ('AB-ART-00333', '0f8280e6c757270e27e8fb05cd56b312', '940c9c293174a55c38a44c2ffae94282'),
  ('AB-ART-00347', 'd70cff5d5a1c28bcdd972335f563b6b5', 'a3fd6c868783982f7944ede342185025'),
  ('AB-ART-00354', 'c500e449fbe1dddc88a9373423b74632', '2e3c8d16bf4c3702a0e66b74eb70c6d2'),
  ('AB-ART-00355', '4878fe1e77c71c6b48d07ca270ce878e', 'dc8baad0854ff723695b762c343af0dc'),
  ('AB-ART-00357', '41394901f80d8154647fc37ece98c17b', '7b179f99adaf90df85533c7c869d6a95'),
  ('AB-ART-00359', 'e5549ee19de3ccfe7b9228db818a0f6f', '5f350ec9aa43f0abe77ce94ae4ee4507'),
  ('AB-ART-00360', '5c619e36c9729c74d89b2239f9fcb9fd', '878d6fe2ec247f623e3e6915378e1541'),
  ('AB-ART-00367', '3c49035ad6c05121ebe28cb2bf6bba8f', 'ea197f339c621416f13f061b076c6fc7'),
  ('AB-ART-00372', 'e7273d716ff9dec2e8d422140cef97b7', 'f3f6e11a66bda1f5cc65e302c1068c0e'),
  ('AB-ART-00378', '73ab9cbfabeda8263394883def9e59d0', 'c71ad7a0223b5860b3b946708069c263'),
  ('AB-ART-00382', '9573a5f7fd9d552cb5ff934ebfd801d7', 'e9e8bc29c15f3b7f4f1ec264079d1efa'),
  ('AB-ART-00383', 'ef767097fe83745887c7c3eae913d83f', 'abbe9bcba8f6ebbbf6aa2e32fe26c3c3'),
  ('AB-ART-00386', '0b64c325fe50fc00a69a751c9a4cc2f8', '84f4cf9677e8288dcb06e2de8c1ac80e'),
  ('AB-ART-00388', '7db4a7aa65f93988bc6e2dcb090b32e5', 'd17d02015cf405b1be3ad0de619fc1d3'),
  ('AB-ART-00397', '4786c71f44e305952241584782229e1e', '2c3fd0845b949782c526d178d8b47268'),
  ('AB-ART-00407', '7a88d5c954032c7ea64a178a0d4fa57a', 'ee766dd4c58fd0dd63dbd52eacb4328e'),
  ('AB-ART-00408', 'bf5683cba870bd45291936ac851ea289', 'ed4e21685cfbde0734ef360d0fc1986a'),
  ('AB-ART-00439', '08ae119098158904afa4ef4c81433b74', 'fd9f3d57338ca2982728e0661f0c29c0'),
  ('AB-ART-00476', 'ff4ff0fac1111662956fa18d37d486f9', 'cf07d7cfbed26b969fcc371e1e9c584d'),
  ('AB-ART-00492', '03d404fa1ad0b7665d325a9296f393d8', 'c1c8f0e0052ec90c1679679851b94932'),
  ('AB-ART-00501', '2d256cd9e01aab7943e7d49342f0fe60', 'bacc309a8c454a8bd0855ef2eeb86a6c'),
  ('AB-ART-00506', '04343f6eeef963a54b974ece7b31b7b3', '47a49c06d65653ec3b8ba1cb1e4dbb47'),
  ('AB-ART-00507', '89b02e5e1319edb0f44b5f914474567a', '37909d3a587d50ac85ca908abe8c42de'),
  ('AB-ART-00512', 'cc6f7c62aca9c18a90515cc1202f733b', '40de9b6c8f75e58edbdd53581ae9ee5f'),
  ('AB-ART-00513', '9147c90f1c489f98db9ba5567d59c202', '3f7ff2c8d01ae33edeba610ea3263590'),
  ('AB-ART-00517', 'f8a82d78888e5b89683d949501cf2f00', '36bbf441f47252b1194e2bd4084f4d63'),
  ('AB-ART-00534', '332611f526a7e0d40597a47d576397a8', 'd8f2837de4509a367d2f7e33fd314d38'),
  ('AB-ART-00549', '0f3daf82bd8a883825b694dc9730e09a', '956d71f9881cb148de7b99ccabbf2333'),
  ('AB-ART-00550', 'ef2c60e67b00003094559d93a0902ab6', '63f039637c99e5c2e9ff562d48ccc8cf'),
  ('AB-ART-00559', 'f3d8d055e890916e639da43cd534c0d7', 'c89c546e2f0c3274738d4cfd69301704'),
  ('AB-ART-00560', 'e286a427918744cffc099ba61a64aa9d', '052939e86b9aa662e8e8350be39a8636'),
  ('AB-ART-00566', '884bf3ad89135821a977a561079c313f', 'ce79ac4cfe459d7a6c0b99e4a6d11770'),
  ('AB-ART-00568', 'e9cedf50da017dab850916a039364e6b', '9f5653815e236f5f2fbc2a91e8c22af4'),
  ('AB-ART-00569', '262c3306e40c9714064e6e04440dad06', '63832e842e7a407ab6029ab8fe0aba29'),
  ('AB-ART-00571', '1bcd579498dc100b7002a28297d2aba5', '1e6f68c910aa844a6cec9cf8f6d801bb'),
  ('AB-ART-00575', '229f5f215772f3c53840a47f15843e44', '41ece23b99f6f7370aeadf7153043afb'),
  ('AB-ART-00577', '7625ab2802f061842973c9b408a4acda', '284d7eb2bb9b4e66db89ad36b3c0389a'),
  ('AB-ART-00586', '4a868593d775cfc0df393e2d9beb2567', '81026428e90f5fde096f0ba588ef45a4'),
  ('AB-ART-00587', '7e4b8230266a096c43dfbe7b9e4b62f4', '393c3fde12cf784c89c530f57d3db069'),
  ('AB-ART-00588', 'df3a4e0def2ac7fbdfd212e367ee06b3', '075d0055d854accfa8cde214cca61ea0'),
  ('AB-ART-00590', '473708393a37c4a944fc0261993ad6bc', '6391a9d01604dd1fb19b7695855af751'),
  ('AB-ART-00605', '9d9f784bd215e407658996a2848f69d5', '700d274e0e474635d1795eda431fd154'),
  ('AB-ART-00612', 'c49ee8e400e9c4217fda4120830137de', '210dd5f8551d656a7c3f709111cc4a7f'),
  ('AB-ART-00631', '8029acc59612f9ac43b3347972719417', 'aee5969dfe7fe72fcde4256b3c7b8cca'),
  ('AB-ART-00639', '9a50c6f4f9f92066b6100bbd8d61c925', '43946f86a79d6bdf3d39f7efbf66f099'),
  ('AB-ART-00640', 'a276d783acdbb6f87dd18e1e33daae06', '78f2594013e856c06912bdbbc04e6076'),
  ('AB-ART-00642', 'd048712afb76e037e74ea7b3f0d3eecf', '2d616dab83266b55452b64cd83d7f4fe'),
  ('AB-ART-00643', '1a224fbca95541b621cff99e713511fc', '78af06661fe88718757d4edd1dc0434d'),
  ('AB-ART-00662', 'ad6fc7bf8d488f4b0a943b5861b62299', 'f00075574ccdf0fb415e7eed3eb2a78f'),
  ('AB-ART-00663', '6b34e1d2ca387b3212139010e0fee8c8', '781a8f7ea843204dffd86a1a8f6d28c0'),
  ('AB-ART-00665', '90df1890699e961c4d66437390c633af', '640458179ae37fe0b01c00353b48da7e'),
  ('AB-ART-00673', '2cf9b30be36005ddd019f6de3e53ccd7', '184afa3feae52bd83f8dd56bf99b3e91'),
  ('AB-ART-00680', '277e5abbff8cec741f86af16babd5bcd', 'f9f5606c1570500b64b6c256fbe72cdb'),
  ('AB-ART-00685', 'f084e93a19efd1b77cbf2803b101ab0a', '91b969469945c030ee732ed8c046fe33'),
  ('AB-ART-00686', '35f774cea74b7af63d87e49aa78e1c2d', '79394e3f761c2790f8fb671d12203a86'),
  ('AB-ART-00689', 'e3df90dfa92865660e8a14b4deb969d5', '3a2eae86afd5f02e6c7e804a90176357'),
  ('AB-ART-00691', '5464f134d90f4b1033076565ce4a1e9d', '421f47cccda07a89a0a664a9c0ae9f0c'),
  ('AB-ART-00692', '570d325fbc65346f8ef1c46a592f369f', 'e0d7f222d7b26ed182c32548309a4cdd'),
  ('AB-ART-00694', '7f34b40c05cfdbc1b27c487adaa22e4d', '361dd27a6da6055d65c85587f7a25fc0'),
  ('AB-ART-00710', 'c153d54f1e2efe675e693832b1b5a4be', '28d2c3c0abcb3d49656c6a25c105643f'),
  ('AB-ART-00718', '9b2f9492dec8c41a57236f858de8d6cb', 'a530009a6131e255b7d4e0a517a763f3'),
  ('AB-ART-00720', '273188e6415bf78b82cae30be088c3fc', 'd7b5111ba25616ddd25283a1c3997491'),
  ('AB-ART-00721', '63a5b944c8512c52d17cc54db97a86d3', '69ee8b36f1d639f2abc775563a305e9a'),
  ('AB-ART-00729', 'ec6226529c8198424e9919a646e6ea3d', '8768bf9411f24745d2602cf178799f85'),
  ('AB-ART-00733', '137970521b8a08d27199b85b614334b6', 'cebdfdab0cea229bc77e4c470313872d');

CREATE TEMP TABLE e4a_pairs (content_id text NOT NULL, ord integer NOT NULL, old_text text NOT NULL, new_text text NOT NULL, PRIMARY KEY (content_id, ord)) ON COMMIT DROP;
INSERT INTO e4a_pairs (content_id, ord, old_text, new_text) VALUES
  ('AB-ART-00313', 1, $t$href="/articles/cost-centre"$t$, $t$href="/articles/cost-center"$t$),
  ('AB-ART-00313', 2, $t$href="/articles/responsibility-centres"$t$, $t$href="/articles/responsibility-centers"$t$),
  ('AB-ART-00314', 1, $t$href="/articles/profit-centre"$t$, $t$href="/articles/profit-center"$t$),
  ('AB-ART-00315', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00333', 1, $t$href="/articles/inventory-accounting"$t$, $t$href="/articles/inventory-valuation-methods"$t$),
  ('AB-ART-00347', 1, $t$<a href="/articles/expense" target="_blank" rel="noreferrer noopener">expenses</a>$t$, $t$expenses$t$),
  ('AB-ART-00347', 2, $t$<a href="/articles/expense" target="_blank" rel="noreferrer noopener">Expense</a>$t$, $t$Expense$t$),
  ('AB-ART-00354', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00355', 1, $t$href="/articles/inventory-valuation"$t$, $t$href="/articles/inventory-valuation-methods"$t$),
  ('AB-ART-00355', 2, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00357', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00359', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00360', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00367', 1, $t$href="/articles/attributes-of-quality-management-information"$t$, $t$href="/articles/quality-management-information"$t$),
  ('AB-ART-00372', 1, $t$href="/articles/budgeting"$t$, $t$href="/articles/budgeting-fundamentals-and-the-planning-cycle"$t$),
  ('AB-ART-00378', 1, $t$href="/articles/budgeting"$t$, $t$href="/articles/budgeting-fundamentals-and-the-planning-cycle"$t$),
  ('AB-ART-00382', 1, $t$href="/articles/inventory-accounting"$t$, $t$href="/articles/inventory-valuation-methods"$t$),
  ('AB-ART-00383', 1, $t$href="/articles/inventory-accounting"$t$, $t$href="/articles/inventory-valuation-methods"$t$),
  ('AB-ART-00386', 1, $t$href="/articles/inventory-accounting"$t$, $t$href="/articles/inventory-valuation-methods"$t$),
  ('AB-ART-00388', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00397', 1, $t$href="/articles/depreciation"$t$, $t$href="/articles/depreciation-method"$t$),
  ('AB-ART-00407', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00408', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00439', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00476', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00492', 1, $t$href="/articles/service-costing"$t$, $t$href="/articles/service-costing-method"$t$),
  ('AB-ART-00501', 1, $t$<a href="/articles/receipt" target="_blank" rel="noreferrer noopener">Receipt</a>$t$, $t$Receipt$t$),
  ('AB-ART-00506', 1, $t$href="/articles/overdraft"$t$, $t$href="/articles/bank-overdraft"$t$),
  ('AB-ART-00507', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00512', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00513', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00517', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00517', 2, $t$href="/articles/debentures"$t$, $t$href="/articles/debenture"$t$),
  ('AB-ART-00517', 3, $t$href="/articles/loan-warrants"$t$, $t$href="/articles/loan-warrant"$t$),
  ('AB-ART-00534', 1, $t$href="/articles/gross-profit"$t$, $t$href="/articles/gross-profit-calculation"$t$),
  ('AB-ART-00549', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00550', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00559', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00560', 1, $t$href="/articles/overdraft"$t$, $t$href="/articles/bank-overdraft"$t$),
  ('AB-ART-00566', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00568', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00568', 2, $t$href="/articles/debentures"$t$, $t$href="/articles/debenture"$t$),
  ('AB-ART-00569', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00569', 2, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00571', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00575', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00577', 1, $t$href="/articles/loan-warrants"$t$, $t$href="/articles/loan-warrant"$t$),
  ('AB-ART-00586', 1, $t$href="/articles/loan-warrants"$t$, $t$href="/articles/loan-warrant"$t$),
  ('AB-ART-00587', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00588', 1, $t$href="/articles/depreciation"$t$, $t$href="/articles/depreciation-method"$t$),
  ('AB-ART-00590', 1, $t$href="/articles/budgeting"$t$, $t$href="/articles/budgeting-fundamentals-and-the-planning-cycle"$t$),
  ('AB-ART-00605', 1, $t$<a href="/articles/income" target="_blank" rel="noreferrer noopener">income</a>$t$, $t$income$t$),
  ('AB-ART-00605', 2, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00612', 1, $t$href="/articles/depreciation"$t$, $t$href="/articles/depreciation-method"$t$),
  ('AB-ART-00631', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00639', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00640', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00642', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00642', 2, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00643', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00662', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00663', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00665', 1, $t$href="/articles/dividend"$t$, $t$href="/articles/dividend-payment"$t$),
  ('AB-ART-00673', 1, $t$href="/articles/gross-profit"$t$, $t$href="/articles/gross-profit-calculation"$t$),
  ('AB-ART-00673', 2, $t$href="/articles/operating-profit"$t$, $t$href="/articles/operating-profit-measurement"$t$),
  ('AB-ART-00680', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00680', 2, $t$<a href="/articles/beta-b" target="_blank" rel="noreferrer noopener">Beta</a>$t$, $t$Beta$t$),
  ('AB-ART-00685', 1, $t$href="/articles/liability"$t$, $t$href="/articles/liability-accounting"$t$),
  ('AB-ART-00686', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00689', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00691', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00692', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00694', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00710', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00718', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00720', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00721', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00729', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$),
  ('AB-ART-00733', 1, $t$href="/articles/bond"$t$, $t$href="/articles/bond-guide"$t$);

DO $$
DECLARE
  n_notes   integer;
  n_pairs   integer;
  n_ok      integer;
  n_changed integer;
  n_done    integer := 0;
  r         record;
  p         record;
  c         text;
BEGIN
  SELECT count(*) INTO n_notes FROM e4a_notes;
  SELECT count(*) INTO n_pairs FROM e4a_pairs;
  IF n_notes <> 68 OR n_pairs <> 79 THEN
    RAISE EXCEPTION 'e4a_stop: % notes and % replacements in the plan, expected 68 and 79', n_notes, n_pairs;
  END IF;
  SELECT count(*) INTO n_ok
    FROM e4a_notes t JOIN public.articles a ON a.content_id = t.content_id
   WHERE a.status = 'published' AND md5(a.content) = t.old_md5;
  IF n_ok <> 68 THEN
    RAISE EXCEPTION 'e4a_stop: % of the 68 notes are exactly as read on 2 Dec 2026', n_ok;
  END IF;
  FOR r IN SELECT * FROM e4a_notes ORDER BY content_id LOOP
    SELECT a.content INTO c FROM public.articles a WHERE a.content_id = r.content_id;
    FOR p IN SELECT * FROM e4a_pairs WHERE content_id = r.content_id ORDER BY ord LOOP
      IF strpos(c, p.old_text) = 0 THEN
        RAISE EXCEPTION 'e4a_stop: % does not contain replacement %', r.content_id, p.ord;
      END IF;
      c := replace(c, p.old_text, p.new_text);
    END LOOP;
    IF md5(c) <> r.new_md5 THEN
      RAISE EXCEPTION 'e4a_check_failed: % is not the expected text after its replacements', r.content_id;
    END IF;
    UPDATE public.articles a SET content = c
     WHERE a.content_id = r.content_id AND a.status = 'published' AND md5(a.content) = r.old_md5;
    GET DIAGNOSTICS n_changed = ROW_COUNT;
    IF n_changed <> 1 THEN
      RAISE EXCEPTION 'e4a_stop: % rows changed for %, expected 1', n_changed, r.content_id;
    END IF;
    n_done := n_done + 1;
  END LOOP;
  SELECT count(*) INTO n_ok
    FROM e4a_notes t JOIN public.articles a ON a.content_id = t.content_id
   WHERE md5(a.content) = t.new_md5;
  IF n_done <> 68 OR n_ok <> 68 THEN
    RAISE EXCEPTION 'e4a_check_failed: % notes changed and % as expected, expected 68 and 68', n_done, n_ok;
  END IF;
END $$;

SELECT 'b|repaired|notes|68|replacements|79|published|'
       || (SELECT count(*) FROM public.articles WHERE status = 'published');
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval): put back the content of
-- the 68 notes listed in Part A from the backup taken just before Part B
-- (one UPDATE per note, each only where md5(content) is the repaired md5 in
-- Part A). The adviser keeps the old content of every note in ab-control.
-- ----------------------------------------------------------------------------
