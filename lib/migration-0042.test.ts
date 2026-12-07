import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0042 (S-1a, D442, D443): the one list of study subjects and exam
// bodies, filled with the 15 rows the code held before S-1. Server-only (D231, D404).
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0042_study_subjects.sql'), 'utf8')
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

describe('migration 0042 (the subjects list)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('fdaf73d37f063f3e')
    expect(FILE.split('\n').length - 1).toBe(144)
    const b = partB(FILE)
    expect(sha16(b)).toBe('c28d310bdd213ac6')
    expect(b.split('\n').length - 1).toBe(82)
  })

  it('gives service_role SELECT, INSERT and UPDATE only (never DELETE), and nothing to the browser roles', () => {
    const b = partB(FILE)
    expect(b.match(/^GRANT .*$/gm)).toEqual(['GRANT SELECT, INSERT, UPDATE ON TABLE public.study_subjects TO service_role;'])
    expect(b.match(/^REVOKE .*$/gm)).toEqual(['REVOKE ALL ON TABLE public.study_subjects FROM anon, authenticated;'])
    expect(b).toContain('ALTER TABLE public.study_subjects ENABLE ROW LEVEL SECURITY;')
    expect(b).not.toMatch(/CREATE POLICY/)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|created|study_subjects|rows|15|service_role_data|INSERT,SELECT,UPDATE|browser_rights|0|rls|true';")
  })

  it('accepts only well-formed addresses, kinds, names and orders', () => {
    const b = partB(FILE)
    expect(b).toContain("CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60)")
    expect(b).toContain("CHECK (kind IN ('subject', 'exam-body'))")
    expect(b).toContain('CHECK (char_length(name) BETWEEN 1 AND 60 AND name = btrim(name))')
    expect(b).toContain('CHECK (sort_order BETWEEN 1 AND 999)')
  })

  it('stops itself if the table is already there, and checks its rows and rights before COMMIT', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 's1a_stop: public.study_subjects already exists';")
    expect(b).toContain('OR n_rows <> 15 OR n_subjects <> 11 OR n_mock <> 8')
    expect(b).toContain("IF server_rights IS DISTINCT FROM 'INSERT,SELECT,UPDATE'")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('-- DROP TABLE public.study_subjects;')
    expect(FILE.split('\n').filter(l => /^(DROP|DELETE|TRUNCATE)/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0041', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0042_study_subjects.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0041_article_revisions.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D442, D443)')
  })
})
