// SC-1 (D691, D692): the scholarships table (0050), its rules, the admin
// route's work and "draft from official page". No network, no database: the
// database client and the AI client are replaced.
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const H = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
  fail: '' as '' | 'read' | 'dup' | 'lost',
  ai: null as null | { text: string },
  savedMeanwhile: false,
  aiSeq: [] as { content: unknown[]; stop_reason: string }[],
  aiArgs: [] as unknown[],
}))

vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      let mode = 'select'
      let values: Record<string, unknown> = {}
      let id = ''
      const also: Record<string, unknown> = {}
      const chain = () => q
      Object.assign(q, {
        select: chain, order: chain, limit: chain,
        eq: (c: string, v: string) => { if (c === 'id') id = v; else also[c] = v; return q },
        is: (c: string, v: null) => { also[c] = v; return q },
        insert: (v: Record<string, unknown>) => { mode = 'insert'; values = v; return q },
        update: (v: Record<string, unknown>) => { mode = 'update'; values = v; return q },
        maybeSingle: async () => {
          const row = H.rows.find(r => r.id === id && Object.entries(also).every(([c, v]) => (c === 'updated_at' && H.savedMeanwhile ? false : (r[c] ?? null) === v))) ?? null
          if (mode !== 'update') return { data: row, error: null }
          if (H.fail === 'dup') return { data: null, error: { code: '23505' } }
          if (H.fail === 'lost') return { data: null, error: { message: 'fetch failed' } }
          if (row) H.updated.push(values)
          return { data: row && { ...row, ...values }, error: null }
        },
        single: async () => {
          if (H.fail === 'dup') return { data: null, error: { code: '23505' } }
          if (H.fail === 'lost') return { data: null, error: { message: 'fetch failed' } }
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
        H.aiArgs.push(JSON.parse(JSON.stringify(args)))
        const next = H.aiSeq.shift()
        if (next) return next
        if (!H.ai) throw new Error('down')
        return { content: [{ type: 'text', text: H.ai.text }], stop_reason: 'end_turn' }
      },
    }
  },
}))

import {
  SCHOLARSHIP_FIELDS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_KINDS, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS, SCHOLARSHIP_STATUSES, STATUS_MOVES,
  ISO_COUNTRY_CODES, countryCode, inputFrom, isRealDate, publishProblems, rowValues, saveProblems, scholarshipFromRow, slugify,
} from '@/lib/scholarships-rules'
import { DRAFT_MAX_CONTENT_TOKENS, DRAFT_MAX_CONTINUES, draftHost, draftPrompt, parseDraft, sameSite } from '@/lib/scholarships-draft'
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
  H.aiSeq = []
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
  it('only the admin route work and the one public reader use the table (SC-3 re-pin: lib/scholarships-public.ts, D709)', () => {
    const files = execFileSync('git', ['grep', '-l', "from('scholarships')", '--', 'app', 'components', 'lib'], { encoding: 'utf8' }).trim().split('\n')
    expect(files.filter(f => !/\.test\.tsx?$/.test(f))).toStrictEqual(['app/api/cron/check-scholarships/route.ts', 'lib/scholarships-http.ts', 'lib/scholarships-public.ts'])
    const users = execFileSync('git', ['grep', '-l', 'scholarships-http', '--', 'app', 'components', 'lib'], { encoding: 'utf8' }).trim().split('\n')
    expect(users.filter(f => !/\.test\.tsx?$/.test(f)).every(f => f.startsWith('app/api/') && f.endsWith('/scholarships/route.ts'))).toBe(true)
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
  it('PG: without an answer nobody says that nothing was changed', async () => {
    H.fail = 'lost'
    for (const res of [await handleScholarshipAdd(req({ input: inputFrom(scholarshipFromRow(ROW)) })), await handleScholarshipEdit(req({ id: 'r1', seen: ROW.updated_at }))]) expect([res.status, (await res.json()).error]).toEqual([504, W.saveUnsure])
  })
  it('PA5: what somebody else saved meanwhile is not written over: not after the form was opened, and not between the read and the write', async () => {
    const stale = await handleScholarshipEdit(req({ id: 'r1', seen: '2026-12-01T00:00:00Z' }))
    expect([stale.status, (await stale.json()).error, H.updated]).toEqual([409, W.changedMeanwhile, []])
    H.savedMeanwhile = true
    try { expect((await handleScholarshipEdit(req({ id: 'r1', seen: ROW.updated_at }))).status).toBe(409); expect(H.updated).toEqual([]) } finally { H.savedMeanwhile = false }
    expect((await handleScholarshipEdit(req({ id: 'r1', seen: ROW.updated_at }))).status).toBe(200)
  })
  it('a published listing keeps its address; a move not allowed is refused; unknown id 404', async () => {
    H.rows = [{ ...ROW, status: 'published', published_at: '2026-12-20T10:00:00Z' }]
    expect((await handleScholarshipEdit(req({ id: 'r1', input: { ...inputFrom(scholarshipFromRow(ROW)), slug: 'other' } }))).status).toBe(400)
    expect((await handleScholarshipEdit(req({ id: 'r1', status: 'draft' }))).status).toBe(400)
    expect((await handleScholarshipEdit(req({ id: 'nope', status: 'closed' }))).status).toBe(404)
  })
})

describe('SC-2: real country codes, real dates, official hosts only, long AI turns', () => {
  const OFFICIAL = 'https://www.chevening.org/scholarships/'
  const JSON_TEXT = '{"title":"Chevening Scholarships","provider":"UK Government","levels":["master"],"fields":["any"],"funding":"full","destinationRegion":"europe","destinationCountries":["UK"],"deadline":"2027-11-05","sources":[{"label":"Chevening: scholarships","url":"https://www.chevening.org/scholarships/","readOn":"2026-12-20"}]}'
  const withKey = async (fn: () => Promise<void>) => {
    const prev = process.env.ANTHROPIC_API_KEY
    process.env.ANTHROPIC_API_KEY = 'test'
    try { await fn() } finally { process.env.ANTHROPIC_API_KEY = prev }
  }
  it('keeps only real ISO 3166-1 alpha-2 codes; UK becomes GB and EL becomes GR', () => {
    expect(ISO_COUNTRY_CODES.size).toBe(249)
    for (const c of ['GB', 'GR', 'ET', 'US', 'HK', 'CN', 'SE', 'NZ']) expect(ISO_COUNTRY_CODES.has(c)).toBe(true)
    expect(countryCode(' uk ')).toBe('GB')
    expect(countryCode('el')).toBe('GR')
    for (const c of ['ZZ', 'XK', 'EU', 'GBR', '']) expect(countryCode(c)).toBeNull()
    const i = inputFrom({ destinationCountries: ['UK', 'GB', 'zz', 'el'], eligibleCountries: ['ET', 'XK', 'ng'] })
    expect(i.destinationCountries).toStrictEqual(['GB', 'GR'])
    expect(i.eligibleCountries).toStrictEqual(['ET', 'NG'])
  })
  it('an impossible date is left empty, never saved; a source read on an impossible date cannot be published', () => {
    expect(isRealDate('2028-02-29')).toBe(true)
    for (const d of ['2027-02-29', '2027-13-45', '2027-00-10', '2027-04-31', '27-01-01', '2027-1-1']) expect(isRealDate(d)).toBe(false)
    const i = inputFrom({ opensOn: '2027-02-29', deadline: '2027-13-45' })
    expect([i.opensOn, i.deadline]).toStrictEqual([null, null])
    expect(inputFrom({ deadline: ' 2028-02-29 ' }).deadline).toBe('2028-02-29')
    const good = inputFrom(scholarshipFromRow(ROW))
    expect(publishProblems({ ...good, sources: [{ label: 'a', url: 'https://www.chevening.org/', readOn: '2026-02-30' }] })).toContain('Every source needs the date it was read (YYYY-MM-DD).')
  })
  it('a source on a parent host is dropped; the same host, a sub-host or the bare host of a www. page is kept', () => {
    expect(sameSite('www.daad.de', 'www.daad.de')).toBe(true)
    expect(sameSite('apply.chevening.org', 'chevening.org')).toBe(true)
    expect(sameSite('chevening.org', 'www.chevening.org')).toBe(true)
    expect(sameSite('github.io', 'x.github.io')).toBe(false)
    expect(sameSite('co.uk', 'www.example.co.uk')).toBe(false)
    expect(sameSite('daad.de', 'www2.daad.de')).toBe(false)
    expect(sameSite('notchevening.org', 'chevening.org')).toBe(false)
    const r = parseDraft('{"title":"X Award","sources":[{"label":"a","url":"https://github.io/x","readOn":"2026-12-20"},{"label":"b","url":"https://x.github.io/y","readOn":"2026-12-20"}]}', 'https://x.github.io/award')
    expect(r.ok && r.draft.sources.map(s => s.label)).toStrictEqual(['b'])
    expect(r.ok && r.dropped).toBe(1)
  })
  it('reads a real answer shape: fetch blocks, then a fenced JSON block (L636); UK is saved as GB', async () => {
    await withKey(async () => {
      H.aiSeq = [{
        stop_reason: 'end_turn',
        content: [
          { type: 'text', text: 'I\'ll read the official page first.' },
          { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_fetch', input: { url: OFFICIAL } },
          { type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'web_fetch_result', url: OFFICIAL, content: { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'Chevening…' } }, retrieved_at: '2026-12-20T21:30:00Z' } },
          { type: 'text', text: 'Here is the JSON:\n```json\n' + JSON_TEXT + '\n```' },
        ],
      }]
      const res = await handleScholarshipDraft(req({ url: OFFICIAL, mode: 'ai' }))
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(JSON.stringify(body)).toContain('"destinationCountries":["GB"]')
      const tool = (H.aiArgs[0] as { tools: Record<string, unknown>[] }).tools[0]
      expect(tool).toStrictEqual(expect.objectContaining({ allowed_domains: ['www.chevening.org'], max_content_tokens: DRAFT_MAX_CONTENT_TOKENS }))
      expect(DRAFT_MAX_CONTENT_TOKENS).toBe(40000)
    })
  })
  it('a paused turn is continued with the assistant content, then the answer is read', async () => {
    await withKey(async () => {
      const paused = [
        { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_fetch', input: { url: OFFICIAL } },
        { type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'web_fetch_result', url: OFFICIAL, content: { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'x' } } } },
      ]
      H.aiSeq = [{ stop_reason: 'pause_turn', content: paused }, { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON_TEXT }] }]
      const res = await handleScholarshipDraft(req({ url: OFFICIAL, mode: 'ai' }))
      expect(res.status).toBe(200)
      expect(H.aiArgs.length).toBe(2)
      const second = (H.aiArgs[1] as { messages: { role: string; content: unknown }[] }).messages
      expect(second.map(m => m.role)).toStrictEqual(['user', 'assistant'])
      expect(second[1].content).toStrictEqual(paused)
    })
  })
  it('a turn that keeps pausing stops after the limit and says so plainly', async () => {
    await withKey(async () => {
      H.aiSeq = Array.from({ length: 5 }, () => ({ stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's', name: 'web_fetch', input: { url: OFFICIAL } }] }))
      const res = await handleScholarshipDraft(req({ url: OFFICIAL, mode: 'ai' }))
      expect(H.aiArgs.length).toBe(DRAFT_MAX_CONTINUES + 1)
      expect(res.status).toBe(502)
    })
  })
})

// Migration 0051 (D705, D706): the first 29 listings. Data only; run once by the SC-2 database step.
describe('migration 0051 (the first 29 listings)', () => {
  const M51 = readFileSync('migrations/0051_scholarships_first_batch.sql', 'utf8')
  const README = readFileSync('migrations/README.md', 'utf8')
  const lines = M51.split('\n')
  const s = lines.findIndex(x => /^BEGIN;/.test(x))
  const e = lines.findIndex((x, i) => i > s && /^COMMIT;/.test(x))
  const b = lines.slice(s, e + 1).join('\n')
  const values = lines.slice(s, e + 1).filter(x => x.startsWith('  (\''))
  it('is NOT APPLIED when committed, has one README row and is plain ASCII', () => {
    expect(M51).toContain('NOT APPLIED when this file was committed')
    expect(README.split('\n').filter(l => l.startsWith('| `0051_scholarships_first_batch.sql` |'))).toHaveLength(1)
    expect(/^[\x20-\x7e\n]*$/.test(M51)).toBe(true)
  })
  it('only inserts 29 listings waiting for review; no schema, rights, delete or publishing', () => {
    expect(b).not.toMatch(/ALTER TABLE|DROP |DELETE FROM|TRUNCATE|GRANT |REVOKE |CREATE |UPDATE public|published_at,|'published'/)
    expect(b.match(/^INSERT INTO public\.[a-z_]+ /gm)).toEqual(['INSERT INTO public.scholarships '])
    expect(values).toHaveLength(29)
    expect(values.every(v => v.includes(", 'pending_review', "))).toBe(true)
    expect(new Set(values.map(v => v.slice(4, v.indexOf("'", 4)))).size).toBe(29)
    expect(b).toContain("RAISE EXCEPTION 'sc2_stop: % of the 29 listings already exist, expected 0', n;")
    expect(b).toContain("SELECT 'b|inserted|29|status|pending_review|on_ethiotax|16|fingerprint|")
  })
  it('every country code it writes is a real ISO code', () => {
    const arrays = b.match(/'\{[A-Z,]*\}'::text\[\]/g) ?? []
    const codes = arrays.flatMap(a => a.slice(2, -10).split(',').filter(Boolean))
    expect(codes.length).toBeGreaterThan(29)
    expect(codes.filter(c => !ISO_COUNTRY_CODES.has(c))).toStrictEqual([])
  })
})
