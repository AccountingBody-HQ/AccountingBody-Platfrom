import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0044 (QF-1, D518, D523): four qualification columns on
// study_subjects, five rules, values for today's four exam bodies. No grant,
// policy or other row changes.
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0044_qualification_fields.sql'), 'utf8')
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

describe('migration 0044 (qualification fields)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('8b359b076782e126')
    expect(FILE.split('\n').length - 1).toBe(189)
    const b = partB(FILE)
    expect(sha16(b)).toBe('efa066d515f7f6e8')
    expect(b.split('\n').length - 1).toBe(121)
  })

  it('adds four columns with constant defaults and five rules on study_subjects only', () => {
    const b = partB(FILE)
    for (const col of ["ADD COLUMN market       text   NOT NULL DEFAULT ''", "ADD COLUMN full_name    text   NOT NULL DEFAULT ''",
      "ADD COLUMN pathway      text[] NOT NULL DEFAULT '{}'::text[]", "ADD COLUMN badge_colour text   NOT NULL DEFAULT ''"]) expect(b).toContain(col)
    expect(b.match(/ADD COLUMN/g)).toHaveLength(4)
    expect(b.match(/ADD CONSTRAINT/g)).toHaveLength(5)
    expect(b.match(/^ALTER TABLE .*$/gm)).toEqual(['ALTER TABLE public.study_subjects', 'ALTER TABLE public.study_subjects'])
    expect(b).not.toMatch(/^(GRANT|REVOKE|CREATE|DROP|INSERT|DELETE|TRUNCATE)\b/m)
    expect(b.match(/^UPDATE public\.study_subjects SET/gm)).toHaveLength(4)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|added|columns|4|rules|5|bodies_set|4|rows|'")
  })

  it('holds the same choices as the code', () => {
    const b = partB(FILE)
    expect(b).toContain("CHECK (market IN ('', 'uk-international', 'us', 'canada', 'australia-nz'))")
    expect(b).toContain("CHECK (badge_colour IN ('', 'blue', 'sky', 'teal', 'red', 'green', 'purple', 'amber'))")
    expect(b).toContain('CHECK (char_length(full_name) <= 120 AND full_name = btrim(full_name))')
    expect(b).toContain('CHECK (cardinality(pathway) <= 8')
    expect(b).toContain('cardinality(string_to_array(array_to_string(pathway, chr(31)), chr(31))) = cardinality(pathway)')
  })

  it('stops itself on anything unexpected and checks before COMMIT', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'qf1_stop: % new columns and % new rules already exist, expected 0 and 0', n_cols, n_rules;")
    expect(b).toContain(`RAISE EXCEPTION 'qf1_stop: exam bodies are "%", expected "aat,acca,cima,icaew"', bodies;`)
    expect(b).toContain("RAISE EXCEPTION 'qf1_stop: service_role has % of SELECT, INSERT, UPDATE on study_subjects, expected 3', n_server;")
    expect(b).toContain('IF n_cols <> 4 OR n_rules <> 5 OR n_set <> 4 OR n_subj <> 0 OR n_rights <> 0 OR n_colr <> 0 OR n_server <> 3 THEN')
    expect(b).toContain("SET LOCAL lock_timeout = '3s';")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C —'))).toContain('--   DROP COLUMN market;')
    expect(FILE.split('\n').filter(l => /^(DROP|DELETE|TRUNCATE)/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0043', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0044_qualification_fields.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0043_article_labels.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D518, D523)')
  })
})
