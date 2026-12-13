import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Migration 0045 (QF-3, D532, D536): one column, articles.regions, empty for
// every row, one rule, then the regions of 50 named published notes.
const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0045_article_regions.sql'), 'utf8')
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

describe('migration 0045 (article regions)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('9a92aaf1a15b01a6')
    expect(FILE.split('\n').length - 1).toBe(200)
    const b = partB(FILE)
    expect(sha16(b)).toBe('06780dbb71e7283e')
    expect(b.split('\n').length - 1).toBe(133)
  })

  it('adds one column with a constant empty default and one rule of the four market codes', () => {
    const b = partB(FILE)
    expect(b).toContain("  ADD COLUMN regions text[] NOT NULL DEFAULT '{}'::text[],")
    expect(b).toContain("CHECK (regions <@ ARRAY['uk-international', 'us', 'canada', 'australia-nz']::text[]")
    expect(b.match(/^ALTER TABLE .*$/gm)).toEqual(['ALTER TABLE public.articles'])
    expect(b.match(/ADD COLUMN/g)).toHaveLength(1)
    expect(b).not.toMatch(/^(GRANT|REVOKE|DROP|DELETE|TRUNCATE)\b/m)
    expect(b.match(/^UPDATE .*$/gm)).toEqual(['UPDATE public.articles a'])
    expect(b).toContain("SELECT 'b|added|regions|rule|1|us|28|ifrs|17|uk|5|set|50|articles|'")
  })

  it('names 50 different notes: 28 US, 17 IFRS, 5 UK', () => {
    const b = partB(FILE)
    const blocks = Array.from(b.matchAll(/SELECT unnest\(ARRAY\[([\s\S]*?)\]::text\[\]\), (ARRAY\[[^\]]*\]::text\[\]);/g))
    expect(blocks.map(m => m[2])).toEqual([
      "ARRAY['us']::text[]",
      "ARRAY['uk-international', 'canada', 'australia-nz']::text[]",
      "ARRAY['uk-international']::text[]",
    ])
    const slugs = blocks.map(m => Array.from(m[1].matchAll(/'([a-z0-9-]+)'/g)).map(x => x[1]))
    expect(slugs.map(s => s.length)).toEqual([28, 17, 5])
    expect(new Set(slugs.flat()).size).toBe(50)
    expect(slugs[0]).toContain('adjusted-gross-income-agi')
    expect(slugs[1]).toContain('investment-property-accounting')
    expect(slugs[2]).toContain('value-added-tax')
  })

  it('stops itself unless all 50 are published and the rights are as expected; checks before COMMIT', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'qf3_stop: regions column % and rule % already exist, expected 0 and 0', n_cols, n_rules;")
    expect(b).toContain("RAISE EXCEPTION 'qf3_stop: % named notes, % found published, expected 50 and 50', n_named, n_found;")
    expect(b).toContain("RAISE EXCEPTION 'qf3_stop: service_role has % of SELECT, INSERT, UPDATE on articles, expected 3', n_server;")
    expect(b).toContain('IF n_cols <> 1 OR n_rules <> 1 OR n_us <> 28 OR n_ifrs <> 17 OR n_uk <> 5 OR n_set <> 50')
    expect(b).toContain("SET LOCAL lock_timeout = '3s';")
  })

  it('keeps the undo as comments only', () => {
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('--   DROP COLUMN regions;')
    expect(FILE.split('\n').filter(l => /^(DROP|DELETE|TRUNCATE)/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0044', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0045_article_regions.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0044_qualification_fields.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D532, D536)')
  })
})
