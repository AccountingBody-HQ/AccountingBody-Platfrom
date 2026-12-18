// TP-2b (owner decisions D602, D603, D613-D617): migration 0048 tags every published study note
// (1-3 topics) and practice set (1-2) read on 18 Dec 2026, fills every exam paper's topic list and adds
// six topics. Data only; run once by the owner-approved database step. Its topic limits are the code's.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TOPIC_LIMITS, cleanTopicList } from './topics-rules'

const FILE = readFileSync(path.join(process.cwd(), 'migrations', '0048_tag_topics.sql'), 'utf8')
const README = readFileSync(path.join(process.cwd(), 'migrations', 'README.md'), 'utf8')

function partB(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^BEGIN;/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return lines.slice(start, end + 1).join('\n') + '\n'
}

const sha16 = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 16)

describe('migration 0048 (topic tags)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('edfa7746d34ed7ab')
    expect(FILE.split('\n').length - 1).toBe(2467)
    expect(sha16(partB(FILE))).toBe('4f4fc1bd269c3ca4')
    expect(FILE).toContain('NOT APPLIED when this file was committed')
  })

  it('changes only topic lists and adds six topics: no schema, rights, delete or updated_at change', () => {
    const b = partB(FILE)
    expect(b).not.toMatch(/ALTER TABLE|DROP |DELETE FROM|TRUNCATE|GRANT |REVOKE |CREATE POLICY|CREATE TRIGGER|updated_at/)
    expect(b.match(/^UPDATE public\.[a-z_]+ [a-z] SET topics = t\.topics FROM tp2_[a-z]+ t WHERE .*$/gm)).toHaveLength(3)
    expect(b.match(/^INSERT INTO public\.study_topics /gm)).toHaveLength(1)
    expect(b).toContain("SELECT 'b|topics|158|notes|2022|sets|184|papers|82|shown|59';")
    // D618: the six US CPA papers are hidden until US-specific notes exist; no other paper's shown changes.
    expect(b.match(/^UPDATE public\.qualification_papers SET shown = false .*$/gm)).toEqual(["UPDATE public.qualification_papers SET shown = false WHERE qualification_slug = 'us-cpa' AND shown;"])
    expect(b).toContain("tp2_stop: % listed notes are published and untagged, expected 2022")
  })

  it('every listed note and set carries a valid topic list within the code\'s limits', () => {
    const b = partB(FILE)
    const block = (name: string) => b.slice(b.indexOf(`INSERT INTO ${name} `), b.indexOf(') AS g(topics, ids);', b.indexOf(`INSERT INTO ${name} `)))
    for (const [name, max, count] of [['tp2_notes', TOPIC_LIMITS.noteTopics, 2022], ['tp2_sets', TOPIC_LIMITS.setTopics, 184]] as const) {
      const text = block(name)
      const lists = Array.from(text.matchAll(/^ {4}\('\{([a-z0-9,-]+)\}', ARRAY\[/gm)).map(m => m[1].split(','))
      expect(lists.length).toBeGreaterThan(0)
      for (const l of lists) expect(cleanTopicList(l, max)).toEqual(l)
      expect(new Set(Array.from(text.matchAll(/'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'/g)).map(m => m[1])).size).toBe(count)
    }
    const papers = Array.from(b.matchAll(/^ {2}\('([a-z0-9-]+)', '\{([a-z0-9,-]+)\}'\)[,;]$/gm))
    expect(papers).toHaveLength(82)
    for (const p of papers) expect(cleanTopicList(p[2].split(','), TOPIC_LIMITS.paperTopics)).toEqual(p[2].split(','))
  })

  it('has one README row', () => {
    expect(README.split('\n').filter(l => l.startsWith('| `0048_tag_topics.sql` |'))).toHaveLength(1)
  })
})
