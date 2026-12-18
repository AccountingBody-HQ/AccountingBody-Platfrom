import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled } from '@/lib/content-engine'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import { documentBrief, noteRowOf } from './document'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0036_articles_engine_registry.sql'), 'utf8')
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

const RULES: Record<string, string> = {
  articles_content_blocks_object: 'content_blocks',
  articles_blueprint_format: 'blueprint',
  articles_prompt_id_format: 'prompt_id',
  articles_prompt_version_length: 'prompt_version',
  articles_model_length: 'model',
  articles_quality_score_range: 'quality_score',
}

/** The columns of a published note that the old notes do not have. */
const OLD_COLUMNS = [
  'title', 'slug', 'content', 'excerpt', 'category', 'category_title', 'exam_body', 'show_on_sites', 'featured_image_url',
  'seo_title', 'seo_description', 'mcq_url', 'read_time', 'author_name', 'last_reviewed', 'status', 'platform',
  'canonical_owner', 'wp_id', 'ai_summary', 'ai_key_terms', 'ai_searchable', 'eticpa_level', 'eticpa_module',
  'eticpa_topic', 'content_type', 'difficulty', 'published_at',
  // TP-1: topics comes from migration 0047, not 0036.
  'topics',
]

describe('migration 0036 (the note record columns)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('e774e5cfd46e6246')
    expect(FILE.split('\n').length - 1).toBe(156)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('08681fb70dfc89b8')
    expect(b.split('\n').length - 1).toBe(82)
  })

  it('adds exactly the new columns the note publish writes, with a rule on each but the date', () => {
    const b = partB(FILE)
    const added = Array.from(b.matchAll(/ADD COLUMN (\w+)/g), m => m[1]).sort()
    const made = documentBrief({ contentType: 'study-note', topic: 'Accruals', subject: 'economics', level: 'aat' }, null)
    if (!made.ok) throw new Error(made.message)
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    const row = noteRowOf(documentOutput(compiled), compiled, { prompt_id: '0123456789abcdef', prompt_version: 'v', model: 'm', quality_score: 1 }, new Date(), 'accountingbody')
    if (!row.ok) throw new Error(row.message)
    expect(added).toEqual(Object.keys(row.row).filter(k => !OLD_COLUMNS.includes(k)).sort())
    const rules = Array.from(b.matchAll(/ADD CONSTRAINT (\w+)\s+CHECK \((\w+) IS NULL/g), m => [m[1], m[2]])
    expect(Object.fromEntries(rules)).toEqual(RULES)
    expect(b).not.toMatch(/\bDEFAULT\b/)
    expect(b).not.toMatch(/\b(UPDATE|DELETE|INSERT|GRANT|REVOKE|DROP)\b/)
  })

  it('stops itself when a column exists or a browser role has rights', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'e3_stop: % of the seven columns already exist, expected 0', n_cols;")
    expect(b).toContain("RAISE EXCEPTION 'e3_stop: % browser table rights and % column rights on articles, expected 0', n_rights, n_colr;")
    expect(b).toContain("SELECT 'b|added|columns|7|rules|6|filled|0|articles|'")
  })

  it('is listed once in the README, directly below 0035', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0036_articles_engine_registry.sql` |'))
    expect(rows).toHaveLength(1)
    const at = lines.indexOf(rows[0])
    expect(lines[at - 1].startsWith('| `0035_question_set_summary_count_two.sql` |')).toBe(true)
    expect(rows[0]).toContain('**Not applied when committed; run once by the E3 database step after a fresh backup and before the E3 release is merged (D373, D383).')
  })
})
