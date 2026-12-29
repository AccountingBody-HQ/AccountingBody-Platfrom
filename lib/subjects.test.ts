// S-1a (D442, D443): the one subjects list. The built-in list equals the
// migration's seed and the study pages' own subjects (no drift on day one);
// the checks are the same on the screen and the server; the reader falls back
// to the built-in list; the admin route lists, adds and edits but never
// deletes and never changes an address.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MOCK_EXAM_SUBJECTS } from './mock-exam-subjects'
import {
  BUILT_IN_SUBJECTS, SUBJECT_LIMITS, checkNewSubject, checkSubjectEdit, isReservedSubjectSlug,
  normaliseSubjectSlug, sortSubjects, subjectFromRow, suggestSubjectSlug, type Subject,
} from './subjects-rules'
import { SUBJECTS_WORDING as W } from './subjects-wording'

type Row = Record<string, unknown>

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failing: new Set<string>(),
  insertCode: null as string | null,
  writes: [] as { op: string; table: string; values: Row }[],
  tags: [] as string[],
  cacheCalls: 0,
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...a: unknown[]) => unknown) => (...a: unknown[]) => { state.cacheCalls++; return fn(...a) },
  revalidateTag: (t: string) => state.tags.push(t),
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = []
      const rowsOf = () => (state.tables[table] ?? []).filter(r => filters.every(f => f(r)))
      const pick = (r: Row, cols: string) => Object.fromEntries(cols.split(',').map(c => c.trim()).map(c => [c, r[c] ?? null]))
      const failed = { message: 'invented failure', code: 'XX000' }
      return {
        select(cols: string, opts?: { count?: string; head?: boolean }) {
          const q = {
            eq(c: string, v: unknown) { filters.push(r => r[c] === v); return q },
            contains(c: string, v: unknown[]) { filters.push(r => Array.isArray(r[c]) && v.every(x => (r[c] as unknown[]).includes(x))); return q },
            limit() { return q },
            then<T>(resolve: (v: unknown) => T) {
              if (state.failing.has(table)) return Promise.resolve({ data: null, count: null, error: failed, status: 500 }).then(resolve)
              if (opts?.head) return Promise.resolve({ data: null, count: rowsOf().length, error: null, status: 200 }).then(resolve)
              return Promise.resolve({ data: rowsOf().map(r => pick(r, cols)), error: null, status: 200 }).then(resolve)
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

import { resetCacheGuard } from './cache-guard'
import { fetchSubjects, mustKnowSubjects, readSubjects } from './subjects'
import { handleSubjectAdd, handleSubjectEdit, handleSubjectsList } from './subjects-http'

const ROOT = process.cwd()
const MIGRATION = readFileSync(path.join(ROOT, 'migrations', '0042_study_subjects.sql'), 'utf8')
const MIGRATION_QF = readFileSync(path.join(ROOT, 'migrations', '0044_qualification_fields.sql'), 'utf8')

function rowOf(s: Subject): Row {
  return { slug: s.slug, kind: s.kind, name: s.name, description: s.description, sort_order: s.sortOrder, shown: s.shown, has_mock_exam: s.hasMockExam, ai_rules: s.aiRules,
    market: s.market, full_name: s.fullName, pathway: s.pathway, badge_colour: s.colour }
}

/** QF-1: the values migration 0044 sets on today's four exam bodies, by address. */
function qualificationValuesOf(sql: string): Map<string, Pick<Subject, 'market' | 'fullName' | 'pathway' | 'colour'>> {
  const out = new Map<string, Pick<Subject, 'market' | 'fullName' | 'pathway' | 'colour'>>()
  for (const m of Array.from(sql.matchAll(/^UPDATE public\.study_subjects SET market = '([^']*)', badge_colour = '([^']*)',\n  full_name = '([^']*)',\n  pathway = ARRAY\[([^\]]*)\]\n WHERE slug = '([^']*)' AND kind = 'exam-body';$/gm))) {
    out.set(m[5], { market: m[1] as Subject['market'], colour: m[2] as Subject['colour'], fullName: m[3], pathway: m[4].slice(1, -1).split("', '") })
  }
  return out
}

/** The 15 seed rows of the migration's INSERT, as Subjects. */
function seedOf(sql: string): Subject[] {
  const start = sql.indexOf('INSERT INTO public.study_subjects')
  const block = sql.slice(start, sql.indexOf(';\n', start))
  return Array.from(block.matchAll(/^\s*\('([^']*)', '([^']*)', '([^']*)', '([^']*)', (\d+), (true|false), (true|false)\)[,]?$/gm)).map(m => ({
    slug: m[1], kind: m[2] as Subject['kind'], name: m[3], description: m[4], sortOrder: Number(m[5]),
    shown: m[6] === 'true', hasMockExam: m[7] === 'true', aiRules: '',
    market: '' as const, fullName: '', pathway: [] as string[], colour: '' as const,
  }))
}

const GOOD = { slug: 'forensic-accounting', kind: 'subject', name: 'Forensic Accounting', description: 'Fraud investigation and litigation support.', sortOrder: 12, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [] as string[], colour: '' }

async function call(handler: (r: NextRequest) => Promise<Response>, method: string, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

beforeEach(() => {
  state.tables = { study_subjects: BUILT_IN_SUBJECTS.map(rowOf), articles: [] }
  state.failing = new Set()
  state.insertCode = null
  state.writes = []
  state.tags = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the built-in list (no drift on day one)', () => {
  it('is the migration seed, row for row', () => {
    const qf = qualificationValuesOf(MIGRATION_QF)
    expect(Array.from(qf.keys())).toEqual(['acca', 'cima', 'icaew', 'aat'])
    const seed = seedOf(MIGRATION).map(s => ({ ...s, ...qf.get(s.slug) }))
    expect(seed).toHaveLength(15)
    expect(seed).toEqual([...BUILT_IN_SUBJECTS])
  })

  it('is the study pages\' only list: the pages keep no copy of the names or descriptions (S-1b)', () => {
    const read = (...p: string[]) => readFileSync(path.join(ROOT, ...p), 'utf8')
    const page = read('app', 'study', '[category]', 'page.tsx')
    const hub = read('app', 'study', 'page.tsx')
    // W3-4 (D505): the subjects moved from the glossary page to the dictionary's front.
    const glossary = read('app', 'dictionary', 'page.tsx')
    for (const [name, text] of [['subject page', page], ['study hub', hub], ['dictionary', glossary]] as const) {
      expect([name, /SUBJECT_META|EXAM_BODY_META|SUBJECT_AREAS|EXAM_BODIES/.test(text)]).toEqual([name, false])
      for (const s of BUILT_IN_SUBJECTS) expect([name, s.slug, text.includes(`'${s.description}'`)]).toEqual([name, s.slug, false])
    }
    expect(glossary).not.toContain("'financial-accounting'")
  })

  it('has a mock exam exactly for the mock-exam subjects', () => {
    expect(BUILT_IN_SUBJECTS.filter(s => s.hasMockExam).map(s => s.slug)).toEqual(MOCK_EXAM_SUBJECTS.map(s => s.slug))
  })

  it('is in the study hub\'s order, every row valid', () => {
    expect(sortSubjects(BUILT_IN_SUBJECTS)).toEqual([...BUILT_IN_SUBJECTS])
    expect(BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body').map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    for (const s of BUILT_IN_SUBJECTS) expect(subjectFromRow(rowOf(s))).toEqual(s)
  })
})

describe('the rules for one subject (the screen and the server use the same)', () => {
  it('accepts a good new subject and tidies spaces', () => {
    expect(checkNewSubject({ ...GOOD, name: '  Forensic   Accounting ', aiRules: '  rules\r\nline 2 ' })).toEqual({ ok: true, value: { ...GOOD, aiRules: 'rules\nline 2' } })
  })

  it('refuses a bad address, a reserved address, a missing or long name, a bad order, long text, unknown fields', () => {
    const problem = (b: unknown) => { const c = checkNewSubject(b); return c.ok ? 'ok' : c.problem }
    expect(problem({ ...GOOD, slug: 'Forensic Accounting' })).toBe('slugBad')
    expect(problem({ ...GOOD, slug: 'forensic--accounting' })).toBe('slugBad')
    expect(problem({ ...GOOD, slug: 'a'.repeat(61) })).toBe('slugBad')
    expect(problem({ ...GOOD, slug: 'eticpa-new' })).toBe('slugReserved')
    expect(problem({ ...GOOD, name: '   ' })).toBe('nameNeeded')
    expect(problem({ ...GOOD, name: 'x'.repeat(61) })).toBe('nameTooLong')
    expect(problem({ ...GOOD, kind: 'topic' })).toBe('kindBad')
    expect(problem({ ...GOOD, sortOrder: 0 })).toBe('orderBad')
    expect(problem({ ...GOOD, sortOrder: 1.5 })).toBe('orderBad')
    expect(problem({ ...GOOD, sortOrder: NaN })).toBe('orderBad')
    expect(problem({ ...GOOD, description: 'd'.repeat(301) })).toBe('descriptionTooLong')
    expect(problem({ ...GOOD, aiRules: 'r'.repeat(SUBJECT_LIMITS.aiRules + 1) })).toBe('aiRulesTooLong')
    expect(problem({ ...GOOD, shown: 'yes' })).toBe('flagBad')
    expect(problem({ ...GOOD, id: 1 })).toBe('unexpectedField')
    expect(problem(null)).toBe('unexpectedField')
    expect(problem([GOOD])).toBe('unexpectedField')
  })

  // QF-4d: an added qualification keeps its own writing rules (the Content Studio writes at its level with them, QF-4c);
  // a built-in one (ACCA, CIMA, ICAEW, AAT) keeps none, as before. No exam body has a mock exam.
  it('an exam body never has a mock exam; only an added one keeps writing rules of its own', () => {
    const c = checkNewSubject({ ...GOOD, slug: 'cipfa', kind: 'exam-body', name: 'CIPFA', hasMockExam: true, aiRules: 'x', market: 'uk-international' })
    expect(c).toMatchObject({ ok: true, value: { kind: 'exam-body', hasMockExam: false, aiRules: 'x' } })
    const e = checkSubjectEdit({ ...GOOD, slug: 'acca', kind: 'exam-body', name: 'ACCA', hasMockExam: true, aiRules: 'x', market: 'uk-international' })
    expect(e).toMatchObject({ ok: true, value: { slug: 'acca', fields: { kind: 'exam-body', hasMockExam: false, aiRules: '' } } })
  })

  it('an edit names the subject by its fixed address and carries no new address', () => {
    expect(checkSubjectEdit({ ...GOOD, slug: 'taxation', name: 'Tax and VAT' })).toMatchObject({ ok: true, value: { slug: 'taxation', fields: { name: 'Tax and VAT' } } })
    expect(checkSubjectEdit({ ...GOOD, slug: 'taxation', newSlug: 'tax' })).toEqual({ ok: false, problem: 'unexpectedField' })
  })

  it('suggests an address from a name', () => {
    expect(suggestSubjectSlug('Forensic Accounting & Fraud')).toBe('forensic-accounting-and-fraud')
    expect(suggestSubjectSlug('  IFRS 17 — Insurance ')).toBe('ifrs-17-insurance')
    expect(suggestSubjectSlug('Café Économie')).toBe('cafe-economie')
    expect(suggestSubjectSlug('x'.repeat(59) + ' y')).toBe('x'.repeat(59))
    expect(normaliseSubjectSlug(suggestSubjectSlug('Public Sector Accounting'))).toBe('public-sector-accounting')
    expect(isReservedSubjectSlug('eticpa')).toBe(true)
  })

  it('every problem has its words', () => {
    for (const text of Object.values(W.problems)) expect(text.length).toBeGreaterThan(10)
  })
})

describe('readSubjects (for the site, from S-1b)', () => {
  it('reads the table, sorted, leaving out a malformed row', async () => {
    state.tables.study_subjects = [...state.tables.study_subjects].reverse()
    state.tables.study_subjects.push({ slug: 'Bad', kind: 'subject', name: 'x', description: '', sort_order: 1, shown: true, has_mock_exam: false, ai_rules: '' })
    expect(await fetchSubjects()).toEqual([...BUILT_IN_SUBJECTS])
  })

  it('falls back to the built-in list when the table cannot be read or is empty (never an empty list)', async () => {
    state.failing.add('study_subjects')
    await expect(fetchSubjects()).rejects.toThrow()
    expect(await readSubjects()).toEqual([...BUILT_IN_SUBJECTS])
    state.failing.clear()
    state.tables.study_subjects = []
    await expect(fetchSubjects()).rejects.toThrow('no usable rows')
  })
})

describe('before a page says "not found" (C4)', () => {
  it('the list was read, or it is an error', async () => {
    // The guard remembers a failure of another test for half a minute.
    resetCacheGuard()
    await expect(mustKnowSubjects()).resolves.toBeUndefined()
    resetCacheGuard()
    state.failing.add('study_subjects')
    await expect(mustKnowSubjects()).rejects.toThrow('the subjects list could not be read')
  })
})

describe('the admin route\'s work', () => {
  it('lists every subject with its published-note count (subjects by category, exam bodies by exam_body)', async () => {
    state.tables.articles = [
      { id: 1, status: 'published', category: 'taxation', exam_body: ['acca'] },
      { id: 2, status: 'published', category: 'taxation', exam_body: [] },
      { id: 3, status: 'draft', category: 'taxation', exam_body: ['acca'] },
    ]
    const r = await handleSubjectsList()
    const body = (await r.json()) as { subjects: (Subject & { notes: number })[] }
    expect(r.status).toBe(200)
    expect(body.subjects.map(s => s.slug)).toEqual(BUILT_IN_SUBJECTS.map(s => s.slug))
    expect(body.subjects.find(s => s.slug === 'taxation')?.notes).toBe(2)
    expect(body.subjects.find(s => s.slug === 'acca')?.notes).toBe(1)
    expect(body.subjects.find(s => s.slug === 'economics')?.notes).toBe(0)
  })

  it('shows no count (not 0) when a count cannot be read, and fails plainly when the list cannot be read', async () => {
    state.failing.add('articles')
    const ok = (await (await handleSubjectsList()).json()) as { subjects: { notes: number | null }[] }
    expect(ok.subjects.every(s => s.notes === null)).toBe(true)
    state.failing.add('study_subjects')
    const r = await handleSubjectsList()
    expect([r.status, await r.json()]).toEqual([500, { error: W.loadFailed }])
  })

  it('lists without counting when asked (the article editor and import screens, S-1c)', async () => {
    state.failing.add('articles')
    const r = await handleSubjectsList({ counts: false })
    const body = (await r.json()) as { subjects: (Subject & { notes: number | null })[] }
    expect(r.status).toBe(200)
    expect(body.subjects.map(s => s.slug)).toEqual(BUILT_IN_SUBJECTS.map(s => s.slug))
    expect(body.subjects.every(s => s.notes === null)).toBe(true)
    // no count query ran: the failing articles table was never read
    expect(vi.mocked(console.error).mock.calls.some(c => String(c[0]).includes('note count'))).toBe(false)
    await handleSubjectsList()
    expect(vi.mocked(console.error).mock.calls.some(c => String(c[0]).includes('note count'))).toBe(true)
  })

  it('adds a subject and refreshes the site\'s cached list', async () => {
    const r = await call(handleSubjectAdd, 'POST', GOOD)
    expect(r.status).toBe(200)
    expect(r.json.subject).toEqual(GOOD)
    expect(state.writes).toHaveLength(1)
    expect(state.writes[0]).toMatchObject({ op: 'insert', table: 'study_subjects', values: { slug: 'forensic-accounting', sort_order: 12, has_mock_exam: false } })
    expect(state.tags).toEqual(['subjects'])
  })

  it('refuses an address already in use, and bad input, without writing', async () => {
    state.insertCode = '23505'
    expect(await call(handleSubjectAdd, 'POST', { ...GOOD, slug: 'taxation' })).toEqual({ status: 409, json: { error: W.addressTaken } })
    state.insertCode = null
    expect(await call(handleSubjectAdd, 'POST', { ...GOOD, slug: 'eticpa-x' })).toEqual({ status: 400, json: { error: W.problems.slugReserved } })
    expect(await call(handleSubjectAdd, 'POST', 'not json')).toEqual({ status: 400, json: { error: W.problems.unexpectedField } })
    expect(state.writes).toEqual([])
    expect(state.tags).toEqual([])
  })

  it('a failed add is reported as not saved', async () => {
    state.failing.add('study_subjects')
    expect(await call(handleSubjectAdd, 'POST', GOOD)).toEqual({ status: 500, json: { error: W.saveFailed } })
    expect(state.tags).toEqual([])
  })

  it('edits a subject by its address; the address itself never changes', async () => {
    const r = await call(handleSubjectEdit, 'PATCH', { ...GOOD, slug: 'taxation', name: 'Tax and VAT', sortOrder: 7, hasMockExam: true, shown: false })
    expect(r.status).toBe(200)
    expect(r.json.subject).toMatchObject({ slug: 'taxation', name: 'Tax and VAT', shown: false })
    const written = state.writes[0].values
    // The kind is fixed once saved, like the address (S-1b): an edit never writes it.
    expect(Object.keys(written).sort()).toEqual(['ai_rules', 'badge_colour', 'description', 'full_name', 'has_mock_exam', 'market', 'name', 'pathway', 'shown', 'sort_order', 'updated_at'])
    expect(state.tables.study_subjects.filter(s => s.slug === 'taxation')).toHaveLength(1)
    expect(state.tags).toEqual(['subjects'])
  })

  it('an edit that names another kind than the row has changes nothing (the kind is fixed once saved)', async () => {
    expect(await call(handleSubjectEdit, 'PATCH', { ...GOOD, slug: 'taxation', kind: 'exam-body', name: 'Tax body', market: 'uk-international' })).toEqual({ status: 404, json: { error: W.notFound } })
    expect(state.tables.study_subjects.find(s => s.slug === 'taxation')).toMatchObject({ kind: 'subject', name: 'Tax' })
    expect(state.tags).toEqual([])
  })

  it('an edit of a subject that is not there changes nothing', async () => {
    expect(await call(handleSubjectEdit, 'PATCH', { ...GOOD, slug: 'no-such-subject' })).toEqual({ status: 404, json: { error: W.notFound } })
    expect(state.tags).toEqual([])
  })
})
