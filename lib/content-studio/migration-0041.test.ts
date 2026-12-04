import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0041 (UP-1, D410): the history table that keeps a study note's old
// values before the Content Studio upgrades it in place. Server-only (D231, D404).
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0041_article_revisions.sql'), 'utf8')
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

describe('migration 0041 (the note history table)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('ffc112088e657bc8')
    expect(FILE.split('\n').length - 1).toBe(115)
    const b = partB(FILE)
    expect(sha16(b)).toBe('0a6b9c8e9f41479b')
    expect(b.split('\n').length - 1).toBe(57)
  })

  it('gives service_role SELECT and INSERT only, and nothing to the browser roles', () => {
    const b = partB(FILE)
    expect(b.match(/^GRANT .*$/gm)).toEqual(['GRANT SELECT, INSERT ON TABLE public.article_revisions TO service_role;'])
    expect(b.match(/^REVOKE .*$/gm)).toEqual(['REVOKE ALL ON TABLE public.article_revisions FROM anon, authenticated;'])
    expect(b).toContain('ALTER TABLE public.article_revisions ENABLE ROW LEVEL SECURITY;')
    expect(b).not.toMatch(/CREATE POLICY/)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|created|article_revisions|service_role_data|INSERT,SELECT|browser_rights|0|rls|true';")
  })

  it('accepts only an upgrade record with a well-formed ID, address and old values', () => {
    const b = partB(FILE)
    expect(b).toContain("CHECK (content_id ~ '^AB-ART-[0-9]{1,10}$')")
    expect(b).toContain("CHECK (reason = 'upgrade')")
    expect(b).toContain("CHECK (jsonb_typeof(previous) = 'object')")
  })

  it('stops itself if the table is already there or articles is missing', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'up1_stop: public.article_revisions already exists';")
    expect(b).toContain("RAISE EXCEPTION 'up1_stop: public.articles does not exist';")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('-- DROP TABLE public.article_revisions;')
    expect(FILE.split('\n').filter(l => /^DROP/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0040', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0041_article_revisions.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0040_question_explainers_server_rights.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D410)')
  })
})
