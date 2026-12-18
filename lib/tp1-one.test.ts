// TP-1 (owner decisions D602-D608): study topics and exam papers, admin only.
// Migration 0047 adds the two tables and the topics columns; the admin
// "Subjects" route adds and edits topics and papers (never deletes, addresses
// fixed); the note and set editors save checked topic lists; the Content
// Studio asks the writer for a note's topics from the list; a practice set
// made from a note starts with the note's topics. Nothing public changes.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, runGate, validateBrief } from '@/lib/content-engine'
import { NOTE_TOPICS_MAX, TOPIC_CHOICES_MAX } from '@/lib/content-engine/brief'
import { TOPICS_MISSING, TOPICS_ODD, topicsOfOutput } from '@/lib/content-engine/gate'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import {
  TOPIC_LIMITS, checkNewPaper, checkNewTopic, checkPaperEdit, checkTopicEdit, cleanTopicList, paperFromRow,
  suggestPaperSlug, suggestTopicSlug, topicFromRow,
} from './topics-rules'
import { headingsOf, suggestTopics, topicsFromAnswer, type SuggestTopic } from './topic-suggest'
import { TOPICS_WORDING as W } from './topics-wording'

type Row = Record<string, unknown>

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failing: new Set<string>(),
  insertCode: null as string | null,
  writes: [] as { op: string; table: string; values: Row }[],
  tags: [] as string[],
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...a: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => state.tags.push(t),
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = []
      let from = 0
      let to = Infinity
      const rowsOf = () => (state.tables[table] ?? []).filter(r => filters.every(f => f(r)))
      const pick = (r: Row, cols: string) => Object.fromEntries(cols.split(',').map(c => c.trim()).map(c => [c, r[c] ?? null]))
      const failed = { message: 'invented failure', code: 'XX000' }
      const same = (a: unknown, b: unknown) => (Array.isArray(a) && b === '{}' ? a.length === 0 : a === b)
      return {
        select(cols: string, opts?: { count?: string; head?: boolean }) {
          const q = {
            eq(c: string, v: unknown) { filters.push(r => same(r[c], v)); return q },
            neq(c: string, v: unknown) { filters.push(r => !same(r[c], v)); return q },
            in(c: string, v: unknown[]) { filters.push(r => v.includes(r[c])); return q },
            order() { return q },
            range(a: number, b: number) { from = a; to = b; return q },
            limit() { return q },
            then<T>(resolve: (v: unknown) => T) {
              if (state.failing.has(table)) return Promise.resolve({ data: null, count: null, error: failed, status: 500 }).then(resolve)
              if (opts?.head) return Promise.resolve({ data: null, count: rowsOf().length, error: null, status: 200 }).then(resolve)
              return Promise.resolve({ data: rowsOf().slice(from, to + 1).map(r => pick(r, cols)), error: null, status: 200 }).then(resolve)
            },
          }
          return q
        },
        insert(values: Row) {
          return {
            select(cols: string) {
              return {
                async single() {
                  if (state.insertCode) return { data: null, error: { message: 'x', code: state.insertCode } }
                  if (state.failing.has(table)) return { data: null, error: failed }
                  state.writes.push({ op: 'insert', table, values })
                  ;(state.tables[table] ??= []).push({ ...values })
                  return { data: pick(values, cols), error: null }
                },
              }
            },
          }
        },
        update(values: Row) {
          const chain = {
            eq(c: string, v: unknown) { filters.push(r => r[c] === v); return chain },
            async select(cols: string) {
              if (state.failing.has(table)) return { data: null, error: failed }
              const rows = rowsOf()
              for (const r of rows) Object.assign(r, values)
              state.writes.push({ op: 'update', table, values })
              return { data: rows.map(r => pick(r, cols)), error: null }
            },
          }
          return chain
        },
        delete() { throw new Error('delete is never used') },
      }
    },
  }),
}))

import { checkItemTopics, handlePaperAdd, handlePaperEdit, handleTopicAdd, handleTopicEdit, readTopicsAndPapers } from './topics-http'
import { getServerSupabase } from './supabase-server'
import { readTopicChoices } from './topics'
import TopicPicker from '@/components/subjects/TopicPicker'

const ROOT = process.cwd()
const read = (...p: string[]) => readFileSync(path.join(ROOT, ...p), 'utf8')
const FILE = read('migrations', '0047_topics_and_papers.sql')
const README = read('migrations', 'README.md')

function sha16(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

function partB(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^BEGIN;/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return lines.slice(start, end + 1).join('\n') + '\n'
}

function adminFolder(): string {
  const dirs = readdirSync(path.join(ROOT, 'app'), { withFileTypes: true }).filter(d => d.isDirectory())
  const found = dirs.filter(d => {
    try { return read('app', d.name, 'layout.tsx').includes('requireAdmin') } catch { return false }
  })
  expect(found).toHaveLength(1)
  return found[0].name
}

// The 152 topics of the migration, as the editors receive them.
const TOPICS: SuggestTopic[] = Array.from(FILE.matchAll(/^ {2}\('([a-z0-9-]+)', '([a-z-]+)', '((?:[^']|'')+)', \d+\)[,;]$/gm))
  .map(m => ({ slug: m[1], subjectSlug: m[2], name: m[3].replace(/''/g, "'"), shown: true }))

const SUBJECT_ROWS: Row[] = [
  { slug: 'financial-accounting', kind: 'subject' }, { slug: 'management-accounting', kind: 'subject' },
  { slug: 'acca', kind: 'exam-body' }, { slug: 'us-cpa', kind: 'exam-body' },
]

async function call(handler: (r: NextRequest) => Promise<Response>, method: string, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

beforeEach(() => {
  state.tables = {
    study_subjects: SUBJECT_ROWS.map(r => ({ ...r })),
    study_topics: [
      { slug: 'leases', subject_slug: 'financial-accounting', name: 'Leases', sort_order: 1, shown: true },
      { slug: 'budgeting', subject_slug: 'management-accounting', name: 'Budgeting', sort_order: 1, shown: true },
      { slug: 'old-topic', subject_slug: 'management-accounting', name: 'Old topic', sort_order: 2, shown: false },
    ],
    qualification_papers: [
      { slug: 'acca-fr', qualification_slug: 'acca', code: 'FR', name: 'Financial Reporting', stage: 'Applied Skills', sort_order: 1, shown: true, topics: ['leases'] },
    ],
    articles: [
      { id: 1, status: 'published', topics: ['leases', 'budgeting'] },
      { id: 2, status: 'published', topics: ['leases'] },
      { id: 3, status: 'published', topics: [] },
      { id: 4, status: 'draft', topics: ['leases'] },
    ],
    question_sets: [
      { id: 1, status: 'published', topics: ['budgeting'] },
      { id: 2, status: 'published', topics: [] },
      { id: 3, status: 'published', topics: [] },
    ],
  }
  state.failing = new Set()
  state.insertCode = null
  state.writes = []
  state.tags = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('migration 0047 (topics and papers)', () => {
  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(FILE)).toBe('739cf7d00a4b2bd7')
    expect(FILE.split('\n').length - 1).toBe(433)
    const b = partB(FILE)
    expect(sha16(b)).toBe('fcaa75732a0a1f17')
    expect(b.split('\n').length - 1).toBe(368)
    expect(FILE).toContain('NOT APPLIED when this file was committed')
  })

  it('creates the two tables, the two columns and the rights, and nothing else', () => {
    const b = partB(FILE)
    expect(b.match(/^CREATE TABLE .*$/gm)).toEqual(['CREATE TABLE public.study_topics (', 'CREATE TABLE public.qualification_papers ('])
    expect(b.match(/^GRANT .*$/gm)).toEqual(['GRANT SELECT, INSERT, UPDATE ON TABLE public.study_topics, public.qualification_papers TO service_role;'])
    expect(b.match(/^REVOKE .*$/gm)).toEqual(['REVOKE ALL ON TABLE public.study_topics, public.qualification_papers FROM anon, authenticated;'])
    expect(b.match(/ENABLE ROW LEVEL SECURITY/g)).toHaveLength(2)
    expect(b.match(/^ALTER TABLE .*$/gm)).toEqual([
      'ALTER TABLE public.study_topics ENABLE ROW LEVEL SECURITY;', 'ALTER TABLE public.qualification_papers ENABLE ROW LEVEL SECURITY;',
      'ALTER TABLE public.articles', 'ALTER TABLE public.question_sets',
    ])
    expect(b).toContain("ADD COLUMN topics text[] NOT NULL DEFAULT '{}'::text[]")
    expect(b).not.toMatch(/DROP |DELETE FROM|TRUNCATE|CREATE POLICY|CREATE TRIGGER|UPDATE public/)
    expect(b).toContain("SELECT 'b|topics|152|papers|82|shown|65|service_role_data|INSERT,SELECT,UPDATE|browser_rights|0|rls|true';")
    expect(b).toContain('NOTIFY pgrst')
    expect(FILE.slice(FILE.indexOf('Part C'))).toContain('-- DROP TABLE public.study_topics;')
  })

  it('seeds 152 topics (each address once) and 82 papers, 65 shown', () => {
    expect(TOPICS).toHaveLength(152)
    expect(new Set(TOPICS.map(t => t.slug)).size).toBe(152)
    for (const t of TOPICS) expect(suggestTopicSlug(t.name)).toBe(t.slug)
    const papers = Array.from(FILE.matchAll(/^ {2}\('([a-z0-9-]+)', '([a-z-]+)', '([A-Z0-9]*)', '(?:[^']|'')+', '(?:[^']|'')*', \d+, (true|false)\)[,;]$/gm))
    expect(papers).toHaveLength(82)
    expect(papers.filter(p => p[4] === 'true')).toHaveLength(65)
    expect(new Set(papers.map(p => p[1])).size).toBe(82)
  })

  it('its limits are the code\'s limits', () => {
    const b = partB(FILE)
    expect(b).toContain(`cardinality(topics) <= ${TOPIC_LIMITS.noteTopics}`)
    expect(b).toContain(`cardinality(topics) <= ${TOPIC_LIMITS.setTopics}`)
    expect(b).toContain(`cardinality(topics) <= ${TOPIC_LIMITS.paperTopics}`)
    expect(b).toContain(`char_length(slug) <= ${TOPIC_LIMITS.topicSlug}`)
    expect(b).toContain(`char_length(slug) <= ${TOPIC_LIMITS.paperSlug}`)
    expect(NOTE_TOPICS_MAX).toBe(TOPIC_LIMITS.noteTopics)
  })

  it('has one README row and the tables are listed as owned', () => {
    expect(README.split('\n').filter(l => l.startsWith('| `0047_topics_and_papers.sql` |'))).toHaveLength(1)
    expect(README).toContain('`study_topics` and `qualification_papers` (added by `0047`')
  })
})

describe('the rules (the screen and the server use the same)', () => {
  it('cleans a topic list: addresses only, repeats removed, a limit', () => {
    expect(cleanTopicList(['leases', 'budgeting', 'leases'], 2)).toEqual(['leases', 'budgeting'])
    expect(cleanTopicList([], 3)).toEqual([])
    expect(cleanTopicList(['a', 'b', 'c', 'd'], 3)).toBeNull()
    for (const bad of [['Leases'], ['a b'], [''], [null], 'leases', null, [['a']]]) expect(cleanTopicList(bad, 3)).toBeNull()
  })

  it('suggests addresses', () => {
    expect(suggestTopicSlug('Leases & IFRS 16')).toBe('leases-and-ifrs-16')
    expect(suggestPaperSlug('acca', 'FR', 'Financial Reporting')).toBe('acca-fr')
    expect(suggestPaperSlug('aat', '', 'Principles of Costing')).toBe('aat-principles-of-costing')
  })

  it('checks a new topic and a topic edit', () => {
    const good = { slug: 'leases', subjectSlug: 'financial-accounting', name: '  Leases  ', sortOrder: 3, shown: true }
    expect(checkNewTopic(good)).toEqual({ ok: true, value: { ...good, name: 'Leases' } })
    const problem = (c: ReturnType<typeof checkNewTopic>) => (c.ok ? 'ok' : c.problem)
    expect(problem(checkNewTopic({ ...good, slug: 'Leases' }))).toBe('slugBad')
    expect(problem(checkNewTopic({ ...good, subjectSlug: '' }))).toBe('subjectBad')
    expect(problem(checkNewTopic({ ...good, name: ' ' }))).toBe('nameNeeded')
    expect(problem(checkNewTopic({ ...good, name: 'x'.repeat(61) }))).toBe('nameTooLong')
    expect(problem(checkNewTopic({ ...good, name: `a${String.fromCharCode(7)}b` }))).toBe('nameTooLong')
    expect(problem(checkNewTopic({ ...good, sortOrder: 0 }))).toBe('orderBad')
    expect(problem(checkNewTopic({ ...good, shown: 'yes' }))).toBe('flagBad')
    expect(problem(checkNewTopic({ ...good, id: 1 }))).toBe('unexpectedField')
    // An edit never changes the address or the subject.
    expect(checkTopicEdit({ slug: 'leases', subjectSlug: 'taxation', name: 'L', sortOrder: 1, shown: true })).toEqual({ ok: false, problem: 'unexpectedField' })
    expect(checkTopicEdit({ slug: 'leases', name: 'L', sortOrder: 1, shown: false })).toEqual({ ok: true, value: { slug: 'leases', fields: { name: 'L', sortOrder: 1, shown: false } } })
  })

  it('checks a new paper and a paper edit', () => {
    const good = { slug: 'acca-fr', qualificationSlug: 'acca', code: 'fr ', name: 'Financial Reporting', stage: 'Applied Skills', sortOrder: 6, shown: true, topics: ['leases', 'leases'] }
    expect(checkNewPaper(good)).toEqual({ ok: true, value: { ...good, code: 'FR', topics: ['leases'] } })
    const problem = (c: { ok: boolean; problem?: string }) => (c.ok ? 'ok' : c.problem)
    expect(problem(checkNewPaper({ ...good, code: 'F-R' }))).toBe('codeBad')
    expect(problem(checkNewPaper({ ...good, code: 'ABCDEFGHI' }))).toBe('codeBad')
    expect(problem(checkNewPaper({ ...good, qualificationSlug: 'A' }))).toBe('qualificationBad')
    expect(problem(checkNewPaper({ ...good, stage: 's'.repeat(81) }))).toBe('stageBad')
    expect(problem(checkNewPaper({ ...good, topics: Array.from({ length: 81 }, (_, i) => `t${i}`) }))).toBe('topicsBad')
    expect(problem(checkPaperEdit({ ...good }))).toBe('unexpectedField')
    expect(checkPaperEdit({ slug: 'acca-fr', code: '', name: 'X', stage: '', sortOrder: 1, shown: false, topics: [] })).toMatchObject({ ok: true })
  })

  it('reads rows and refuses rows out of shape', () => {
    expect(topicFromRow({ slug: 'leases', subject_slug: 'financial-accounting', name: 'Leases', sort_order: 1, shown: true })).toEqual({ slug: 'leases', subjectSlug: 'financial-accounting', name: 'Leases', sortOrder: 1, shown: true })
    expect(topicFromRow({ slug: 'Leases', subject_slug: 'x', name: 'L', sort_order: 1, shown: true })).toBeNull()
    expect(paperFromRow({ ...state.tables.qualification_papers[0] })).toMatchObject({ slug: 'acca-fr', qualificationSlug: 'acca', topics: ['leases'] })
    expect(paperFromRow({ ...state.tables.qualification_papers[0], topics: null })).toBeNull()
  })

  it('every refusal has its words', () => {
    for (const text of Object.values(W.problems)) expect(text.length).toBeGreaterThan(5)
  })
})

describe('the admin route work', () => {
  it('lists topics with their published note and set counts, the papers, and the untagged totals', async () => {
    const r = await readTopicsAndPapers({ counts: true })
    expect(r.topics.map(t => [t.slug, t.notes, t.sets])).toEqual([['leases', 2, 0], ['budgeting', 1, 1], ['old-topic', 0, 0]])
    expect(r.papers.map(p => p.slug)).toEqual(['acca-fr'])
    expect(r.untagged).toEqual({ notes: 1, sets: 2 })
  })

  it('reads without counts for the editors; a failed count is null, never a false 0', async () => {
    const r = await readTopicsAndPapers({ counts: false })
    expect(r.topics.every(t => t.notes === null && t.sets === null)).toBe(true)
    expect(r.untagged).toEqual({ notes: null, sets: null })
    state.failing.add('articles')
    const f = await readTopicsAndPapers({ counts: true })
    expect(f.topics.every(t => t.notes === null && t.sets !== null)).toBe(true)
    expect(f.untagged.notes).toBeNull()
  })

  it('throws when the topics cannot be read', async () => {
    state.failing.add('study_topics')
    await expect(readTopicsAndPapers({ counts: false })).rejects.toThrow()
  })

  it('adds a topic under a subject only, with a free address, and refreshes the writer\'s list', async () => {
    const good = { slug: 'provisions', subjectSlug: 'financial-accounting', name: 'Provisions', sortOrder: 2, shown: true }
    expect((await call(handleTopicAdd, 'POST', { ...good, subjectSlug: 'acca' })).status).toBe(400)
    const ok = await call(handleTopicAdd, 'POST', good)
    expect(ok.status).toBe(200)
    expect(ok.json.topic).toEqual(good)
    expect(state.tags).toEqual(['topics'])
    state.insertCode = '23505'
    expect(await call(handleTopicAdd, 'POST', good)).toEqual({ status: 409, json: { error: W.topicAddressTaken } })
    expect((await call(handleTopicAdd, 'POST', '{bad')).status).toBe(400)
  })

  it('edits a topic, never its address; an unknown topic is 404', async () => {
    const ok = await call(handleTopicEdit, 'PATCH', { slug: 'leases', name: 'Leases (IFRS 16)', sortOrder: 1, shown: false })
    expect(ok.status).toBe(200)
    expect(state.tables.study_topics[0]).toMatchObject({ slug: 'leases', name: 'Leases (IFRS 16)', shown: false })
    expect((await call(handleTopicEdit, 'PATCH', { slug: 'nope', name: 'N', sortOrder: 1, shown: true })).status).toBe(404)
    state.failing.add('study_topics')
    expect((await call(handleTopicEdit, 'PATCH', { slug: 'leases', name: 'L', sortOrder: 1, shown: true })).status).toBe(500)
  })

  it('adds and edits a paper of a qualification; its topics must exist', async () => {
    const good = { slug: 'acca-ma', qualificationSlug: 'acca', code: 'MA', name: 'Management Accounting', stage: 'Applied Knowledge', sortOrder: 2, shown: true, topics: ['budgeting'] }
    expect((await call(handlePaperAdd, 'POST', { ...good, qualificationSlug: 'financial-accounting' })).status).toBe(400)
    expect(await call(handlePaperAdd, 'POST', { ...good, topics: ['unknown'] })).toEqual({ status: 400, json: { error: W.itemTopicsUnknown } })
    expect((await call(handlePaperAdd, 'POST', good)).status).toBe(200)
    const edit = await call(handlePaperEdit, 'PATCH', { slug: 'acca-ma', code: 'MA', name: 'Management Accounting', stage: 'Applied Knowledge', sortOrder: 2, shown: false, topics: ['budgeting', 'old-topic'] })
    expect(edit.status).toBe(200)
    expect(state.tables.qualification_papers[1]).toMatchObject({ shown: false, topics: ['budgeting', 'old-topic'] })
    expect((await call(handlePaperEdit, 'PATCH', { slug: 'acca-zz', code: '', name: 'X', stage: '', sortOrder: 1, shown: true, topics: [] })).status).toBe(404)
    expect(state.writes.every(w => w.op !== 'delete')).toBe(true)
  })

  it('a note or set save takes only listed topics, within its limit', async () => {
    const client = getServerSupabase('admin')
    expect(await checkItemTopics(client, ['leases', 'leases', 'budgeting'], 3)).toEqual({ ok: true, topics: ['leases', 'budgeting'] })
    expect(await checkItemTopics(client, ['leases', 'budgeting', 'old-topic'], 2)).toEqual({ ok: false, error: W.itemTopicsBad(2), status: 400 })
    expect(await checkItemTopics(client, ['missing'], 3)).toEqual({ ok: false, error: W.itemTopicsUnknown, status: 400 })
    expect(await checkItemTopics(client, [], 3)).toEqual({ ok: true, topics: [] })
    state.failing.add('study_topics')
    expect(await checkItemTopics(client, ['leases'], 3)).toEqual({ ok: false, error: W.itemTopicsCheckFailed, status: 500 })
  })

  it('the writer gets the shown topics only, each with its subject', async () => {
    expect(await readTopicChoices()).toEqual([{ slug: 'leases', subject: 'financial-accounting' }, { slug: 'budgeting', subject: 'management-accounting' }])
  })
})

describe('the admin files', () => {
  const admin = adminFolder()

  it('the subjects route checks the session before any topic or paper work', () => {
    const route = read('app', 'api', admin, 'subjects', 'route.ts')
    for (const fn of ['POST', 'PATCH']) {
      const body = route.slice(route.indexOf(`export async function ${fn}(`))
      const auth = body.indexOf('if (!(await isAuthenticated(req))) return signedOutResponse()')
      expect(auth).toBeGreaterThan(0)
      expect(body.indexOf("part === 'topic'")).toBeGreaterThan(auth)
      expect(body.indexOf("part === 'paper'")).toBeGreaterThan(auth)
    }
  })

  it('the note and set save routes check the topics before writing', () => {
    const note = read('app', 'api', admin, 'articles', '[articleId]', 'route.ts')
    expect(note).toContain("'labels', 'regions', 'topics',\n]")
    expect(note.indexOf('checkItemTopics(supabase, sanitised.topics, TOPIC_LIMITS.noteTopics)')).toBeLessThan(note.indexOf(".from('articles')\n    .update(sanitised)"))
    const set = read('app', 'api', admin, 'questions', '[setId]', 'route.ts')
    expect(set.indexOf('checkItemTopics(supabase, sanitised.topics, TOPIC_LIMITS.setTopics)')).toBeGreaterThan(0)
    expect(set.indexOf('checkItemTopics(supabase, sanitised.topics, TOPIC_LIMITS.setTopics)')).toBeLessThan(set.indexOf(".from('question_sets')\n      .update(sanitised)"))
  })

  it('the editors offer the picker under the category (notes 3, sets 2)', () => {
    const note = read('app', admin, 'articles', '[articleId]', 'page.tsx')
    expect(note.indexOf('<TopicPicker')).toBeGreaterThan(note.indexOf('categoryChoices(subjects, article.category'))
    expect(note).toContain('max={TOPIC_LIMITS.noteTopics}')
    const set = read('app', admin, 'questions', '[setId]', 'page.tsx')
    expect(set).toContain('max={TOPIC_LIMITS.setTopics}')
  })

  it('a practice set made from a note starts with the note\'s first topics', () => {
    const route = read('app', 'api', admin, 'questions', 'publish', 'route.ts')
    expect(route).toContain("select('slug, mcq_url, eticpa_level, eticpa_module, topics')")
    expect(route).toContain('.slice(0, TOPIC_LIMITS.setTopics)')
    expect(route).toContain('      topics:           noteTopics,\n')
  })
})

describe('the topic proposals and the picker', () => {
  const tries: [string, string, string, string][] = [
    ['Absorption Costing Basics', 'Overhead absorption rates, over- and under-absorption.', 'management-accounting', 'overheads-and-absorption-costing'],
    ['IFRS 16 Leases: Lessee Accounting Explained', 'Right-of-use asset and lease liability.', 'financial-accounting', 'leases'],
    ['Net Present Value (NPV) Explained', 'Investment appraisal using discounted cash flows.', 'financial-management', 'investment-appraisal-npv-and-irr'],
    ['Bank Reconciliation Statement', 'Reconciling the cash book to the bank statement.', 'financial-accounting', 'bank-reconciliations'],
    ['Audit Sampling Methods', 'Statistical and non-statistical sampling.', 'audit-assurance', 'sampling'],
  ]

  it('proposes at most the limit, shown topics only, never one already chosen', () => {
    for (const [title, excerpt, subjectSlug] of tries) {
      const got = suggestTopics({ title, excerpt, subjectSlug }, TOPICS, 3)
      expect(got.length).toBeLessThanOrEqual(3)
      for (const slug of got) expect(TOPICS.some(t => t.slug === slug)).toBe(true)
    }
    const first = suggestTopics({ title: tries[1][0], excerpt: tries[1][1], subjectSlug: tries[1][2] }, TOPICS, 3)
    expect(suggestTopics({ title: tries[1][0], excerpt: tries[1][1], subjectSlug: tries[1][2], chosen: first }, TOPICS, 3)).not.toContain(first[0])
    expect(suggestTopics({ title: 'Leases', subjectSlug: 'financial-accounting' }, TOPICS.map(t => ({ ...t, shown: false })), 3)).toEqual([])
  })

  it('finds the plain topic of common titles', () => {
    for (const [title, excerpt, subjectSlug, expected] of tries) {
      expect(TOPICS.some(t => t.slug === expected)).toBe(true)
      expect([title, suggestTopics({ title, excerpt, subjectSlug }, TOPICS, 3)]).toEqual([title, expect.arrayContaining([expected])])
    }
  })

  it('reads the topic list and a note\'s headings from their shapes', () => {
    expect(topicsFromAnswer({ topics: [{ slug: 'a', subjectSlug: 's', name: 'A', shown: true, notes: 3 }, { slug: '' }] })).toEqual([{ slug: 'a', subjectSlug: 's', name: 'A', shown: true }])
    expect(topicsFromAnswer({ subjects: [] })).toBeNull()
    expect(headingsOf('<h2 id="x">Lessee <em>accounting</em></h2><p>p</p><h3>Right-of-use &amp; asset</h3>')).toEqual(['Lessee accounting', 'Right-of-use asset'])
  })

  it('renders the chosen topics as removable tags and stops at the limit', () => {
    // vitest uses the classic JSX runtime for the component file.
    ;(globalThis as { React?: unknown }).React = React
    const C = { active: { color: 'white' }, idle: { color: 'grey' } }
    const html = renderToStaticMarkup(createElement(TopicPicker, {
      value: ['leases', 'budgeting'], onChange: () => {}, topics: TOPICS.concat([{ slug: 'budgeting', subjectSlug: 'management-accounting', name: 'Budgeting', shown: true }]),
      subjects: [], title: 'Leases', max: 2, C,
    }))
    expect(html).toContain(`aria-label="${W.removeTopic('Leases')}"`)
    expect(html).toContain(W.pickerFull(2))
    expect(html).not.toContain(W.findTopic)
    const open = renderToStaticMarkup(createElement(TopicPicker, { value: [], onChange: () => {}, topics: TOPICS, subjects: [], title: 'IFRS 16 Leases', max: 3, C }))
    expect(open).toContain(W.pickerNone)
    expect(open).toContain(W.suggested)
    expect(open).toContain(W.pickerHelp)
  })
})

describe('the Content Studio asks the writer for a note\'s topics', () => {
  const BRIEF = { contentType: 'study-note', topic: 'Accruals at the year end', level: 'acca', subject: 'financial-accounting', jurisdiction: 'uk-ifrs' }
  const CHOICES = [{ slug: 'accruals-and-prepayments', subject: 'financial-accounting' }, { slug: 'budgeting', subject: 'management-accounting' }]

  it('a brief without the list compiles as before: no topics asked for', () => {
    const c = compilePrompt(BRIEF)
    if (!isCompiled(c)) throw new Error('not compiled')
    expect(c.text).not.toContain('"topics"')
    expect(c.text).not.toContain('\nTOPICS\n')
  })

  it('a note brief with the list asks for 1 to 3 listed addresses', () => {
    const c = compilePrompt({ ...BRIEF, topicChoices: CHOICES })
    if (!isCompiled(c)) throw new Error('not compiled')
    expect(c.text).toContain(`  "topics": ["<1 to ${NOTE_TOPICS_MAX} topic addresses from the TOPICS list>"],`)
    expect(c.text).toContain('\nTOPICS\n')
    expect(c.text).toContain('financial-accounting: accruals-and-prepayments')
    expect(c.text).toContain('management-accounting: budgeting')
    const plain = compilePrompt(BRIEF)
    if (!isCompiled(plain)) throw new Error('not compiled')
    expect(c.promptId).not.toBe(plain.promptId)
  })

  it('only a note takes the list, and the list must be well formed', () => {
    const bad = (b: unknown) => validateBrief(b).brief === null
    expect(bad({ ...BRIEF, topicChoices: CHOICES })).toBe(false)
    expect(bad({ ...BRIEF, contentType: 'practice-question-set', topicChoices: CHOICES })).toBe(true)
    expect(bad({ ...BRIEF, topicChoices: [] })).toBe(true)
    expect(bad({ ...BRIEF, topicChoices: [CHOICES[0], CHOICES[0]] })).toBe(true)
    expect(bad({ ...BRIEF, topicChoices: [{ slug: 'Bad', subject: 'x' }] })).toBe(true)
    expect(bad({ ...BRIEF, topicChoices: [{ slug: 'a', subject: 'x', name: 'A' }] })).toBe(true)
    expect(bad({ ...BRIEF, topicChoices: Array.from({ length: TOPIC_CHOICES_MAX + 1 }, (_, i) => ({ slug: `t${i}`, subject: 's' })) })).toBe(true)
  })

  it('the gate never refuses a note for its topics; only listed ones are saved', () => {
    const c = compilePrompt({ ...BRIEF, topicChoices: CHOICES })
    if (!isCompiled(c)) throw new Error('not compiled')
    const base = { ...documentOutput(c) } as Record<string, unknown>
    const missing = runGate(JSON.stringify(base), c)
    expect(missing.findings.filter(f => f.severity === 'error' && f.path === 'topics')).toEqual([])
    expect(missing.findings.some(f => f.message === TOPICS_MISSING)).toBe(true)
    const good = runGate(JSON.stringify({ ...base, topics: ['accruals-and-prepayments'] }), c)
    expect(good.findings.some(f => f.path === 'topics')).toBe(false)
    const odd = runGate(JSON.stringify({ ...base, topics: ['accruals-and-prepayments', 'made-up'] }), c)
    expect(odd.findings.filter(f => f.path === 'topics').map(f => [f.severity, f.message])).toEqual([['warning', TOPICS_ODD]])
    expect(topicsOfOutput({ topics: ['made-up', 'budgeting', 'budgeting', 'accruals-and-prepayments'] }, c.brief)).toEqual(['budgeting', 'accruals-and-prepayments'])
    expect(topicsOfOutput({ topics: 'budgeting' }, c.brief)).toEqual([])
    // Without the list, a "topics" field is still an unexpected field (every earlier answer shape is unchanged).
    const plain = compilePrompt(BRIEF)
    if (!isCompiled(plain)) throw new Error('not compiled')
    const extra = runGate(JSON.stringify({ ...documentOutput(plain), topics: ['budgeting'] }), plain)
    expect(extra.findings.some(f => f.severity === 'error' && f.path === 'topics')).toBe(true)
  })
})
