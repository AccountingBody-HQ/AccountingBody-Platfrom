import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SUMMARY_COUNT_PATTERN } from '@/lib/content-engine/packs/assessment'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0034_question_set_summary_count.sql'), 'utf8')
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

describe('migration 0034 (no question count in one set summary, D381)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('c15c702f2d392989')
    expect(FILE.split('\n').length - 1).toBe(131)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('3be4d5bba8bb8571')
    expect(b.split('\n').length - 1).toBe(67)
  })

  it('changes one set only, and only its two summary columns', () => {
    const b = partB(FILE)
    expect(Array.from(b.matchAll(/^\s*UPDATE (\S+)/gm), m => m[1])).toEqual(['public.question_sets'])
    const from = b.indexOf('SET excerpt')
    const set = b.slice(from, b.indexOf('FROM d381_target t', from))
    expect(Array.from(set.matchAll(/(?:SET|,)\s*(\w+) =/g), m => m[1])).toEqual(['excerpt', 'seo_description'])
    expect(b).toContain("WHERE content_id = 'AB-QZ-00183';")
    expect(b).toContain("AND q.content_id = 'AB-QZ-00183'")
    expect(b).not.toMatch(/updated_at|DELETE|INSERT|ALTER|GRANT|REVOKE|DROP (?:TABLE|COLUMN|POLICY|INDEX|CONSTRAINT)/)
  })

  it('uses the same count rule as the gate (PostgreSQL form of SUMMARY_COUNT_PATTERN)', () => {
    const pg = SUMMARY_COUNT_PATTERN.source.replace(/\\b/g, '\\y').replace(/\(\?:/g, '(')
    const found = Array.from(FILE.matchAll(/~\* '([^']+)'/g), m => m[1])
    expect(found).toHaveLength(4)
    for (const pattern of found) expect(pattern).toBe(pg)
    expect(SUMMARY_COUNT_PATTERN.flags).toBe('i')
  })

  it('is listed once in the README, directly below 0033', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0034_question_set_summary_count.sql` |'))
    expect(rows).toHaveLength(1)
    const at = lines.indexOf(rows[0])
    expect(lines[at - 1].startsWith('| `0033_question_sets_registry.sql` |')).toBe(true)
    expect(rows[0]).toContain('**Not applied when committed; run once by the D381 database step after a fresh backup and before the D381 release is merged (D381).')
  })
})
