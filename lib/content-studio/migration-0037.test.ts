import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0037_note_link_repairs.sql'), 'utf8')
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

/** The plan's rows: (content_id, old_md5, new_md5) and (content_id, ord, old_text, new_text). */
function plan(b: string) {
  const notes = Array.from(b.matchAll(/^ {2}\('(AB-ART-\d{5})', '([0-9a-f]{32})', '([0-9a-f]{32})'\)[,;]$/gm), m => m[1])
  const pairs = Array.from(b.matchAll(/^ {2}\('(AB-ART-\d{5})', (\d+), \$t\$(.*?)\$t\$, \$t\$(.*?)\$t\$\)[,;]$/gm), m => ({ id: m[1], ord: Number(m[2]), old: m[3], neu: m[4] }))
  return { notes, pairs }
}

describe('migration 0037 (note link repairs)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('4cee40657e40e433')
    expect(FILE.split('\n').length - 1).toBe(261)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('53fdbda108b65fe8')
    expect(b.split('\n').length - 1).toBe(209)
  })

  it('changes only the content of 68 notes, at 79 link texts, each a link and nothing else', () => {
    const b = partB(FILE)
    const { notes, pairs } = plan(b)
    expect(notes).toHaveLength(68)
    expect(new Set(notes).size).toBe(68)
    expect(pairs).toHaveLength(79)
    for (const p of pairs) {
      expect(notes).toContain(p.id)
      const relink = /^href="[^"]*\/articles\/[a-z0-9-]+\/?"$/.test(p.old) && /^href="[^"]*\/articles\/[a-z0-9-]+\/?"$/.test(p.neu)
      const unlink = /^<a\b[^>]*>[^<]*<\/a>$/i.test(p.old) && !/[<>]/.test(p.neu) && p.old.includes(`>${p.neu}</a>`)
      expect(relink || unlink, p.old).toBe(true)
    }
    expect(pairs.filter(p => p.old.startsWith('<a')).length).toBe(5)
    expect(b.match(/UPDATE public\.articles a SET content = c\b/g)).toHaveLength(1)
    expect(b).not.toMatch(/\b(DELETE|INSERT INTO public\.|GRANT|REVOKE|DROP (TABLE|COLUMN|CONSTRAINT|POLICY)|ALTER|updated_at)\b/)
    expect(b.match(/ON COMMIT DROP/g)).toHaveLength(2)
  })

  it('stops itself unless every note is exactly as read, and checks every result', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'e4a_stop: % of the 68 notes are exactly as read on 2 Dec 2026', n_ok;")
    expect(b).toContain("RAISE EXCEPTION 'e4a_check_failed: % is not the expected text after its replacements', r.content_id;")
    expect(b).toContain("SELECT 'b|repaired|notes|68|replacements|79|published|'")
  })

  it('is listed once in the README, directly below 0036', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0037_note_link_repairs.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0036_articles_engine_registry.sql` |')).toBe(true)
  })
})
