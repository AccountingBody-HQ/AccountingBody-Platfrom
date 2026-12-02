import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SUMMARY_COUNT_PATTERN } from '@/lib/content-engine/packs/assessment'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0035_question_set_summary_count_two.sql'), 'utf8')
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

/** The texts written between $t$ markers, in order. */
function texts(text: string): string[] {
  return Array.from(text.matchAll(/\$t\$(.*?)\$t\$/g), m => m[1])
}

describe('migration 0035 (no question count in two more set summaries, D381, D382)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('1591baa1eca421c4')
    expect(FILE.split('\n').length - 1).toBe(106)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('d11d39054e226dec')
    expect(b.split('\n').length - 1).toBe(49)
  })

  it('changes two sets only, and only their two summary columns', () => {
    const b = partB(FILE)
    expect(Array.from(b.matchAll(/^\s*UPDATE (\S+)/gm), m => m[1])).toEqual(['public.question_sets', 'public.question_sets'])
    expect(Array.from(b.matchAll(/WHERE content_id = '(AB-QZ-\d{5})' AND status = 'published'/g), m => m[1])).toEqual(['AB-QZ-00182', 'AB-QZ-00184'])
    expect(Array.from(b.matchAll(/^ {5}SET (\w+) =|^ {9}(\w+) =/gm), m => m[1] ?? m[2])).toEqual(['excerpt', 'seo_description', 'excerpt', 'seo_description'])
    expect(b).not.toMatch(/updated_at|DELETE|INSERT|ALTER|GRANT|REVOKE|DROP/)
  })

  it('the new summaries state no number of questions, and each is its old summary without the number', () => {
    const b = partB(FILE)
    const all = texts(b)
    const newExcerpts = [all[4], all[8]]
    for (const text of newExcerpts) expect(SUMMARY_COUNT_PATTERN.test(text)).toBe(false)
    expect(all[4]).toBe(all[0].replace(/^25 e/, 'E'))
    expect(all[8]).toBe(all[2].replace(/^Twenty e/, 'E'))
    expect(SUMMARY_COUNT_PATTERN.test(all[2])).toBe(true)
    expect(SUMMARY_COUNT_PATTERN.test(all[0])).toBe(true)
  })

  it('sets each seo_description by the publish rule', () => {
    const all = texts(partB(FILE))
    const rule = (s: string) => (s.length <= 160 ? s : s.slice(0, 160).replace(/\s+\S*$/, '...'))
    expect(all[5]).toBe(rule(all[4]))
    expect(all[9]).toBe(rule(all[8]))
  })

  it('is listed once in the README, directly below 0034', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0035_question_set_summary_count_two.sql` |'))
    expect(rows).toHaveLength(1)
    const at = lines.indexOf(rows[0])
    expect(lines[at - 1].startsWith('| `0034_question_set_summary_count.sql` |')).toBe(true)
    expect(rows[0]).toContain('**Not applied when committed; run once by the D382 database step after a fresh backup and before the D382 release is merged (D381, D382).')
  })
})
