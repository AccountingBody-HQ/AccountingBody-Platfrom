// FM1: what a public form's route takes from the body it was sent.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { BRIEF_FIELDS, CANDIDATE_FIELDS, EMPLOYER_JOB_FIELDS, LINKEDIN_TEXT, cleanFields, notJson, postedBody, type FieldRules } from './form-body'
import { choicesOf, choicesText } from './choices'
import { readEmployerJob } from './employer-job'
import { parseDirectJobsQuery } from '@/app/api/jobs/direct/load'
import { EMAIL_SHAPE_TEXT, TOO_LONG_TEXT, WEB_ADDRESS_TEXT } from './network-form'

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const RULES: FieldRules = { a: ['text', 5], m: ['long', 20], e: ['email', 20], l: ['link', 40], t: ['list', 2] }
const clean = (body: Record<string, unknown>) => cleanFields(body, RULES)
const post = (body?: string) => new Request('http://x.test/', { method: 'POST', body })

describe('the fields', () => {
  it('text is one line, trimmed; a long text keeps its breaks', () => {
    expect(clean({ a: ' b\r\n\u0000c ', m: ' one\n\ttwo\u0000\u007f\r\n', other: 7, flag: true })).toEqual({ ok: true, body: { a: 'b   c', m: 'one\n\ttwo', other: 7, flag: true } })
  })
  it('a field that was not sent stays out; one of another kind counts as not sent', () => {
    const r = clean({ a: 7 }); expect(r).toEqual({ ok: true, body: { a: undefined } }); expect(r.ok && 'm' in r.body).toBe(false)
    for (const odd of [null, {}, [], true, 0]) expect(clean({ e: odd, l: odd, m: odd })).toEqual({ ok: true, body: { e: undefined, l: undefined, m: undefined } })
  })
  it('the length counts without the spaces around it, to the last letter', () => {
    expect(clean({ a: '  12345  ' }).ok).toBe(true)
    expect(clean({ a: '123456' })).toEqual({ ok: false, error: TOO_LONG_TEXT })
    expect(clean({ m: 'x'.repeat(21) })).toEqual({ ok: false, error: TOO_LONG_TEXT })
  })
  it('an address has its shape; an empty one is left to the route', () => {
    expect(clean({ e: ' a@b.co ' })).toEqual({ ok: true, body: { e: 'a@b.co' } })
    expect(clean({ e: '' })).toEqual({ ok: true, body: { e: '' } })
    expect(clean({ e: 'a@b' })).toEqual({ ok: false, error: EMAIL_SHAPE_TEXT })
  })
  it('a link gets its scheme and is never a script', () => {
    expect(clean({ l: 'example.com/x' })).toEqual({ ok: true, body: { l: 'https://example.com/x' } })
    expect(clean({ l: '' })).toEqual({ ok: true, body: { l: '' } })
    for (const l of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com', 'x']) expect(clean({ l }), l).toEqual({ ok: false, error: WEB_ADDRESS_TEXT })
  })
  it('a list holds short texts only', () => {
    expect(clean({ t: [' a ', 1, null, '', { b: 1 }, 'c\u0000'] })).toEqual({ ok: true, body: { t: ['a', 'c'] } })
    expect(clean({ t: 'a,b' })).toEqual({ ok: true, body: { t: undefined } })
    expect(clean({ t: ['a', 'b', 'c'] })).toEqual({ ok: false, error: TOO_LONG_TEXT })
    expect(clean({ t: ['x'.repeat(201)] })).toEqual({ ok: false, error: TOO_LONG_TEXT })
  })
})

describe('the body', () => {
  it('is an object, or none', async () => {
    expect(await postedBody(post('{"a":1}'))).toEqual({ a: 1 })
    for (const b of [undefined, '', '{', 'null', '[]', '"x"', '7']) expect(await postedBody(post(b)), String(b)).toBeNull()
  })
  it('a fault that is not about JSON is thrown on, so that it is reported', async () => {
    expect(notJson(new SyntaxError('x'))).toBeNull()
    expect(() => notJson(new Error('lost'))).toThrow('lost')
    await expect(postedBody({ json: async () => { throw new Error('lost') } } as unknown as Request)).rejects.toThrow('lost')
  })
})

describe('an employer\'s job', () => {
  const job = { title: 'Accountant', company_name: 'X', description: 'y', location_text: 'London', employer_email: 'hr@example.com', employer_name: 'A', employer_company: 'X', apply_method: 'external', application_url: 'https://example.com/apply' }
  it('is refused with a script for a link, an address that is none, or an endless title', () => {
    expect(readEmployerJob({ ...job, application_url: 'javascript:alert(1)' }, false)).toEqual({ ok: false, error: WEB_ADDRESS_TEXT })
    expect(readEmployerJob({ ...job, employer_email: 'hr' }, false)).toEqual({ ok: false, error: EMAIL_SHAPE_TEXT })
    expect(readEmployerJob({ ...job, application_email: 'x@' }, false)).toEqual({ ok: false, error: EMAIL_SHAPE_TEXT })
    expect(readEmployerJob({ ...job, title: 'x'.repeat(201) }, false)).toEqual({ ok: false, error: TOO_LONG_TEXT })
    expect(readEmployerJob({ ...job, title: { a: 1 } }, false)).toEqual({ ok: false, error: 'Please fill in: job title.' })
  })
  it('keeps the breaks of its description', () => {
    const r = readEmployerJob({ ...job, description: 'one\n\ntwo' }, false); expect(r.ok && r.job.description).toBe('one\n\ntwo')
  })
})

describe('numbers of the job list', () => {
  const q = (s: string) => parseDirectJobsQuery(new URLSearchParams(s)).baseParams
  it('are whole and in reach of the database', () => {
    expect(q('salary_min=45000.5&salary_max=1e30&posted_within=99999999')).toMatchObject({ salaryMin: 45001, salaryMax: 2_000_000_000, postedWithin: 3650 })
    expect(q('salary_min=-5&salary_max=x&posted_within=')).toMatchObject({ salaryMin: 0, salaryMax: undefined, postedWithin: undefined })
    expect(q('salary_min=1e400&salary_max=Infinity')).toMatchObject({ salaryMin: undefined, salaryMax: undefined })
  })
})

describe('every public form route', () => {
  it('reads its body here', () => {
    const forms = ['contact', 'subscribe', 'unsubscribe', 'help-request', 'firms-application', ...readdirSync(join(process.cwd(), 'app/api/recruitment')).map((d) => 'recruitment/' + d)]
    for (const name of forms) {
      const s = read(`app/api/${name}/route.ts`)
      expect(s, name).not.toContain('req.json()')
      if (s.includes('export async function POST') && !s.includes('pressedFields(')) expect(s, name).toContain('postedBody(req)')
    }
  })
  it('the columns a brief and a candidate can change are all in the rules', () => {
    for (const [f, rules] of [['update-employer', BRIEF_FIELDS], ['update-candidate', CANDIDATE_FIELDS]] as const) {
      const names = Array.from(read(`app/api/recruitment/${f}/route.ts`).matchAll(/if \(body\.(\w+) !== undefined\)/g)).map((m) => m[1])
      expect(names.length).toBeGreaterThan(5)
      for (const n of names) expect(rules, n).toHaveProperty(n)
    }
  })
})

describe('WK7: a country page and a provider page tell a failed read', () => {
  it('no scholarship is listed, or none could be loaded', () => {
    const s = read('app/countries/[slug]/page.tsx')
    expect(s).toContain('{scholarships.ok ? <>No scholarship is listed for {where} yet.</> : <>The scholarships could not be loaded just now.</>}')
  })
})

describe('FX1: several choices kept as one text', () => {
  it('reads a list, a text, and the list that was once stored as text', () => {
    for (const value of [['Permanent', ' Remote only ', 'Permanent', 7, ''], 'Permanent, Remote only', ' Permanent ,, Remote only,', '["Permanent","Remote only"]']) expect(choicesOf(value)).toEqual(['Permanent', 'Remote only'])
    for (const none of ['', '  ', '[]', null, undefined, 7, {}, [null]]) expect([choicesOf(none), choicesText(none)]).toEqual([[], ''])
    expect(choicesOf('[not a list')).toEqual(['[not a list'])
    expect(choicesText(['A', 'B'])).toBe('A, B')
  })
  it('a field of choices takes both forms, and refuses too many or an endless one', () => {
    const rules: FieldRules = { c: ['choices', 2] }
    for (const c of [['A', 'B\u0000'], 'A, B', '["A","B"]']) expect(cleanFields({ c }, rules)).toEqual({ ok: true, body: { c: 'A, B' } })
    for (const c of ['A,B,C', ['A', 'B', 'C'], 'x'.repeat(201)]) expect(cleanFields({ c }, rules)).toEqual({ ok: false, error: TOO_LONG_TEXT })
    for (const c of [7, null, { a: 1 }, '']) expect(cleanFields({ c }, rules)).toEqual({ ok: true, body: { c: '' } })
  })
  it('a LinkedIn answer that is no address is named in the refusal', () => {
    for (const linkedin_url of ['Ada Lovelace', '@ada']) expect(cleanFields({ linkedin_url }, CANDIDATE_FIELDS)).toEqual({ ok: false, error: LINKEDIN_TEXT })
    expect(cleanFields({ linkedin_url: 'linkedin.com/in/ada' }, CANDIDATE_FIELDS)).toEqual({ ok: true, body: { linkedin_url: 'https://linkedin.com/in/ada' } })
    expect(cleanFields({ application_url: 'Ada Lovelace' }, EMPLOYER_JOB_FIELDS)).toEqual({ ok: false, error: WEB_ADDRESS_TEXT })
  })
  // A browser refuses "linkedin.com/in/ada" in a box of type url before anything is sent, though the check here completes it.
  it('the four public pages with a box for a web address do not refuse one without https', () => {
    for (const f of ['jobs/post-a-job/PostAJobClient', 'jobs/find-work/FindWorkClient', 'jobs/find-work/manage/FindWorkManageClient', 'freelancing-pathways/FreelancingPathwaysClient']) {
      const page = readFileSync(join(process.cwd(), `app/${f}.tsx`), 'utf8')
      expect(page).toContain('type="text" inputMode="url"'); expect(page).not.toContain('type="url"')
    }
  })
  it('is the rule of the three questions of a registration', () => {
    for (const f of ['role_types', 'jurisdictions', 'languages']) expect(CANDIDATE_FIELDS[f][0]).toBe('choices')
  })
})
