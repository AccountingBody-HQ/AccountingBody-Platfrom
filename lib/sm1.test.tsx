// SM1: a person comes off an employer's post that stays; the employers' keeping period of 7 years from their last activity
// (D1325); a film that would go up without its playlist; the small sentences of the film line. Every person here is invented.
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
import { GET as opsStatus } from '@/app/api/ops-status/route'
import VideoLine, { type LineState } from '@/components/content-studio/VideoLine'
import { WORDING } from './content-studio/wording'
import { BATCH_SIZE, POST_WITH_PEOPLE_ONLY, RETENTION_RULES, dateOrFilter, runDataRetention } from './data-retention'
import { ERASED_EMAIL, ERASED_NAME } from './erased-person'
import { mayEmailEmployer } from './job-expiry'
import { listingWarnings } from './job-reading'
import { STRIP_COLUMNS, namesIn, stripPost, strippedFields, wordsWithout } from './job-strip'
import { opsStatusHold } from './ops-status'
import { getServerSupabase } from './supabase-server'
import { fakeTables, type FakeTables, type Row } from './test-helpers/fake-rest-tables'

const DB_URL = 'https://example.supabase.co', NOW = new Date('2033-12-31T06:30:00.000Z') // the cut-off is 31 December 2026
const OLD = '2026-12-30T00:00:00.000Z', NEW = '2027-01-01T00:00:00.000Z', LONG = '2020-01-01T00:00:00.000Z'
let db: FakeTables
const setup = (tables: Record<string, Row[]>) => { db = fakeTables(DB_URL, tables); vi.stubGlobal('fetch', vi.fn(db.fetch)) }
const run = async (mode: 'count' | 'on' = 'on') => (await runDataRetention({ supabase: getServerSupabase('cron'), now: NOW, mode })).rules
const post = (over: Row = {}): Row => ({ id: 'p', source: 'employer', status: 'closed', employer_email: 'ada@example.com', employer_name: 'Ada Lovelace', employer_phone: '020 7946 0000', employer_company: 'Example Ltd', manage_token: 't', application_email: null, description: 'A role.', excerpt: null, ai_excerpt: null, admin_notes: null, created_at: LONG, expires_at: null, closed_at: OLD, ...over })
const brief = (over: Row = {}): Row => ({ id: 'b', contact_email: 'ada@example.com', status: 'closed', created_at: OLD, reviewed_at: null, last_reply_at: null, ...over })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL); vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key'); vi.stubEnv('JOB_RETENTION', undefined)
  for (const level of ['log', 'error', 'warn'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  opsStatusHold.clear()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the words of a post without a person', () => {
  const details = { emails: ['ada.l@example.com'], phone: '+44 20 7946 0000', name: 'Ada Lovelace' }
  it('the address, the number as it is written and the full name go, in any letter case', () => {
    expect(wordsWithout('Write to ADA.L@example.com, ring +44 20 7946 0000 or ask for ada  lovelace.', details)).toBe('Write to [removed], ring [removed] or ask for [removed].')
    expect(wordsWithout('<a href="mailto:ada.l@example.com">Ada Lovelace</a>', details)).toBe('<a href="mailto:[removed]">[removed]</a>')
  })
  it('a longer address, number or name that only holds it stays, and so does everything else', () => {
    for (const text of ['Write to xada.l@example.com', 'jo.ada.l@example.com', 'ada.l@example.community', 'ada.l@example.com.au', '+44 20 7946 00001', 'Ada Lovelaces', 'Dada Lovelace', 'Ada', 'Lovelace & Co']) expect(wordsWithout(text, details)).toBe(text)
  })
  it('one name alone, a short number and an empty detail take nothing out of the words', () => {
    expect(wordsWithout('A bookkeeper for May 2027, extension 12345.', { emails: ['', 'May'], phone: '12345', name: 'May' })).toBe('A bookkeeper for May 2027, extension 12345.')
    expect(wordsWithout('Any text.', { emails: [] })).toBe('Any text.')
    // NL8: a desk or a firm in the name's place is nobody's name.
    for (const name of ['HR Team', 'Hiring Manager', 'Human Resources', 'Example Accounting Ltd', 'The Recruitment Desk', 'Example Partners', 'Example Payroll Services', 'Jane Smith & Co', 'Beispiel Steuer GmbH']) expect(wordsWithout(`Write to the ${name}.`, { emails: [], name })).toBe(`Write to the ${name}.`)
    expect(wordsWithout('Write to Chris Teamer.', { emails: [], name: 'Chris Teamer' })).toBe('Write to [removed].')
    expect(wordsWithout('Write to ada.l@example.com. Thanks.', { emails: ['ada.l@example.com'] })).toBe('Write to [removed]. Thanks.')
    // PD1: a sentence that begins right behind the full stop does not make the address a longer one; a longer one stays.
    for (const [text, clean] of [['ada.l@example.com.Please apply', '[removed].Please apply'], ['ada.l@example.com.Ask us', '[removed].Ask us'], ['ada.l@example.com.please apply', '[removed].please apply'], ['ada.l@example.com.', '[removed].'], ['ada.l@example.com.au', 'ada.l@example.com.au'], ['ada.l@example.com.org, x', 'ada.l@example.com.org, x'], ['ADA.L@EXAMPLE.COM.Now', '[removed].Now'],
      // FR1: a small word right behind; a dash of a list right before; a hyphen that ends there; a longer address in capitals.
      ['ada.l@example.com.or ring us', '[removed].or ring us'], ['-ada.l@example.com', '-[removed]'], ['x-ada.l@example.com', 'x-ada.l@example.com'], ['x.ada.l@example.com', 'x.ada.l@example.com'], ['ada.l@example.com- today', '[removed]- today'], ['ada.l@example.com-uk.org', 'ada.l@example.com-uk.org'], ['ADA.L@EXAMPLE.COM.AU', 'ADA.L@EXAMPLE.COM.AU'], ['ada.l@example.com.info', 'ada.l@example.com.info'],
      // FR2: an address between the underscores of slanted text goes; one that only ends another's name stays.
      ['_ada.l@example.com_', '_[removed]_'], ['x_ada.l@example.com', 'x_ada.l@example.com']]) expect(wordsWithout(text, { emails: ['ada.l@example.com'] })).toBe(clean)
  })
  it('FR1: the team\'s reason for a refusal is among the words that are cleaned', () => {
    const row = { id: 'x', status: 'rejected', employer_email: 'ada.l@example.com', employer_name: 'Ada Lovelace', employer_phone: null, application_email: null, rejection_reason: 'Ada Lovelace did not say what is paid.' }
    expect(STRIP_COLUMNS).toContain('rejection_reason'); expect(strippedFields(row, { poster: true, taker: false }, new Date())).toMatchObject({ rejection_reason: '[removed] did not say what is paid.' })
  })
  it('PD1: a name field that holds a role, a firm or a title beside the person gives the person’s name', () => {
    for (const [field, names] of [['Jane Smith, HR Manager', ['Jane Smith']], ['HR Manager (Jane Smith)', ['Jane Smith']], ['Dr. Jane Smith', ['Jane Smith']], ['Mr John Paul Jones - Example Ltd', ['John Paul Jones']], ['Jane Smith / Bo Berg', ['Jane Smith', 'Bo Berg']], ['Steve Jobs', ['Steve Jobs']],
      // FR1: a role that is none of the first list, a place, a name written the other way round, Ethiopian titles, two people.
      ['Jane Smith, Finance Director', ['Jane Smith']], ['Creative Director, Jane Smith', ['Jane Smith']], ['Chartered Accountant, Jane Smith', ['Jane Smith']], ['Head of People, Jane Smith', ['Jane Smith']], ['Jane Smith, Addis Ababa', ['Jane Smith']], ['Smith, Jane', ['Jane Smith', 'Smith, Jane']], ['W/ro Almaz Bekele', ['Almaz Bekele']], ['Ato Abebe Kebede', ['Abebe Kebede']], ['Donato Rossi', ['Donato Rossi']],
      ['Jane Smith and Tom Brown', ['Jane Smith', 'Tom Brown']], ['Jane Smith & Tom Brown', ['Jane Smith', 'Tom Brown']], ['Jane Smith at Example Tax', ['Jane Smith']], ['Jane Smith: Head of Tax', ['Jane Smith']], ['Finance, Director', []],
      // FR2: the short form of Woizero; a turned name with its role behind it; a place behind a turned name stays in the words.
      ['W/o Almaz Bekele', ['Almaz Bekele']], ['Smith, Jane, HR Manager', ['Jane Smith', 'Smith, Jane']], ['Smith, Jane (HR)', ['Jane Smith', 'Smith, Jane']], ['Smith, Jane - Finance Director', ['Jane Smith', 'Smith, Jane']], ['Smith, Jane, Addis Ababa', ['Jane Smith', 'Smith, Jane', 'Addis Ababa']],
      // FR3: a firm and a place before the person; a second person behind a turned name. Every full name behind the turned one counts: cutting a place is the smaller harm.
      ['Example, Nairobi, Jane Smith', ['Nairobi Example', 'Example, Nairobi', 'Jane Smith']], ['Smith, Jane, HR and Tom Brown', ['Jane Smith', 'Smith, Jane', 'Tom Brown']], ['Smith, Jane - Tom Brown', ['Jane Smith', 'Smith, Jane', 'Tom Brown']], ['Smith, Jane, HR Manager', ['Jane Smith', 'Smith, Jane']], ['Anne-Marie Lloyd', ['Anne-Marie Lloyd']], ['Jane', []], ['Dr Smith', []], ['HR Team', []], ['', []]] as const) expect([field, namesIn(field)]).toEqual([field, names])
    expect(wordsWithout('Contact: Jane Smith, HR Manager. JANE SMITH reads every letter; the HR Manager answers.', { emails: [], name: 'Jane Smith, HR Manager' })).toBe('Contact: [removed], HR Manager. [removed] reads every letter; the HR Manager answers.')
  })
})

describe('what is written to a post', () => {
  const at = new Date('2026-12-31T18:00:00.000Z'), both = { poster: true, taker: true }
  it('the poster goes and an open post is closed in the same write; the company stays', () => {
    for (const status of ['draft', 'pending_payment', 'pending_approval', 'active']) {
      expect(strippedFields(post({ status, closed_at: null }), { poster: true, taker: false }, at)).toStrictEqual({ employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, employer_phone: null, manage_token: null, status: 'closed', closed_at: '2026-12-31T18:00:00.000Z' })
    }
  })
  it('a post that is over keeps its state and its day', () => {
    for (const status of ['closed', 'expired', 'rejected']) expect(strippedFields(post({ status }), { poster: true, taker: false }, at)).toStrictEqual({ employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, employer_phone: null, manage_token: null })
  })
  it('the one who takes the applications goes alone; the poster and the poster’s words stay', () => {
    const row = post({ application_email: 'bo@example.com', description: 'Ask Ada Lovelace or bo@example.com.', admin_notes: 'bo@example.com rang' })
    expect(strippedFields(row, { poster: false, taker: true }, at)).toStrictEqual({ application_email: null, description: 'Ask Ada Lovelace or [removed].', admin_notes: '[removed] rang' })
    expect(strippedFields(row, both, at)).toMatchObject({ employer_email: ERASED_EMAIL, application_email: null, description: 'Ask [removed] or [removed].' })
  })
  it('is refused when the post changed since it was read, and writes nothing then', async () => {
    setup({ jobs: [post({ status: 'active' })] })
    expect(await stripPost(getServerSupabase('admin'), post({ status: 'pending_approval' }), both, at)).toStrictEqual({ ok: false, code: 'count_mismatch' })
    expect(db.tables.jobs[0].employer_email).toBe('ada@example.com')
    expect(await stripPost(getServerSupabase('admin'), post({ status: 'active' }), both, at)).toStrictEqual({ ok: true })
    expect(db.tables.jobs[0]).toMatchObject({ employer_email: ERASED_EMAIL, status: 'closed' })
    db.problem = () => 'fail'; expect((await stripPost(getServerSupabase('admin'), post(), both, at)).ok).toBe(false)
  })
  it('nobody is ever written to at the placeholder, and it raises no false warning beside the post', () => {
    expect(mayEmailEmployer({ source: 'employer', employer_email: ERASED_EMAIL })).toBe(false)
    const words = (employer_email: string) => listingWarnings({ description: 'x'.repeat(300), application_url: 'https://jobs.example.org/a', application_email: null, employer_email, salary_text: 'x', salary_min: 1, salary_max: 2, location_text: 'London', location_country: 'United Kingdom' })
    expect(words(ERASED_EMAIL)).toStrictEqual([]); expect(words('ada@example.com')).toHaveLength(1)
    expect(readFileSync(join(process.cwd(), 'app/api/jobs/employer/webhook/route.ts'), 'utf8')).toContain('} else if (job && job.employer_email !== ERASED_EMAIL) {')
  })
  it('reads every column that it may have to clean', () => {
    for (const column of ['status', 'employer_email', 'employer_name', 'employer_phone', 'application_email', 'description', 'excerpt', 'ai_excerpt', 'admin_notes']) expect(STRIP_COLUMNS.split(', ')).toContain(column)
  })
})

describe('7 years from the employer’s last activity (R10, R11)', () => {
  it('a brief goes and a post stays without its people once everything of the employer is older', async () => {
    setup({ employer_briefs: [brief()], jobs: [post({ application_email: 'bo@example.com', description: 'Ask Ada Lovelace.' })] })
    const rules = await run()
    expect([rules.R10, rules.R11]).toStrictEqual([{ due: 1, deleted: 1 }, { due: 1, deleted: 1 }])
    expect(db.tables.employer_briefs).toStrictEqual([])
    expect(db.tables.jobs[0]).toMatchObject({ employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, employer_phone: null, application_email: null, manage_token: null, description: 'Ask [removed].', status: 'closed', closed_at: OLD, employer_company: 'Example Ltd' })
    // The next day finds nothing left to do.
    expect((await run()).R11).toStrictEqual({ due: 0, deleted: 0 })
  })
  const waits: [string, Row[], Row[]][] = [
    ['a post that is live, however old its day', [post(), post({ id: 'q', status: 'active', closed_at: null, employer_email: 'Ada@Example.com' })], []],
    ['a post that closed later', [post(), post({ id: 'q', closed_at: NEW })], []],
    ['a post that ran out later', [post(), post({ id: 'q', status: 'expired', closed_at: null, expires_at: NEW })], []],
    ['a post that was sent later', [post(), post({ id: 'q', status: 'rejected', closed_at: null, created_at: NEW })], []],
    ['a brief that was sent later', [post()], [brief({ created_at: NEW })]],
    ['a brief that was dealt with later', [post()], [brief({ reviewed_at: NEW })]],
    ['a brief that was answered later', [post()], [brief({ last_reply_at: NEW })]],
  ]
  it.each(waits)('everything of the employer waits for %s', async (_name, jobs, employer_briefs) => {
    setup({ jobs: [...jobs, post({ id: 'z', employer_email: 'zoe@example.com' })], employer_briefs: [...employer_briefs, brief({ id: 'old' })] })
    const rules = await run()
    expect([rules.R10, rules.R11]).toStrictEqual([{ due: 0, deleted: 0 }, { due: 1, deleted: 1 }]) // only Zoe's
    expect(db.tables.jobs.filter(j => j.employer_email === ERASED_EMAIL).map(j => j.id)).toStrictEqual(['z']); expect(db.tables.employer_briefs).toHaveLength(employer_briefs.length + 1)
  })
  it('the day a post closed counts before the day it would have run out', async () => {
    setup({ jobs: [post({ closed_at: OLD, expires_at: NEW })] }); expect((await run()).R11).toStrictEqual({ due: 1, deleted: 1 })
  })
  it('a post whose poster was erased earlier still loses the one who takes the applications; erased posters are not one employer', async () => {
    setup({ jobs: [post({ employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, application_email: 'bo@example.com' }), post({ id: 'q', employer_email: ERASED_EMAIL, closed_at: NEW })] })
    expect((await run()).R11).toStrictEqual({ due: 1, deleted: 1 }); expect(db.tables.jobs[0].application_email).toBeNull()
  })
  it('counting changes nothing', async () => {
    setup({ employer_briefs: [brief()], jobs: [post()] }); const before = JSON.stringify([db.tables.jobs, db.tables.employer_briefs]), rules = await run('count')
    expect([rules.R10, rules.R11]).toStrictEqual([{ due: 1, deleted: 0 }, { due: 1, deleted: 0 }]); expect(JSON.stringify([db.tables.jobs, db.tables.employer_briefs])).toBe(before)
  })
  it('goes past a whole batch of employers who are still active, and asks of each address once', async () => {
    const many = Array.from({ length: BATCH_SIZE }, (_, i) => post({ id: `a${String(i).padStart(4, '0')}` }))
    setup({ jobs: [...many, post({ id: 'live', closed_at: NEW }), post({ id: 'z', employer_email: 'zoe@example.com' })] })
    expect((await run()).R11).toStrictEqual({ due: 1, deleted: 1 }); expect(db.requests.filter(r => r.table === 'jobs' && r.params.some(([k]) => k === 'employer_email'))).toHaveLength(2)
  })
  it('a look at the employer that fails takes nobody off, and says so', async () => {
    setup({ jobs: [post()], employer_briefs: [] }); db.problem = r => (r.table === 'employer_briefs' && r.params.some(([k]) => k === 'contact_email') ? 'fail' : undefined)
    expect((await run()).R11).toStrictEqual({ due: null, deleted: 0, error: '22P02' }); expect(db.tables.jobs[0].employer_email).toBe('ada@example.com')
  })
  it('a write that fails ends the rule with what was done', async () => {
    setup({ jobs: [post()] }); db.problem = r => (r.method === 'PATCH' ? 'fail' : undefined)
    expect((await run()).R11).toStrictEqual({ due: 1, deleted: 0, error: '22P02' })
  })
  it('the filters', () => {
    const c = '2026-12-31T00:00:00.000Z', rule = (id: string) => RETENTION_RULES.find(r => r.id === id)!
    expect(dateOrFilter(rule('R11'), c)).toBe(`closed_at.lt."${c}",and(closed_at.is.null,expires_at.lt."${c}"),and(closed_at.is.null,expires_at.is.null,created_at.lt."${c}")`)
    expect(dateOrFilter(rule('R10'), c)).toBe(`and(created_at.lt."${c}",or(reviewed_at.is.null,reviewed_at.lt."${c}"),or(last_reply_at.is.null,last_reply_at.lt."${c}"))`)
    expect(POST_WITH_PEOPLE_ONLY).toBe(`and(source.eq.employer,status.neq.active,or(employer_email.neq."noreply+erased@accountingbody.com",application_email.not.is.null))`)
  })
  it('NL8: what the policy calls the last activity is written down: an employer\'s own change of a brief, and the day a refund closed a post', () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
    expect(read('app/api/recruitment/update-employer/route.ts')).toContain('.update({ ...allowedFields, reviewed_at: new Date().toISOString() })')
    expect(read('app/api/jobs/employer/webhook/route.ts')).toContain(".update({ payment_status: 'refunded', status: 'closed', closed_at: new Date().toISOString() })")
    expect(read('app/privacy-policy/page.tsx')).toContain('which is the day your last post closed (for a post we did not accept, the day you sent it or, if that is later, the day we refunded or closed it), or the last time you sent or changed a brief or we moved it on or answered it.')
  })
  it('the alarm looks as the clean-up does: late for a record left behind, quiet for one that waits, unknown when it cannot be read', async () => {
    vi.stubEnv('RETENTION_DELETE', 'on')
    const word = async () => { opsStatusHold.clear(); return ((await (await opsStatus()).json()) as { checks: Record<string, string> }).checks['data-retention'] }
    const left = post({ closed_at: '2026-12-01T00:00:00.000Z' })
    setup({ jobs: [left] }); expect(await word()).toBe('late')
    setup({ jobs: [left, post({ id: 'q', closed_at: NEW })] }); expect(await word()).toBe('ok')
    setup({ jobs: [left] }); db.problem = r => (r.table === 'employer_briefs' ? 'fail' : undefined); expect(await word()).toBe('unknown')
  })
})

describe('the film line', () => {
  const file = (id: number, name: string, kind: string) => ({ id, name, kind })
  const video = (over: object = {}) => ({ tag: 'video-a-7', name: 'a', title: 'A film', on: '2026-12-31T10:00:00Z', good: true, says: ['ok: the captions'], from: [], youtube: null, clock: null, files: [file(1, 'a.mp4', 'video'), file(2, 'a-chapters.txt', 'other'), file(3, 'a-result.txt', 'other'), file(4, 'a-scenes.png', 'other')], ...over })
  const shown = (over?: object) => renderToStaticMarkup(<VideoLine apiBase="/x" state={{ line: { on: true, open: 0, lost: [], videos: [video(over)], more: false }, error: null, busy: false, look: async () => {}, older: async () => {}, renew: async () => {} } as unknown as LineState} />)
  it('three files have three names', () => {
    const html = shown(); for (const name of Object.values(WORDING.lineOther)) expect(html.split(name)).toHaveLength(2)
    expect(html).not.toContain(WORDING.lineFile.other)
  })
  it('what was checked stands open when something was not done, and is folded when all is well', () => {
    expect(shown()).not.toMatch(/<details[^>]* open/); expect(shown({ says: ['ok: the captions', 'NOT DONE: the picture (403 forbidden)'] })).toMatch(/<details[^>]* open/); expect(shown({ good: false })).toMatch(/<details[^>]* open/)
  })
  it('the word of the order goes once the film stands on YouTube, and each question has its own yes', () => {
    const source = readFileSync(join(process.cwd(), 'components/content-studio/VideoLine.tsx'), 'utf8')
    expect(source).toContain("{said && !(video.youtube && said.text === WORDING.uploadOrdered) ? said.text : ''}")
    expect(source).toContain("yes: action === 'to-youtube' ? WORDING.uploadAnyway : WORDING.lookedYes")
  })
})
