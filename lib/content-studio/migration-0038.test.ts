import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0038_note_repeated_titles.sql'), 'utf8')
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

describe('migration 0038 (repeated section titles in Content Studio notes, D391)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('757c61019cd2221b')
    expect(FILE.split('\n').length - 1).toBe(115)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('433c8387da85bcbc')
    expect(b.split('\n').length - 1).toBe(63)
  })

  it('changes only the content of Content Studio notes, and only a heading that repeats the title before it', () => {
    const b = partB(FILE)
    expect(b).toContain(`pat       constant text := '<h2>([^<\\n]*)</h2>\\n(<h([23]) class="ce-heading">([^<\\n]*)</h\\3>)';`)
    expect(b.match(/UPDATE public\.articles a SET content = c\b/g)).toHaveLength(1)
    expect(b).toContain('WHERE a.id = r.id AND a.blueprint IS NOT NULL AND md5(a.content) = md5(r.content);')
    expect(b).toContain('WHERE a.blueprint IS NOT NULL AND a.content ~ pat')
    expect(b).not.toMatch(/\b(DELETE|INSERT|GRANT|REVOKE|DROP|ALTER|TRUNCATE|updated_at|content_blocks)\b/)
  })

  it('checks every result and stops itself unless 1 to 50 notes need it', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'd391_check_failed: % lost % characters, expected exactly %'")
    expect(b).toContain("RAISE EXCEPTION 'd391_check_failed: % still has % repeated headings', r.content_id, n_left;")
    expect(b).toContain("RAISE EXCEPTION 'd391_stop: % notes to repair, expected 1 to 50', n_notes;")
    expect(b).toContain("SELECT 'b|repaired|notes|' || current_setting('d391.done')")
  })

  it('is listed once in the README, directly below 0037', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0038_note_repeated_titles.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0037_note_link_repairs.sql` |')).toBe(true)
  })
})
