# Database migrations

## The rule

**No schema change is applied by hand only.** Every change to the database —
a new column, an altered constraint, a new index, a backfill — gets a numbered
`.sql` file in this directory containing the exact DDL that was run, committed
in the same commit as the code that depends on it.

The change is run either in the Supabase SQL editor or, under the owner's
hands-free arrangement, from the Codespace with `psql`, always after a fresh
backup and the owner's approval of the exact change. The file is not a
substitute for running it. It is the record that the change happened, what it
was, and why.

## Why this exists

Before `0001_baseline.sql` (11 September 2026), this platform had **no
migration files at all**. Seven columns were added by hand in Session 4, one
more in Session 5, and the schema's only definition lived inside the Supabase
project. It could not be reviewed, diffed, rebuilt, or reproduced anywhere.

That was the single largest maintainability weakness in the system — flagged
across three consecutive handovers and never addressed. This directory is the
fix.

## Naming

```
0001_baseline.sql
0002_short_description_of_change.sql
0003_another_change.sql
```

Four-digit zero-padded prefix, incrementing, never reused. Lowercase
underscore-separated description. One logical change per file.

## What goes in a migration file

- A header comment: date, which session, and **why** — not just what.
- The exact DDL that was run against production.
- Where a change is destructive or irreversible, say so explicitly at the top.
- Where a change was applied to live data (a backfill, a status sweep), include
  the `UPDATE`/`SELECT` exactly as run, and record the row count it affected.

## Scope — important

The `public` schema is **shared** between AccountingBody, EthioTax, GPE and
HagerLand. It holds 50+ tables, most of which this platform does not own.

Migrations in this directory cover only the AccountingBody-owned tables:

```
jobs  job_providers  provider_runs  job_applications
employer_briefs  job_seeker_registrations  firms_applications
site_counts  job_similar  admin_recycle_bin
question_sets  questions  question_cases
question_explainers
article_revisions
```

`question_sets` (one row per practice question set: its title, web address,
status and the article it belongs to) is owned here (owner approval D339).

`questions` (the questions of each set, with their options, answer and
explanation) is owned here (owner approval D339).

`question_cases` (the case texts that scenario questions of a set refer to) is
owned here (owner approval D339).

`question_explainers` (added by `0039`: one teaching page per practice
question, with its own address, title, blocks, page HTML and quality record)
is owned here (owner approval D401). Only the Content Studio's publish route
writes it; the public explainer page and the sitemaps read it on the server.

`article_revisions` (added by `0041`: before the Content Studio upgrades an
existing study note, the note's old values are saved here, one row per
upgrade) is owned here (owner approval D410). Only the Studio's upgrade route
writes it (insert only); nothing public reads it.

`study_subjects` (added by `0042`: the one list of study subjects and exam
bodies, one row per subject with its fixed address part, name, description,
order and settings) is owned here (owner approval D442, D443). Only the admin
"Subjects" route writes it (insert and update, never delete); the site reads
it on the server.

`study_topics` and `qualification_papers` (added by `0047`: the study topics,
one row per topic under a subject with its fixed address part, name, order and
shown; and the exam papers, one row per paper of a qualification with its fixed
address part, code, name, stage, order, shown and its list of topics) are owned
here (owner approval D602-D605). Only the admin "Subjects" route writes them
(insert and update, never delete). The same migration adds `topics` (text[]) to
`articles` (at most 3) and `question_sets` (at most 2); the admin editors, the
Content Studio's note publish and the practice-set publish write it.

`scholarships` (added by `0050`: the scholarship directory, one row per listing
drafted from the provider's official page, with its fixed address part once
published, levels, fields, funding, destination, eligibility, dates, official
addresses and sources; no personal data) is owned here (owner approval D691,
D692). Only the admin "Scholarships" route writes it (insert and update, never
delete: a listing is archived); no public page reads it until SC-3.

`admin_recycle_bin` (added by `0027`) holds a full copy of anything the admin
area deletes or a Course Factory save replaces; only the admin routes write
it (`lib/recycle-bin.ts`), and each copy expires after 90 days.

`job_similar` (saved "Similar current roles" lists, one per job and site) was
added by `0020`. Its rows are written only by the nightly
`/api/cron/similar-jobs` route.

`site_counts` (pre-counted totals for public pages) was added by `0009`.
Its rows are written by `public.refresh_site_counts()`, which pg_cron job 3
runs every 10 minutes. Since `0011` the job writes both kinds of key from one
read of `jobs`:

- `jobs_browsable:<ab|et>`: plain-list totals
- `jobs_browsable:<ab|et>:country:<location_country>`: one-country totals

0009's `refresh_site_counts` body is superseded by `0011`.

Rule 6 stands: the HagerLand `hrlake` / `et.*` schemas are off-limits. Never
extend a migration here to touch another product's tables.

## Files

| File | What it records |
|---|---|
| `0001_baseline.sql` | Table baseline |
| `0002_rls_triggers_functions.sql` | RLS, triggers, functions, foreign keys |
| `0003_search_jobs_ranked.sql` | Ranked job search function |
| `0004_remove_ctr_from_ranking.sql` | Ranking without click-through rate |
| `0005_email_subscribers_pending.sql` | Pending email subscribers |
| `0006_active_job_countries.sql` | Countries with active jobs. Never applied on its own: the function did not exist until `0010` created it (11 Nov 2026) |
| `0007` | Unused number; left unused on purpose |
| `0008_saved_jobs.sql` | Saved jobs |
| `0009_site_counts_and_jobs_browsable_index.sql` | `site_counts` table, its refresh function, the newest-first jobs index and the 10-minute pg_cron schedule. Applied 11 Nov 2026 as three separate queries (the index must run alone). Checks and rollback: `proposed/2026-11-11-speed/` |
| `0010_search_jobs_ranked_v2_and_countries.sql` | Faster `search_jobs_ranked` (v2: the query is written out with the actual values on each call) and `get_active_job_countries`, as defined by `0006`. Applied 11 Nov 2026 as two separate queries. Checks, trial helpers and rollback: `proposed/2026-11-11-speed-2/` |
| `0011_refresh_site_counts_one_pass_with_countries.sql` | New `refresh_site_counts` body: plain-list and one-country totals from one read of `jobs` (replaces the `0009` body; the table, index and cron job stay as `0009` records them). Applied 11 Nov 2026 23:04 UTC as one query. Timing check, after-check and rollback: `proposed/2026-11-11-speed-3/` |
| `0012_backfill_job_country_from_location_text.sql` | Backfill of `jobs.location_country` from the last comma segment of `location_text`, for jobs imported before every country was recognised. Part A is a read-only preview, Part B the update, Part C the undo. No schema change. **Part B applied 14 Nov 2026 12:27:28 UTC** from the Codespace (`psql`, one transaction, after a fresh backup): 62 rows (54 active, 8 not), all stamped `updated_at = 2026-11-14 12:27:28.892284+00`. Undo only with the owner's approval: Part C with that stamp and expected count 62 |
| `0013_et_sitemap_index.sql` | **Applied 15 Nov 2026, 18:35 UTC.** A small index on `jobs` (`idx_jobs_et_sitemap`, about 1 MB) for the EthioTax job sitemap read: only jobs whose platform includes `et` and whose status is active or expired, in id order, carrying the four columns the sitemap needs. Part A is read-only pre-checks, Part B the index (run alone, outside a transaction), Part C a read-only verify, Part D the undo. No schema change other than the index. Applied once; do not run it again. |
| `0014_repair_job_country_display_strings.sql` | **Part B applied 15 Nov 2026, 21:02 UTC (3914 rows).** Repair of `jobs.location_country` for Adzuna jobs imported on 9 Sep 2026 that stored the provider's display text (for example a town) as the country: mapped to the real country by the stored value, the last segment of `location_text`, or the provider's single country. Undo: Part C with the private before-image CSV, only with the owner's approval |
| `0015_jobs_ai_duplicate_of_index.sql` | **Applied 17 Nov 2026, 09:18 UTC.** A small partial index on `jobs` (`idx_jobs_ai_duplicate_of`, 8 KB) on `ai_duplicate_of`, only for rows where it is set. `ai_duplicate_of` is a self foreign key (`ON DELETE SET NULL`): without this index every deleted job made the database scan the whole `jobs` table, and the daily retention cron's deletes ran past the API role's 8 s time limit. Run alone, outside a transaction (`CONCURRENTLY`). No schema change other than the index. Applied once; do not run it again. The undo is at the end of the file. |
| `0016_jobs_retention_due_index.sql` | **Applied 17 Nov 2026, 12:03 UTC.** A small partial index on `jobs` (`idx_jobs_retention_due`, 136 KB) on `closed_at`, only for imported jobs that are expired. The retention check in `/api/ops-status` and the daily retention cron look for expired imported jobs closed before a cutoff; without this index the database walked every expired job, and a fresh status answer could come close to its read time limit. Run alone, outside a transaction (`CONCURRENTLY`). No schema change other than the index. Applied once; do not run it again. The undo is at the end of the file. |
| `0017_anon_form_policies_and_truncate.sql` | **Record only - applied 17 Nov 2026, 13:04 UTC (D216).** Removed the 6 public INSERT rules (role anon, check true) on the four form tables and took TRUNCATE away from anon and authenticated on every public table (and for tables postgres creates later). The forms write with the server key. No rows changed. The file stops itself if run. The undo is at the end of the file. |
| `0018_retired_areas_removed.sql` | **Record only - applied 17 Nov 2026, 14:05 and 14:27 UTC (D220, D222).** Owner decision D214: the retired areas removed - HRLake (its area, the 13 et views and the function that read it, its 1 subscriber row), BirrBank, the empty ab and et areas, and the GPE rows. A backup run before each change. The file stops itself if run. Undo: restore from those backups (docs/RUNBOOK.md). |
| `0019_unused_public_tables_removed.sql` | **Record only - applied 17 Nov 2026, 19:11 and 20:18 UTC (D226, D230).** The 31 public tables nothing used (24 empty, then 7 more incl. the old account tables), two helper functions and two empty links removed; the sign-up function now only returns NEW. public now holds only the 25 tables the code uses. A backup run before each change. The file stops itself if run. Undo: restore from those backups (docs/RUNBOOK.md). |
| `0020_job_similar.sql` | **Applied 21 Nov 2026, 02:18:12 UTC (D279)**, from the Codespace (`psql`, one transaction, after a fresh backup). The empty table `job_similar`: one saved similar-jobs list per job and site (up to 6 ids), row level security on with no policy, rights for `service_role` only. Written only by `/api/cron/similar-jobs` (D277). Applied once; do not run it again (it stops itself if run). Undo (owner decision only): `DROP TABLE IF EXISTS public.job_similar;` |
| `0021_duplicate_adverts_counts_and_search.sql` | **Applied (see ab-control FINDINGS) (JD-1, D283).** Parts A and B found live on 25 Nov 2026. For hiding marked extra copies of one advert (`jobs.ai_duplicate_of`): Part A gives `refresh_site_counts` (same single read of `jobs`) extra `jobs_primary:<ab\|et>` and `jobs_primary:<ab\|et>:country:<location_country>` rows of live primaries, keeping every `jobs_browsable:` row as it is; Part B adds `search_jobs_ranked_primary`, the `0010` v2 search with one added condition (`ai_duplicate_of IS NULL`), same inputs, output and access. Each part one query, applied by an owner-approved database job after a fresh backup. `JOB_DUPLICATES_HIDDEN` had to stay off until it was applied. Undo at the end of the file |
| `0022_jobs_drop_raw_source_data.sql` | **Applied (see ab-control FINDINGS) (DL-1, D287).** The column was found gone on 25 Nov 2026. Removes the unused column `jobs.raw_source_data` (a copy of each provider's original job record, never shown; about 48 MB) with `lock_timeout` 3s. The code stopped naming the column in PR #83; to be applied by an owner-approved database job (DL-2) after a fresh backup, only after that PR was live. The drop rewrites no rows; the space comes back at the next `VACUUM FULL public.jobs` (DL-3). Undo (structure only; the data comes back only from the backup) in the file's comments |
| `0023_ops_database_size.sql` | **Applied at 17:48:13 UTC (date in ab-control; see FINDINGS) (LB-1, D287).** Found live on 25 Nov 2026. The function `public.ops_database_size()` (database size in bytes; SECURITY INVOKER, empty search path, EXECUTE for `service_role` only) read by the `database-size` check of `/api/ops-status`. One transaction with a self-check; to be applied by an owner-approved database job (M-85) after a fresh backup, BEFORE the LB-1 pull request was merged (until then the check answered `unknown`). Undo: `DROP FUNCTION IF EXISTS public.ops_database_size();` |
| `0024_provider_runs_drop_raw_response_sample.sql` | **Applied (see ab-control FINDINGS) (LB-1, D287).** The column was found gone on 25 Nov 2026. Removes the unused column `provider_runs.raw_response_sample` (one provider record per import run, never read) with `lock_timeout` 3s. To be applied by M-85 after a fresh backup, only after the LB-1 pull request was live (the code stopped writing it there). Undo (structure only) in the file's comments |
| `0025_jobs_drop_idx_employer_email.sql` | **Applied (see ab-control FINDINGS) (LB-1, D287).** The index was found gone on 25 Nov 2026. Removes the unused index `idx_jobs_employer_email` (0 scans; no code filters by that column). One statement, run alone outside a transaction (`CONCURRENTLY`). To be applied by M-85 after a fresh backup, after the merge. Undo in the file's comments |
| `0026_revoke_admin_update_field.sql` | **Record only - applied 23 Nov 2026, 14:12:19 UTC (D316).** Took the right to run the old helper function `public.admin_update_field` away from PUBLIC, anon and authenticated; the function itself and its `service_role` right are unchanged. No code uses it. Do not run it again (harmless if re-run). Undo in the file's comments |
| `0027_admin_recycle_bin.sql` | **Applied 23 Nov 2026, 15:28:43 UTC (BP-1, D315).** Table and function found live on 25 Nov 2026. Applied once; do not run it again (it stops itself if run). The empty table `admin_recycle_bin` (a full copy of anything the admin area deletes or a Course Factory save replaces, kept 90 days) and the function `public.admin_recycle_restore(uuid)` that puts one copy back in one transaction. Row level security on with no policy; table and function for `service_role` only. One transaction with a guard and self-checks; to be applied by an owner-approved database job after a fresh backup, BEFORE the BP-1 pull request was merged. Undo (removes every copy) in the file's comments |
| `0028_jobs_drop_public_read_policy.sql` | **Applied at 16:46:08 UTC (date in ab-control; see FINDINGS) (BP-2).** The policy was found gone on 25 Nov 2026. Removes the policy "Public read active jobs" (`0002`) on `public.jobs`, which nothing in the site uses (every read runs on the server with the secret key). One DROP POLICY; no table, row, grant or other policy changes; row level security stays on. One transaction with a guard and self-checks, run once as postgres through stdin by an owner-approved database job after a fresh backup, BEFORE or AFTER the BP-2 pull request is merged (the site does not use the policy). Undo (restores the `0002` policy exactly) in the file's comments |
| `0029_question_tables_guards.sql` | **Applied 25 Nov 2026, 15:18:19 UTC (M-102, after backup run 45642414685).** Applied once; do not run it again (it stops itself if run). Rules on the question tables (PQ-1e, D339): one practice set per article (a unique index on `question_sets.article_slug` for values that are not empty), answers A to D or empty (a check on `questions.correct_index`), and an index on `set_id` of `questions` and of `question_cases`. No row, column, policy or grant changed. One transaction with guards and exact self-checks, run once as postgres through stdin by an owner-approved database job after a fresh backup, BEFORE the PQ-1 pull request was merged. Undo in the file's comments |
| `0030_revoke_unused_browser_privileges.sql` | **Applied 27 Nov 2026, 21:10:35 UTC (PRIV-7, after backup run 46067860285).** Applied once; do not run it again (it stops itself if run). Removes the table rights of the roles anon and authenticated on seven tables the site reads and writes only on the server with the secret key: contact_submissions, email_subscribers, employer_briefs, firms_applications, help_requests, job_applications and job_seeker_registrations. No row, column, table, policy, function or row level security change; service_role and every other table keep their rights. One transaction with guards and self-checks, run once as postgres through stdin by an owner-approved database job after a fresh backup. Undo (owner decision only) in the file's comments |
| `0031_revoke_browser_privileges_content_tables.sql` | **Applied 28 Nov 2026, 00:59:12 UTC (PRIV-9, after backup run 46090192456).** Applied once; do not run it again (it stops itself if run). Removes the table rights of the roles anon and authenticated on fourteen more tables the site reads and writes only on the server with the secret key: articles, book_publications, course_chapters, course_lesson_articles, course_lessons, courses, job_providers, jobs, provider_errors, provider_runs, question_cases, question_sets, questions and social_posts; and tables that postgres creates later in the public schema no longer give those roles any right. No row, column, table, policy, function, sequence or row level security change; service_role and every other table keep their rights. One transaction with guards and self-checks, run once as postgres through stdin by an owner-approved database job after a fresh backup. Undo (owner decision only) in the file's comments |
| `0032_question_sets_on_both_sites.sql` | **Not applied when committed; run once by the E1a database step after the E1a release, after a fresh backup (D373 E). The outcome is recorded in ab-control.** Puts the 71 published practice sets that were saved for Accounting Body only on both sites: `question_sets.show_on_sites` from `{ab}` to `{ab,et}` on published sets with exactly `{ab}`, and nothing else (no other column, row, table, policy or grant; `updated_at` not touched). Part A is a read-only check, Part B the change (one transaction that stops itself on any other count and prints the changed ids for the private report), Part C the undo with those ids, only with the owner's approval |
| `0033_question_sets_registry.sql` | **Not applied when committed; run once by the E2 database step after a fresh backup and before the E2 release is merged (D373, D379). The outcome is recorded in ab-control.** Adds four empty columns to `question_sets` — `prompt_id`, `prompt_version`, `model`, `quality_score` — with four CHECK rules, for the Content Studio's quality record (which prompt made a set, which AI model, and the quality gate's score). No existing value, row, table, policy, grant or trigger changes; nothing is backfilled. Part A is a read-only check, Part B the change (one transaction that stops itself if a column already exists or a browser role has rights on the table), Part C the undo (owner approval only, together with a rollback of the E2 release). |
| `0034_question_set_summary_count.sql` | **Not applied when committed; run once by the D381 database step after a fresh backup and before the D381 release is merged (D381). The outcome is recorded in ab-control.** A practice set's summary does not state how many questions it has, because the site shows a few at a time: on the one published set `AB-QZ-00183` only, `question_sets.excerpt` loses its first word "Twenty " (the next letter becomes a capital) and `seo_description` is set from the new excerpt by the publish rule. No other column, row, table, policy or grant changes; `updated_at` is not touched. Part A is a read-only check (it also counts, read-only, the other published sets whose summary states a number of questions), Part B the change (one transaction that stops itself unless exactly that one set matches and prints the old values for the private report), Part C the undo with those values, only with the owner's approval. |
| `0035_question_set_summary_count_two.sql` | **Not applied when committed; run once by the D382 database step after a fresh backup and before the D382 release is merged (D381, D382). The outcome is recorded in ab-control.** The two other published practice sets whose summary stated a number of questions, `AB-QZ-00182` and `AB-QZ-00184`, get the summaries the owner approved (the number removed, nothing else): `question_sets.excerpt` and `seo_description` (by the publish rule), each only if both its old values are exactly as read on 2 Dec 2026. No other column, row, table, policy or grant changes; `updated_at` is not touched. Part A is a read-only check, Part B the change (one transaction that stops itself unless both sets still have their old summaries), Part C the undo, only with the owner's approval. |
| `0036_articles_engine_registry.sql` | **Not applied when committed; run once by the E3 database step after a fresh backup and before the E3 release is merged (D373, D383). The outcome is recorded in ab-control.** Adds seven empty columns to `articles` — `content_blocks` (the blocks a Content Studio note was written in; the page itself stays the safe HTML in `content`), `blueprint`, `prompt_id`, `prompt_version`, `model`, `quality_score` and `valid_as_at` — with six CHECK rules, for the record of study notes and guides made in the Content Studio. No existing value, row, table, policy, grant or trigger changes; nothing is backfilled and no column has a default. Part A is a read-only check (it also counts, read-only, the published notes per study category), Part B the change (one transaction that stops itself if a column already exists or a browser role has rights on the table), Part C the undo (owner approval only, together with a rollback of the E3 release). |
| `0037_note_link_repairs.sql` | **Not applied when committed; run once by the E4a database step after a fresh backup and before the E4a release is merged (D373 batch E4, D389). The outcome is recorded in ab-control.** Repairs 83 links in 68 published study notes that pointed to notes that do not exist: 78 now point to the existing note on the same subject and 5 are removed with their words kept. Only the `content` column of those 68 notes changes, only at the 79 listed link texts, and only if each note is exactly as read on 2 Dec 2026 (checked by md5 before and after); `updated_at` is not touched. Part A is a read-only check (it also counts broken note links: 83 before, 0 after), Part B the change (one transaction that stops itself if anything differs), Part C the undo (restore the 68 notes' content from the backup taken just before; owner approval only). |
| `0038_note_repeated_titles.sql` | **Not applied when committed; run once by the D391 database step after a fresh backup and before the D391 release is merged (D391). The outcome is recorded in ab-control.** In notes made by the Content Studio (`blueprint` is set), removes a heading that comes straight after a section title and only repeats it (ignoring case, runs of spaces and a closing colon or full stop), with the line break before it, so each title shows once; the result is exactly what the D391 renderer writes for the same answer. Only the `content` column of those notes changes; `content_blocks` and `updated_at` are not touched; notes not made by the Content Studio are never touched. Part A is a read-only check (it counts the notes and repeated headings, and lists each Content Studio note's md5), Part B the change (one transaction that checks every note's result and stops itself unless 1 to 50 notes need it), Part C the undo (restore those notes' content from the backup taken just before; owner approval only). |
| `0039_question_explainers.sql` | **Not applied when committed; run once by the E4b-1 database step after a fresh backup and before the E4b-1 release is merged (D401). The outcome is recorded in ab-control.** Adds ONE new, empty table `question_explainers` (one explainer page per practice question: its set, address, title, summary, page HTML, blocks, quality record, status and dates) with fourteen rules (one explainer per question, one address per set, formats and ranges), row level security on with no policy, and no rights for the browser roles anon and authenticated. No existing table, row, column, policy, grant or trigger changes. Part A is a read-only check, Part B the change (one transaction that stops itself if the table already exists and checks its own result), Part C the undo (owner approval only, together with a rollback of the E4b-1 release). |
| `0040_question_explainers_server_rights.sql` | **Not applied when committed; run once by the E4b-1 database step after a fresh backup and after 0039, before the E4b-1 release is merged (D404).** Gives the site's server role (service_role) SELECT and INSERT on `question_explainers` — since D231 the Data API does not expose new tables automatically, so every new table needs its rights given explicitly. No UPDATE or DELETE, no right for anon or authenticated, nothing else changes; the Data API reloads its schema at COMMIT. Part A is a read-only check, Part B the change (one transaction that stops itself unless the table exists with no server or browser rights, and checks its own result), Part C the undo (owner approval only, together with a rollback of the E4b-1 release). |
| `0041_article_revisions.sql` | **Not applied when committed; run once by the UP-1 database step after a fresh backup and before the UP-1 release is merged (D410).** Creates the empty table `article_revisions` (one row per study-note upgrade: the note's ID and address, the reason, and the old values of the columns the upgrade overwrites as one JSON object), row level security on with no policy, no right for the browser roles, and for the server role (service_role) exactly SELECT and INSERT in the same file (D231, D404, D405). Part A is a read-only check, Part B the change (one transaction that stops itself if the table exists and checks its rights before COMMIT), Part C the undo (drop the table; owner approval only, with a rollback of the UP-1 release). |
| `0042_study_subjects.sql` | **Not applied when committed; run once by the S-1a database step after a fresh backup and before the S-1a release is merged (D442, D443).** Creates the table `study_subjects` (one row per study subject or exam body: its address part, fixed once saved, its kind, name, short description, order, shown, mock exam and AI writing rules) filled with the 15 rows the code held before S-1 (11 subjects, 4 exam bodies), row level security on with no policy, no right for the browser roles, and for the server role (service_role) exactly SELECT, INSERT and UPDATE in the same file (no DELETE: a subject is hidden, never deleted; D231, D404, D405). Part A is a read-only check, Part B the change (one transaction that stops itself if the table exists and checks its rows and rights before COMMIT), Part C the undo (drop the table; owner approval only, with a rollback of the S-1a release). |
| `0043_article_labels.sql` | **Not applied when committed; run once by the LF-1 database step after a fresh backup and before the LF-1 release is merged (D499, D501).** Adds one column to `articles`, `labels` (a list of short lower-case words saying where else the item appears; the first label is `latest`, for the home page's "Latest from ..." section and the Articles page), empty for every row (constant default `'{}'`, so no row is rewritten), with one CHECK rule on its form. No existing value, row, table, policy, grant or trigger changes; nothing is backfilled. Part A is a read-only check, Part B the change (one transaction that stops itself if the column exists, a browser role has rights on the table or the server role lacks SELECT, INSERT or UPDATE, and checks the column, rule and rights before COMMIT), Part C the undo (owner approval only, together with a rollback of the LF-1 release). |
| `0044_qualification_fields.sql` | **Not applied when committed; run once by the QF-1 database step after a fresh backup and before the QF-1 release is merged (D518, D523).** Adds four columns to `study_subjects` for the qualifications (exam-body rows): `market`, `full_name`, `pathway` (the stages, in order) and `badge_colour`, each with a constant default (no row is rewritten by the ALTER), with five CHECK rules (a subject has none of the four; an exam body has its market); then sets them for today's four exam bodies (acca, cima, icaew, aat). No other value, row, table, policy, grant or trigger changes. Part A is a read-only check, Part B the change (one transaction that stops itself if a column or rule exists, the exam bodies are not exactly today's four, a browser role has rights on the table or the server role lacks SELECT, INSERT or UPDATE, and checks columns, rules, values and rights before COMMIT), Part C the undo (owner approval only, together with a rollback of the QF-1 release). |
| `0045_article_regions.sql` | **Not applied when committed; run once by the QF-3 database step after a fresh backup and before the QF-3 release is merged (D532, D536).** Adds one column to `articles`: `regions` (the markets a study note is for; empty = all regions), with a constant default (no row is rewritten by the ALTER) and one CHECK rule (only the four market codes, each once); then sets the regions of 50 named published notes from the owner-approved sort (28 US, 17 IFRS = UK & International, Canada, Australia & New Zealand, 5 UK & International). No other value, row, table, policy, grant or trigger changes. Part A is a read-only check, Part B the change (one transaction that stops itself if the column or rule exists, the 50 named notes are not all published, a browser role has rights on the table or the server role lacks SELECT, INSERT or UPDATE, and checks the column, rule, values and rights before COMMIT), Part C the undo (owner approval only, together with a rollback of the QF-3 release). |
| `0046_bookkeeping_lesson_addresses.sql` | **Not applied when committed; run once by the W3-5b database step after a fresh backup, after the W3-5b commit and before that commit was pushed (D570, D575, D576); applied 16 Dec 2026, 23:09 UTC.** Gives the 18 lessons of the course `bookkeeping-essentials-recording-financial-transactions` the house address pattern: `test-3-chN-l1` becomes `bookkeeping-essentials-recording-financial-transactions-chN-l1` (N = 1 to 18). Only the `slug` of those 18 `course_lessons` rows changes; no other value, row, table, policy, grant or trigger changes. The release forwards each old address permanently (308), keeps visitors' saved progress, and reads the course pages under new cache keys. Part A is a read-only check, Part B the change (one transaction that stops itself unless the course exists once, has exactly 18 lessons, all 18 at the old addresses and none of the new addresses is taken anywhere, and checks 18 moved, 0 old left and 18 new before COMMIT), Part C the undo (owner approval only, together with a rollback of the W3-5b release). |
| `0047_topics_and_papers.sql` | **Not applied when committed; run once by the TP-1 database step after a fresh backup and before the TP-1 release is merged (D602-D605).** Creates two tables: `study_topics` (one row per study topic: its address part, fixed once saved, its subject (a subject row of `study_subjects`), name, order and shown), filled with the 152 approved topics; and `qualification_papers` (one row per exam paper: its address part, fixed once saved, its qualification (an exam-body row of `study_subjects`), code, name, stage, order, shown and its topic list, empty until set in admin), filled with 82 papers (65 shown; 17 that start in 2027 hidden, D603). Both have row level security on with no policy, no right for the browser roles, and exactly SELECT, INSERT and UPDATE for service_role (nothing is deleted). Adds `topics` (text[], default empty, so no row is rewritten) to `articles` (at most 3) and `question_sets` (at most 2), each with one CHECK rule (addresses only, no empty or missing item, one dimension). No other table, row, policy, grant or trigger changes. Part A is a read-only check, Part B the change (one transaction that stops itself unless neither table nor column exists, every subject and exam-body row it needs exists and the browser roles hold no right on `articles` or `question_sets`, and checks 152 topics, 82 papers (65 shown), the rights, row level security, no policy and no tagged row before COMMIT), Part C the undo (owner approval only, together with a rollback of the TP-1 release). |
| `0048_tag_topics.sql` | **Not applied when committed; run once by the TP-2b database step after a fresh backup and before the TP-2b release is merged (D602, D603, D613–D617).** Data only: adds 6 rows to `study_topics` (152 → 158; five topics on no exam paper and `business-law-insolvency`), sets `topics` on all 82 `qualification_papers` rows, on 2,022 published `articles` and on 184 published `question_sets` (each was empty), as read on 18 Dec 2026. Only the `topics` column changes (no trigger on either table; `updated_at` and every other column keep their values). No table, column, policy, grant or trigger change. Part A is a read-only check, Part B the change (one transaction that stops itself unless every listed note, set and paper exists, is published (notes and sets) and has no topics, there are exactly 152 topics and no trigger; and checks every row as listed, 158 topics and no other note tagged before COMMIT), Part C the undo (owner approval only; clears every topic list and removes the 6 topics). |
| `0049_us_gaap_topic.sql` | **Not applied when committed; run once by the TP-3 database step after a fresh backup and before the TP-3 release is merged (D618, D619, D621, D622).** Data only: adds 1 row to `study_topics` (158 → 159: `us-gaap-financial-reporting`, "US GAAP: financial reporting", under `financial-accounting`); makes it the only topic of three published notes written under US GAAP (each checked to hold its one IFRS topic first); adds it as the first topic of the hidden `us-cpa-far` paper. No schema, rights, address or `updated_at` change. Undo: Part C (owner approval only). |
| `0050_scholarships.sql` | **Not applied when committed; run once by the SC-1 database step after a fresh backup and before the SC-1 release is merged (D691, D692).** Creates the EMPTY table `scholarships` (one row per scholarship listing; no personal data) with CHECK rules for its address part, title, provider, kind, status, levels, fields, funding, text lengths, destination region, upper-case two-letter country codes, opening month, https-only addresses, sources (a list) and publishing (a published listing has a publish time, a summary and at least one source), four indexes, row level security on with no policy, no right for the browser roles, and exactly SELECT, INSERT and UPDATE for service_role (nothing is deleted). No other table, row, policy, grant or trigger changes. Part A is a read-only check, Part B the change (one transaction that stops itself if the table exists and checks rights, row level security, no policy and no rows before COMMIT), Part C the undo (owner approval only, together with a rollback of the SC-1 release). |
| `0051_scholarships_first_batch.sql` | **Not applied when committed; run once by the SC-2 database step after a fresh backup and before the SC-2 release is merged (D691, D692, D703, D705, D706).** Data only: adds the first 29 scholarship listings to `scholarships`, each researched on 20 Dec 2026 from the provider's own official pages, all with status `pending_review` (waiting for review in the admin; no page reads the table until SC-3), `last_checked_at` 20 Dec 2026, no publish time. No other row, table, column, policy, grant or trigger changes; no personal data. Part A is a read-only check, Part B the change (one transaction that stops itself if any of the 29 already exists or the table has a trigger, and checks the count, the status, the number open to Ethiopia (16) and a fingerprint of every value before COMMIT), Part C the undo (owner approval only; removes only those still waiting for review and never published). |
| `0052_scholarships_publish_first_batch.sql` | **Not applied when committed; run once by the SC-3 database step after a fresh backup and before the SC-3 release is merged (D706, D709).** Data only: the 29 listings added by 0051 move from `pending_review` to `published` (publish time and change time = the time of the step), so the public scholarship pages, their entry points and the listings go live together. Part B first re-checks the 0051 fingerprint of every value of the 29 rows (stops if any listing changed, was published or is missing), then checks the count, the status, the new fingerprint and the 16 open to Ethiopia before it commits. No other row, table, column, policy, grant or trigger changes; no personal data. Part A is a read-only check; Part C (owner approval only) puts the 29 back to waiting for review. |
| `0053_scholarships_link_check.sql` | **Not applied when committed; run once by the SC-4 database step after a fresh backup and before the SC-4 release is merged (D714, D715).** Schema only, additive: `public.scholarships` gains `link_checked_at timestamptz` (NULL = never checked) and `link_fail_count smallint NOT NULL DEFAULT 0` (0 to 100) for the automatic link check of the published scholarships; `link_ok` keeps the last result and `last_checked_at` stays the day a person checked the facts. Part B stops if either column exists, if the table does not have its 31 columns or has a trigger; after the change it checks both columns are as designed, that no row changed (count and a hash of id, status and change time), the rights (server role INSERT, SELECT, UPDATE; browser roles none) and tells the API to reload its schema. No personal data. Part A is a read-only check; Part C (owner approval only, after the code is rolled back) drops the two columns. |
| `0054_scholarships_page_fingerprint.sql` | **Not applied when committed; run once by the SC-5 database step after a fresh backup and before the SC-5 release is merged (D722–D724).** Schema only, additive: `public.scholarships` gains `page_fingerprint text` and `page_fingerprint_reviewed text` (each NULL or 32 lower-case hex characters): a short fingerprint of the official page's visible text at the latest daily check and at the admin's last approved review, so a changed page can be flagged for review; the page text itself is never stored. Part B stops if either column exists, if the table does not have its 33 columns or has a trigger; after the change it checks both columns are as designed, that no row changed (count and a hash of id, status, change time and link-check time), the rights (server role INSERT, SELECT, UPDATE; browser roles none) and tells the API to reload its schema. No personal data. Part A is a read-only check; Part C (owner approval only, after the code is rolled back) drops the two columns. |
| `0060_course_system_records.sql` | **Not applied when committed; run once by the MA1 database step after a fresh backup and before the MA1 release was merged (25 Dec 2026).** Schema only, additive: `public.courses` gains `kind` (empty, or `planned`); six EMPTY tables for the course system — `course_designs`, `content_sources`, `content_source_uses`, `media_items`, `content_family_links`, `production_jobs` — with row security on, no policy and the server role alone. No row changed. |
| `0061_course_system_gate.sql` | **Not applied when committed; run once by the MG1 database step after a fresh backup and before the MG1 release was merged (25 Dec 2026).** No row changed: the policy `Public read access` is removed from the four course tables (row security stays on); `course_designs` — a draft has no approval date and an approved design has one; `content_sources` — an address is kept once; `media_items` — a made item names its file, and a file is named once; the recycle bin's restore function refuses a copy that belongs to a planned course. |
| `0062_course_planner.sql` | **Not applied when committed; run once by the MB2B database step after a fresh backup and before the MB2B release is merged.** No row changes: two EMPTY tables, `course_plans` and `course_sources` (row security on, no policy, the server role alone); `public.courses` — a planned course is never `published`; seven functions that are the only way a planned course, its plan, its designs and its sources are written; one trigger function on the four course tables and `articles` that stops every other change of a planned course, its rows and a lesson item (an ordinary course and article are untouched); the restore function compares ids without case, refuses a saved link of a lesson item, and has a code of its own for a planned course. Part B stops if a planned course or a lesson item exists, if a trigger stands on the five tables, or if 0061 is not applied. |

## Compare with the live database before any replace

Before any future `CREATE OR REPLACE` of a function recorded here, compare the
live definition with the repository by fingerprint first (the md5 and length
of `pg_proc.prosrc`). Do not assume the repository text is what is live.

Known case: before `0010`, the live `search_jobs_ranked` was the `0004` body
with Windows-style (CRLF) line endings: md5 `9309125892ecddec6014de33e7529552`,
length 3463. The file in this directory has Unix-style (LF) endings: md5
`aad246bd049e61611aed2c5391fdabb3`, length 3389. Same logic, different
fingerprint. The `0010` header gives both fingerprints for its v2 body.

`refresh_site_counts` (live text has CRLF line endings in both cases):

| Body | md5 (CRLF) | Length |
|---|---|---|
| `0009` (live until 11 Nov 2026 23:04 UTC) | `ec9c609a0df3f9e685acc84a0144e4b8` | 507 |
| `0011` (live since then) | `f5a0f31a2f07fac7c832745d2b301607` | 1914 |

The LF fingerprints of both bodies are in the `0011` header.

## pg_cron jobs

Scheduled jobs inside the database, as found on 11 Nov 2026:

| jobid | Name | Schedule | Recorded in |
|---|---|---|---|
| 1 | `delete-unverified-candidates` | `0 2 * * *` | Not in these migrations. Pre-existing; to be captured in the Phase 4 schema capture |
| 2 | `delete-unconfirmed-briefs` | `0 2 * * *` | Not in these migrations. Pre-existing; to be captured in the Phase 4 schema capture |
| 3 | `refresh-site-counts` | `*/10 * * * *` | `0009` (job and command); the function it calls has the `0011` body |

## Known gaps in the baseline

`0001_baseline.sql` does not yet capture RLS policies, triggers, functions,
sequences or extensions. It is sufficient to review and reason about the
schema in code; it is **not** yet sufficient for a true from-scratch rebuild.
Closing those gaps is a tracked follow-up.
