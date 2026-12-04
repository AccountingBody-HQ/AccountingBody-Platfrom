import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0040 (E4b-1, D404): the server role's rights on the explainer
// table, given explicitly because the Data API exposes no new table by itself (D231).
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0040_question_explainers_server_rights.sql'), 'utf8')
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

describe('migration 0040 (the server rights on the explainer table)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('163dfd93393abfd2')
    expect(FILE.split('\n').length - 1).toBe(110)
    const b = partB(FILE)
    expect(sha16(b)).toBe('e23ba5ba85ed2311')
    expect(b.split('\n').length - 1).toBe(49)
  })

  it('gives service_role SELECT and INSERT only, and nothing to anyone else', () => {
    const b = partB(FILE)
    expect(b.match(/^GRANT .*$/gm)).toEqual(['GRANT SELECT, INSERT ON TABLE public.question_explainers TO service_role;'])
    expect(b.replace(/'(SELECT|INSERT|UPDATE|DELETE)'/g, '')).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|CREATE|DROP|ALTER|REVOKE|INSERT INTO)\b/)
    expect(b).toContain("IF server_rights IS DISTINCT FROM 'INSERT,SELECT' OR n_browser <> 0")
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|granted|question_explainers|service_role_data|INSERT,SELECT|browser_rights|0';")
    // Only the four data rights are checked; the four non-data rights the platform gives (MAINTAIN, REFERENCES,
    // TRIGGER, TRUNCATE; found live 4 Dec) are left as they are.
    expect(b.match(/a\.privilege_type IN \('SELECT', 'INSERT', 'UPDATE', 'DELETE'\)/g)).toHaveLength(2)
  })

  it('stops itself unless the table exists with no rights yet', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'e4b1g_stop: public.question_explainers does not exist (migration 0039 first)';")
    expect(b).toContain("RAISE EXCEPTION 'e4b1g_stop: server data rights %, browser rights % (expected 0 and 0)', n_server, n_browser;")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('-- REVOKE SELECT, INSERT ON TABLE public.question_explainers FROM service_role;')
    expect(FILE.split('\n').filter(l => /^REVOKE/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0039', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0040_question_explainers_server_rights.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0039_question_explainers.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D404)')
  })
})
