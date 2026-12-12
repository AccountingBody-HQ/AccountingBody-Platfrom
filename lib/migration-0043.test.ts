import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0043 (LF-1, D499, D501): one column, articles.labels, empty for
// every row, with one rule on its form. No grant, policy or row changes.
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0043_article_labels.sql'), 'utf8')
const README = readFileSync(path.join(ROOT, 'migrations', 'README.md'), 'utf8')

function sha16(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

/** Part B as `sed -n '/^BEGIN;/,/^COMMIT;/p'` extracts it. */
function partB(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^BEGIN;/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return lines.slice(start, end + 1).join('\n') + '\n'
}

describe('migration 0043 (article labels)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('c4ca46d67f9faf49')
    expect(FILE.split('\n').length - 1).toBe(147)
    const b = partB(FILE)
    expect(sha16(b)).toBe('2bf56635dc69a752')
    expect(b.split('\n').length - 1).toBe(80)
  })

  it('adds one column with a constant empty default and one rule, and nothing else', () => {
    const b = partB(FILE)
    expect(b).toContain("  ADD COLUMN labels text[] NOT NULL DEFAULT '{}'::text[],")
    expect(b).toContain('  ADD CONSTRAINT articles_labels_format')
    expect(b.match(/^ALTER TABLE .*$/gm)).toEqual(['ALTER TABLE public.articles'])
    expect(b.match(/ADD COLUMN/g)).toHaveLength(1)
    expect(b).not.toMatch(/^(GRANT|REVOKE|CREATE|DROP|UPDATE|INSERT|DELETE|TRUNCATE)\b/m)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|added|labels|rule|1|labelled|0|articles|'")
  })

  it('keeps the stored form tidy: at most ten short lower-case words', () => {
    const b = partB(FILE)
    expect(b).toContain('CHECK (cardinality(labels) <= 10')
    expect(b).toContain("array_to_string(labels, ',', '!') ~ '^([a-z][a-z-]{0,29}(,[a-z][a-z-]{0,29})*)?$'")
    expect(b).toContain("cardinality(string_to_array(array_to_string(labels, ',', '!'), ',')) = cardinality(labels)")
  })

  it('stops itself if the column is there, a browser role has rights or the server role lacks rights; checks before COMMIT', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'lf1_stop: labels column % and rule % already exist, expected 0 and 0', n_cols, n_rules;")
    expect(b).toContain("RAISE EXCEPTION 'lf1_stop: % browser table rights and % column rights on articles, expected 0', n_rights, n_colr;")
    expect(b).toContain("RAISE EXCEPTION 'lf1_stop: service_role has % of SELECT, INSERT, UPDATE on articles, expected 3', n_server;")
    expect(b).toContain('IF n_cols <> 1 OR n_rules <> 1 OR n_labelled <> 0 OR n_rights <> 0 OR n_colr <> 0 OR n_server <> 3 THEN')
    expect(b).toContain("SET LOCAL lock_timeout = '3s';")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('--   DROP COLUMN labels;')
    expect(FILE.split('\n').filter(l => /^(DROP|DELETE|TRUNCATE)/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0042', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0043_article_labels.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0042_study_subjects.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D499, D501)')
  })
})
