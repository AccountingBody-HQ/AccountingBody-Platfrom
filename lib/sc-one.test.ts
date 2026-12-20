// SC-1 (D691, D692): the scholarships table (0050), its rules, the admin
// route's work and "draft from official page". No network, no database: the
// database client and the AI client are replaced.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const H = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
  fail: '' as '' | 'read' | 'dup',
  ai: null as null | { text: string },
  aiArgs: [] as unknown[],
}))

vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      let mode = 'select'
      let values: Record<string, unknown> = {}
      let id = ''
      const chain = () => q
      Object.assign(q, {
        select: chain, order: chain, limit: chain,
        eq: (_c: string, v: string) => { id = v; return q },
        insert: (v: Record<string, unknown>) => { mode = 'insert'; values = v; return q },
        update: (v: Record<string, unknown>) => { mode = 'update'; values = v; return q },
        maybeSingle: async () => ({ data: H.rows.find(r => r.id === id) ?? null, error: null }),
        single: async () => {
          if (H.fail === 'dup') return { data: null, error: { code: '23505' } }
          if (mode === 'insert') { H.inserted.push(values); return { data: { ...ROW, ...values, id: 'new-id' }, error: null } }
          H.updated.push(values)
          return { data: { ...H.rows.find(r => r.id === id), ...values }, error: null }
        },
        then: (res: (v: unknown) => void) => res(H.fail === 'read' ? { data: null, error: { code: 'x' } } : { data: H.rows, error: null }),
      })
      return q
    },
  }),
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (args: unknown) => {
        H.aiArgs.push(args)
        if (!H.ai) throw new Error('down')
        return { content: [{ type: 'text', text: H.ai.text }] }
      },
    }
  },
}))

import {
  SCHOLARSHIP_FIELDS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_KINDS, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS, SCHOLARSHIP_STATUSES, STATUS_MOVES,
  inputFrom, publishProblems, rowValues, saveProblems, scholarshipFromRow, slugify,
} from '@/lib/scholarships-rules'
import { draftHost, draftPrompt, parseDraft } from '@/lib/scholarships-draft'
import { handleScholarshipAdd, handleScholarshipDraft, handleScholarshipEdit, handleScholarshipsList } from '@/lib/scholarships-http'

const SQL = readFileSync('migrations/0050_scholarships.sql', 'utf8')
const ROW = {
  id: 'r1', slug: 'chevening-scholarships', title: 'Chevening Scholarships', provider: 'UK Government', kind: 'scholarship', status: 'draft',
  levels: ['master'], fields: ['any'], funding: 'full', summary: 'One-year master\'s in the UK.', benefits: 'Fees, living allowance, flights.',
  eligibility: 'Citizens of eligible countries.', how_to_apply: 'Apply online.', destination_region: 'europe', destination_countries: ['GB'],
  eligible_all: false, eligible_countries: ['ET', 'NG'], eligibility_note: '', opens_on: null, deadline: '2027-11-05', deadline_note: '',
  recurring: true, usual_open_month: 8, official_url: 'https://www.chevening.org/scholarships/', apply_url: '',
  sources: [{ label: 'Chevening: scholarships', url: 'https://www.chevening.org/scholarships/', read_on: '2026-12-20' }],
  last_checked_at: null, link_ok: null, updated_at: '2026-12-20T10:00:00Z', published_at: null,
}
const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest
const sqlList = (name: string) => {
  const m = SQL.match(new RegExp(`CONSTRAINT scholarships_${name} CHECK \\([^\\n]*ARRAY\\[([^\\]]*)\\]`)) ?? SQL.match(new RegExp(`CONSTRAINT scholarships_${name} CHECK \\([a-z_]+ IN \\(([^)]*)\\)`))
  return (m?.[1] ?? '').split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean)
}

beforeEach(() => {
  H.rows = [{ ...ROW }]
  H.inserted = []
  H.updated = []
  H.fail = ''
  H.ai = null
  H.aiArgs = []
})

describe('SC-1: the table and the rules agree (0050)', () => {
  it('every list of allowed values is the same in SQL and code', () => {
    expect(sqlList('levels')).toStrictEqual([...SCHOLARSHIP_LEVELS])
    expect(sqlList('fields')).toStrictEqual([...SCHOLARSHIP_FIELDS])
    expect(sqlList('funding')).toStrictEqual([...SCHOLARSHIP_FUNDING])
    expect(sqlList('kind')).toStrictEqual([...SCHOLARSHIP_KINDS])
    expect(sqlList('status')).toStrictEqual([...SCHOLARSHIP_STATUSES])
    expect(sqlList('region')).toStrictEqual([...SCHOLARSHIP_REGIONS])
  })
  it('the table is server-only and never deleted from', () => {
    expect(SQL).toContain('ALTER TABLE public.scholarships ENABLE ROW LEVEL SECURITY;')
    expect(SQL).toContain('REVOKE ALL ON TABLE public.scholarships FROM anon, authenticated;')
    expect(SQL).toContain('GRANT SELECT, INSERT, UPDATE ON TABLE public.scholarships TO service_role;')
    expect(SQL).not.toMatch(/GRANT[^;]*DELETE/)
    expect(SQL).toContain("RAISE EXCEPTION 'sc1_stop: public.scholarships already exists';")
  })
  it('the column list matches the table', () => {
    const cols = Object.keys(rowValues(inputFrom(scholarshipFromRow(ROW))))
    for (const c of cols) expect(SQL).toMatch(new RegExp(`\\n  ${c} +`))
  })
  it('only admin files and this test use the table (no public page until SC-3)', () => {
    const files = execFileSync('git', ['grep', '-l', "from('scholarships')", '--', 'app', 'components', 'lib'], { encoding: 'utf8' }).trim().split('\n')
    expect(files.filter(f => !f.endsWith('.test.ts'))).toStrictEqual(['lib/scholarships-http.ts'])
    const users = execFileSync('git', ['grep', '-l', 'scholarships-http', '--', 'app', 'components', 'lib'], { encoding: 'utf8' }).trim().split('\n')
    expect(users.filter(f => !f.endsWith('.test.ts')).every(f => f.startsWith('app/api/') && f.endsWith('/scholarships/route.ts'))).toBe(true)
  })
})

describe('SC-1: rules', () => {
  const good = () => inputFrom(scholarshipFromRow(ROW))
  it('a full listing can be saved and published', () => {
    expect(saveProblems(good())).toStrictEqual([])
    expect(publishProblems(good())).toStrictEqual([])
  })
  it('refuses what the table refuses', () => {
    expect(saveProblems({ ...good(), officialUrl: 'http://x.org' }).length).toBe(1)
    expect(saveProblems({ ...good(), slug: 'Bad Slug' }).length).toBe(1)
    expect(saveProblems({ ...good(), sources: [{ label: 'a', url: 'http://x', readOn: '2026-12-20' }] }).length).toBe(1)
    expect(publishProblems({ ...good(), sources: [] })).toContain('Add at least one official source.')
    expect(publishProblems({ ...good(), summary: '' })).toContain('Add a short summary.')
  })
  it('tidies input: upper-case codes, known values only, no eligible list when open to all', () => {
    const i = inputFrom({ title: 'Été Award', levels: ['master', 'masters'], destinationCountries: ['gb', 'GBR', 'de'], eligibleAll: true, eligibleCountries: ['ET'] })
    expect(i.slug).toBe('ete-award')
    expect(i.levels).toStrictEqual(['master'])
    expect(i.destinationCountries).toStrictEqual(['GB', 'DE'])
    expect(i.eligibleCountries).toStrictEqual([])
    expect(slugify('  A -- B  ')).toBe('a-b')
  })
  it('nothing is ever deleted: every status can only move to listed statuses, archived back to draft', () => {
    expect(STATUS_MOVES.archived).toStrictEqual(['draft'])
    for (const s of SCHOLARSHIP_STATUSES) expect(STATUS_MOVES[s].every(m => (SCHOLARSHIP_STATUSES as readonly string[]).includes(m))).toBe(true)
  })
})

describe('SC-1: draft from the official page', () => {
  it('reads only the official host and keeps only its sources', () => {
    expect(draftHost('http://x.org')).toBeNull()
    const r = parseDraft('Here: {"title":"Chevening Scholarships","sources":[{"label":"a","url":"https://www.chevening.org/x","readOn":"2026-12-20"},{"label":"b","url":"https://blog.example.com/","readOn":"2026-12-20"}],"applyUrl":"http://x"}', 'https://www.chevening.org/scholarships/')
    expect(r.ok && r.draft.sources.map(s => s.label)).toStrictEqual(['a'])
    expect(r.ok && r.dropped).toBe(1)
    expect(r.ok && r.draft.applyUrl).toBe('')
    expect(r.ok && r.draft.officialUrl).toBe('https://www.chevening.org/scholarships/')
    expect(parseDraft('no json', 'https://www.chevening.org/')).toStrictEqual({ ok: false, reason: 'no-json' })
  })
  it('the prompt asks for own words and no guessing', () => {
    const p = draftPrompt('https://www.chevening.org/', '2026-12-20')
    expect(p).toContain('own plain English words (never copy sentences)')
    expect(p).toContain('never guess dates, amounts or countries')
  })
  it('the AI call limits web fetch to the official host; failure is a plain error', async () => {
    const prev = process.env.ANTHROPIC_API_KEY
    process.env.ANTHROPIC_API_KEY = 'test'
    H.ai = { text: '{"title":"Chevening Scholarships","provider":"UK Government"}' }
    const res = await handleScholarshipDraft(req({ url: 'https://www.chevening.org/scholarships/', mode: 'ai' }))
    expect(res.status).toBe(200)
    const tools = (H.aiArgs[0] as { tools: { allowed_domains: string[]; type: string }[] }).tools
    expect(tools).toStrictEqual([expect.objectContaining({ type: 'web_fetch_20250910', allowed_domains: ['www.chevening.org'] })])
    H.ai = null
    expect((await handleScholarshipDraft(req({ url: 'https://www.chevening.org/', mode: 'ai' }))).status).toBe(502)
    process.env.ANTHROPIC_API_KEY = prev
    expect((await handleScholarshipDraft(req({ url: 'http://x.org', mode: 'ai' }))).status).toBe(400)
  })
  it('"Copy prompt" and "paste" never call the AI', async () => {
    const p = await handleScholarshipDraft(req({ url: 'https://www.chevening.org/', mode: 'prompt' }))
    expect((await p.json()).prompt).toContain('https://www.chevening.org/')
    const r = await handleScholarshipDraft(req({ url: 'https://www.chevening.org/', mode: 'paste', answer: '{"title":"X Award"}' }))
    expect(r.status).toBe(200)
    expect(H.aiArgs).toStrictEqual([])
  })
})

describe('SC-1: the admin route work', () => {
  it('lists, and says so plainly when the read fails', async () => {
    expect((await (await handleScholarshipsList()).json()).scholarships[0].slug).toBe('chevening-scholarships')
    H.fail = 'read'
    expect((await handleScholarshipsList()).status).toBe(500)
  })
  it('a new listing is always a draft; a taken address is refused', async () => {
    const res = await handleScholarshipAdd(req({ input: { ...inputFrom(scholarshipFromRow(ROW)), slug: 'new-one' } }))
    expect(res.status).toBe(200)
    expect(H.inserted[0].status).toBe('draft')
    H.fail = 'dup'
    expect((await handleScholarshipAdd(req({ input: inputFrom(scholarshipFromRow(ROW)) }))).status).toBe(409)
  })
  it('publishing sets the publish time once and needs every publish rule', async () => {
    expect((await handleScholarshipEdit(req({ id: 'r1', status: 'published' }))).status).toBe(200)
    expect(typeof H.updated[0].published_at).toBe('string')
    H.rows = [{ ...ROW, sources: [] }]
    const bad = await handleScholarshipEdit(req({ id: 'r1', status: 'published' }))
    expect(bad.status).toBe(400)
    expect((await bad.json()).problems).toContain('Add at least one official source.')
  })
  it('a published listing keeps its address; a move not allowed is refused; unknown id 404', async () => {
    H.rows = [{ ...ROW, status: 'published', published_at: '2026-12-20T10:00:00Z' }]
    expect((await handleScholarshipEdit(req({ id: 'r1', input: { ...inputFrom(scholarshipFromRow(ROW)), slug: 'other' } }))).status).toBe(400)
    expect((await handleScholarshipEdit(req({ id: 'r1', status: 'draft' }))).status).toBe(400)
    expect((await handleScholarshipEdit(req({ id: 'nope', status: 'closed' }))).status).toBe(404)
  })
})
