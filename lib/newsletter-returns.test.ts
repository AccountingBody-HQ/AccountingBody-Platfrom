// PV1: bounces and complaints read back from the mail service.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_PAGES, WRITE_MS, cameOf, momentOf, readReturns, type KeptMail, type MailList } from './newsletter-returns'
import { cameWords } from './newsletter-words'

type Row = { id: string; email: string; platform: string; status: string; last_confirmation_sent_at: string | null; confirmed_at?: string | null; unsubscribed_at?: string | null }
const S = '2027-01-01T00:00:00Z', NOPAUSE = async () => {}
const row = (email: string, platform = 'ab', over: Partial<Row> = {}): Row => ({ id: `${platform}-${email}`, email, platform, status: 'subscribed', last_confirmation_sent_at: '2026-12-01T00:00:00Z', ...over })
const mail = (to: string, last_event: string, over: Partial<KeptMail> = {}): KeptMail => ({ id: `m-${to}-${last_event}`, to: [to], from: 'Accounting Body <noreply@accountingbody.com>', subject: 'Week one', created_at: '2027-01-01 10:00:00.12+00', last_event, ...over })
function base(rows: Row[], fail?: 'read' | 'write') {
  const from = () => {
    const tests: ((r: Row) => boolean)[] = []; let change: Partial<Row> | null = null
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q, update: (c: Partial<Row>) => { change = c; return q },
      eq: (k: keyof Row, v: unknown) => { tests.push(r => r[k] === v); return q }, in: (k: keyof Row, v: unknown[]) => { tests.push(r => v.includes(r[k])); return q },
      ilike: (k: keyof Row, v: string) => { tests.push(r => String(r[k]).toLowerCase() === v.replace(/\\(.)/g, '$1').toLowerCase()); return q },
      then: (done: (v: unknown) => void) => { if (fail === (change ? 'write' : 'read')) return done({ data: null, error: { code: '57014' } }); const hit = rows.filter(r => tests.every(t => t(r))); if (change) hit.forEach(r => Object.assign(r, change)); done({ data: hit.map(r => ({ ...r })), error: null }) },
    }
    return q
  }
  return { from } as never
}
const pages = (...all: KeptMail[][]): { list: MailList; asked: unknown[] } => { const asked: unknown[] = []; return { asked, list: async p => { asked.push(p); const i = asked.length - 1; return { data: { data: all[i] ?? [], has_more: i < all.length - 1 }, error: null } } } }
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('who leaves the list', () => {
  it('an address that bounced or complained, on both sites, in any letter case; nobody else', async () => {
    const rows = [row('Gone@x.test'), row('gone@x.test', 'et'), row('spam@x.test'), row('fine@x.test'), row('late@x.test'), row('left@x.test', 'ab', { status: 'unsubscribed' }), row('sup@x.test')]
    const r = await readReturns({ supabase: base(rows), list: pages([mail('gone@x.test', 'bounced'), mail('spam@x.test', 'complained'), mail('spam@x.test', 'bounced'), mail('fine@x.test', 'opened'), mail('late@x.test', 'delivery_delayed'), mail('left@x.test', 'complained'), mail('sup@x.test', 'suppressed'), mail('never@x.test', 'bounced')]).list, since: new Date(S), pause: NOPAUSE })
    expect(r).toMatchObject({ kind: 'read', read: 8, whole: true, off: { bounced: 3, complained: 1 } }); expect(rows.map(x => x.status)).toEqual(['bounced', 'bounced', 'complained', 'subscribed', 'subscribed', 'unsubscribed', 'bounced']); expect(rows[0].unsubscribed_at).toBeTruthy(); expect(rows[3].unsubscribed_at).toBeUndefined()
  })
  it('who confirmed the address anew after that e-mail stays', async () => {
    const rows = [row('back@x.test', 'ab', { last_confirmation_sent_at: '2027-01-01T11:00:00Z' }), row('old@x.test', 'ab', { last_confirmation_sent_at: null })]
    expect(await readReturns({ supabase: base(rows), list: pages([mail('back@x.test', 'bounced'), mail('old@x.test', 'bounced')]).list, since: new Date(S), pause: NOPAUSE })).toMatchObject({ off: { bounced: 1, complained: 0 } }); expect(rows.map(x => x.status)).toEqual(['subscribed', 'bounced'])
  })
  it('PV2: a yes given while he was still on the list counts too; an e-mail that arrived later outweighs an earlier bounce, never a complaint', async () => {
    const rows = [row('again@x.test', 'ab', { confirmed_at: '2027-01-01T12:00:00Z' }), row('before@x.test', 'ab', { confirmed_at: '2027-01-01T09:00:00Z' }), row('well@x.test'), row('worse@x.test'), row('angry@x.test')], later = { created_at: '2027-01-01T13:00:00Z' }
    const r = await readReturns({ supabase: base(rows), list: pages([mail('well@x.test', 'delivered', later), mail('worse@x.test', 'bounced', later), mail('angry@x.test', 'opened', later), mail('again@x.test', 'bounced'), mail('before@x.test', 'bounced'), mail('well@x.test', 'bounced'), mail('worse@x.test', 'delivered'), mail('angry@x.test', 'complained')]).list, since: new Date(S), pause: NOPAUSE })
    expect(rows.map(x => x.status)).toEqual(['subscribed', 'bounced', 'subscribed', 'bounced', 'complained']); expect(r).toMatchObject({ off: { bounced: 2, complained: 1 } })
  })
  it('TB1: a complaint and a bounce keep a day of their own: a yes after the complaint and an e-mail that arrived after the bounce leave the reader on the list', async () => {
    const day = (h: number) => ({ created_at: `2027-01-01T${h}:00:00Z` }), rows = [row('both@x.test', 'ab', { confirmed_at: '2027-01-01T11:00:00Z' }), row('spam@x.test', 'ab', { confirmed_at: '2027-01-01T11:00:00Z' }), row('gone@x.test', 'ab', { confirmed_at: '2027-01-01T11:00:00Z' })]
    const r = await readReturns({ supabase: base(rows), since: new Date(S), pause: NOPAUSE, list: pages([mail('both@x.test', 'delivered', day(13)), mail('both@x.test', 'bounced', day(12)), mail('both@x.test', 'complained', day(10)), mail('spam@x.test', 'complained', day(12)), mail('spam@x.test', 'bounced', day(10)), mail('gone@x.test', 'bounced', day(12)), mail('gone@x.test', 'complained', day(10))]).list })
    expect(rows.map(x => x.status)).toEqual(['subscribed', 'complained', 'bounced']); expect(r).toMatchObject({ off: { bounced: 1, complained: 1 } })
  })
  it('TB1: the clock is asked before each request of an address', async () => {
    for (const asks of [3, 4]) {   // the look at the pages asks it twice, then: before the row, before the yes, before the writing
      const rows = [row('a@x.test')], clock = vi.spyOn(Date, 'now'); for (let i = 0; i < asks; i++) clock.mockReturnValueOnce(0); clock.mockReturnValue(1_000 + WRITE_MS)
      const r = await readReturns({ supabase: base(rows), list: pages([mail('a@x.test', 'bounced')]).list, since: new Date(S), deadline: 1_000, pause: NOPAUSE }); clock.mockRestore()
      expect([r, rows[0].status]).toMatchObject([{ whole: false, off: { bounced: 0 } }, 'subscribed'])
    }
  })
  it('PV2: a moment that cannot be read takes nobody off', async () => { const rows = [row('odd@x.test')]; await readReturns({ supabase: base(rows), list: pages([mail('odd@x.test', 'bounced', { created_at: 'yesterday' })]).list, since: new Date(S), pause: NOPAUSE }); expect(rows[0].status).toBe('subscribed') })
  it('the words of the service, and its two ways of writing a moment', () => {
    expect(['delivered', 'opened', 'clicked', 'bounced', 'suppressed', 'complained', 'failed', 'canceled', 'sent', 'queued', 'delivery_delayed', 'something new'].map(cameOf)).toEqual(['delivered', 'delivered', 'delivered', 'bounced', 'bounced', 'complained', 'failed', 'failed', 'waiting', 'waiting', 'waiting', 'waiting'])
    expect([momentOf('2027-01-01 10:00:00.5+00'), momentOf('2027-01-01T10:00:00.500Z'), momentOf('2027-01-01T12:00:00.5+02:00')]).toEqual(Array(3).fill(Date.parse('2027-01-01T10:00:00.5Z')))
  })
})
describe('how far it looks', () => {
  it('page after page, until an e-mail older than asked; then no further', async () => {
    const p = pages([mail('a@x.test', 'delivered'), mail('b@x.test', 'delivered')], [mail('c@x.test', 'delivered'), mail('d@x.test', 'bounced', { created_at: '2026-12-31T23:00:00Z' })], [mail('e@x.test', 'bounced')])
    const rows = [row('d@x.test'), row('e@x.test')]; expect(await readReturns({ supabase: base(rows), list: p.list, since: new Date(S), pause: NOPAUSE })).toMatchObject({ read: 3, whole: true, off: { bounced: 0 } }); expect(p.asked).toEqual([{ limit: 100 }, { limit: 100, after: 'm-b@x.test-delivered' }]); expect(rows.every(r => r.status === 'subscribed')).toBe(true)
  })
  it('never more than its pages, and none after the moment it was given', async () => {
    const many = pages(...Array.from({ length: 20 }, (_, i) => [mail(`p${i}@x.test`, 'delivered')])); expect(await readReturns({ supabase: base([]), list: many.list, since: new Date(S), pause: NOPAUSE })).toMatchObject({ read: MOST_PAGES, whole: false }); expect(many.asked).toHaveLength(MOST_PAGES)
    const none = pages([mail('a@x.test', 'bounced')]); expect(await readReturns({ supabase: base([]), list: none.list, since: new Date(S), deadline: 0, pause: NOPAUSE })).toEqual({ kind: 'late' }); expect(none.asked).toHaveLength(0)
    // PV2: the writing looks at the clock too: what is left is found again by the next look.
    const rows = [row('a@x.test'), row('b@x.test')], clock = vi.spyOn(Date, 'now'); clock.mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(1_000 + WRITE_MS)
    expect(await readReturns({ supabase: base(rows), list: pages([mail('a@x.test', 'bounced'), mail('b@x.test', 'bounced')]).list, since: new Date(S), deadline: 1_000, pause: NOPAUSE })).toMatchObject({ whole: false, off: { bounced: 0 } }); clock.mockRestore(); expect(rows.map(r => r.status)).toEqual(['subscribed', 'subscribed'])
  })
  it('a key that may only send, a refusal, a broken line, a fault of the data: each its own answer, and nothing is changed', async () => {
    const rows = [row('gone@x.test')], no = (name: string): MailList => async () => ({ data: null, error: { name } }), since = new Date(S)
    expect(await readReturns({ supabase: base(rows), list: no('restricted_api_key'), since })).toEqual({ kind: 'key' }); expect(await readReturns({ supabase: base(rows), list: no('internal_server_error'), since })).toEqual({ kind: 'failed' }); expect(await readReturns({ supabase: base(rows), list: async () => { throw new Error('gone@x.test') }, since })).toEqual({ kind: 'failed' })
    for (const f of ['read', 'write'] as const) expect(await readReturns({ supabase: base(rows, f), list: pages([mail('gone@x.test', 'bounced')]).list, since })).toEqual({ kind: 'database' })
    expect(rows[0].status).toBe('subscribed'); expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('@')
  })
})
describe('what came of one issue', () => {
  it('counts its own e-mails alone: its site, its subject, since it began; not the test, not another e-mail', async () => {
    const issue = { platform: 'ab' as const, subject: 'Week one', started_at: '2027-01-01T09:00:00Z' }
    const r = await readReturns({ supabase: base([]), list: pages([mail('a@x.test', 'delivered'), mail('b@x.test', 'bounced'), mail('c@x.test', 'sent'), mail('d@x.test', 'delivered', { subject: '[TEST] Week one' }), mail('e@x.test', 'delivered', { from: 'EthioTax <noreply@accountingbody.com>' }), mail('f@x.test', 'delivered', { created_at: '2027-01-01T08:00:00Z' }), mail('g@x.test', 'delivered', { subject: 'Your message' })]).list, since: new Date(S), issue, pause: NOPAUSE })
    expect(r.kind === 'read' && r.came).toEqual({ delivered: 1, bounced: 1, complained: 0, waiting: 1, failed: 0 })
  })
  it('in words', () => {
    const none = { delivered: 0, bounced: 0, complained: 0, waiting: 0, failed: 0 }
    expect(cameWords({ came: { ...none, delivered: 1204, bounced: 1, complained: 2, waiting: 3 }, off: { bounced: 1, complained: 0 }, whole: false })).toBe('1,204 delivered · 1 could not be delivered · 2 marked it as spam · 3 still on the way. 1 address was taken off the list just now. Only the newest thousand e-mails were looked at.')
    expect(cameWords({ came: none, off: { bounced: 0, complained: 0 }, whole: true })).toContain('names no e-mail of this issue'); expect(cameWords({ came: { ...none, delivered: 2 }, off: { bounced: 2, complained: 1 }, whole: true })).toBe('2 delivered. 3 addresses were taken off the list just now.')
  })
  it('the timetable looks every day, the closed phone menu throws no shadow over the page', () => {
    expect(readFileSync(join(process.cwd(), 'app/api/cron/prune-pending-subscribers/route.ts'), 'utf8')).toMatch(/RETURNS_DAYS \* 24 \* 60 \* 60 \* 1000\), deadline: startedAt \+ 40_000/)
    expect(readFileSync(join(process.cwd(), 'components/layout/Navigation.tsx'), 'utf8')).toContain("${open ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}")
  })
  it('every table of the team\'s dark screens keeps its words readable under the mouse', () => {
    const team = readdirSync(join(process.cwd(), 'app')).find(d => { try { return statSync(join(process.cwd(), 'app', d, 'newsletter', 'page.tsx')).isFile() } catch { return false } })!
    const files = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [] })
    const tables = files(join(process.cwd(), 'app', team)).flatMap(f => readFileSync(f, 'utf8').match(/<table\b[^>]*>/g) ?? []); expect(tables.length).toBeGreaterThan(2); expect(tables.filter(t => !t.includes('table-dark'))).toEqual([])
    expect(readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8')).toMatch(/\.table-dark tr:hover td \{ background-color: rgba\(255, 255, 255, 0\.05\); \}/)
  })
})
