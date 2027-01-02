// MA1: one door for every e-mail: no other file reaches the mail service, each place says its kind, and without a setting nothing that is sent changes.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const S = vi.hoisted(() => ({ sent: [] as unknown[][], keys: [] as unknown[], reports: [] as unknown[][] }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (...a: unknown[]) => { S.sent.push(a); return { data: { id: 'm' }, error: null } } }; constructor(key: unknown) { S.keys.push(key) } } }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { S.reports.push(a) } }))
import { SENDER_SETTING, mailDoor, ownSender, withSender, type MailKind } from './mail-door'
import { getAdminPath } from './middleware-logic'

const MAIL = { from: 'EthioTax <noreply@accountingbody.com>', to: 'a@b.test', subject: 'S', html: '<p>H</p>', replyTo: 'r@b.test', headers: { 'List-Unsubscribe': '<u>' } }
beforeEach(() => { S.sent = []; S.keys = []; S.reports = []; vi.stubEnv('RESEND_API_KEY', 'k'); vi.stubEnv('MAIL_FROM_NEWSLETTER', ''); vi.stubEnv('MAIL_FROM_MARKETING', '') })
afterEach(() => { vi.unstubAllEnvs() })

describe('the door', () => {
  it('without a setting every kind sends exactly what it was given, with its options', async () => {
    for (const kind of ['waited', 'team', 'newsletter', 'marketing'] as MailKind[]) { await mailDoor(kind).emails.send(MAIL, { idempotencyKey: 'i' }); expect(S.sent.pop()).toEqual([MAIL, { idempotencyKey: 'i' }]) }
    expect(S.keys).toEqual(['k', 'k', 'k', 'k']); expect(S.reports).toEqual([])
  })
  it('with its own sender, a newsletter changes its address and nothing else; what somebody waits for never does', async () => {
    vi.stubEnv('MAIL_FROM_NEWSLETTER', ' News@news.accountingbody.com ')
    const given = { ...MAIL }; await mailDoor('newsletter').emails.send(given, { idempotencyKey: 'i' }); expect(S.sent.pop()).toEqual([{ ...MAIL, from: 'EthioTax <news@news.accountingbody.com>' }, { idempotencyKey: 'i' }]); expect(given).toEqual(MAIL)
    for (const kind of ['waited', 'team', 'marketing'] as MailKind[]) { await mailDoor(kind).emails.send(MAIL); expect(S.sent.pop()?.[0]).toEqual(MAIL) }
    expect(Object.keys(SENDER_SETTING)).toEqual(['newsletter', 'marketing'])
  })
  it('only an address of our own is taken: anything else is reported and the usual sender stays', async () => {
    for (const bad of ['news@other.com', 'news@accountingbody.com.evil.test', 'x', 'a@b@accountingbody.com', 'N <n@accountingbody.com>', 'n@accountingbody.com\nBcc: x']) { vi.stubEnv('MAIL_FROM_NEWSLETTER', bad); expect([bad, ownSender('newsletter')]).toEqual([bad, null]); await mailDoor('newsletter').emails.send(MAIL); expect(S.sent.pop()?.[0]).toEqual(MAIL) }
    expect(S.reports[0]).toEqual(['mail door sender refused', expect.any(Error), { area: 'public', code: 'newsletter' }]); expect(JSON.stringify(S.reports)).not.toContain('evil')
    expect([withSender('A <b@c.test>', 'n@x.test'), withSender('b@c.test', 'n@x.test')]).toEqual(['A <n@x.test>', 'n@x.test'])
  })
})

describe('held to the code', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  function files(dir: string): string[] { return readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return n === 'node_modules' || n.startsWith('.') ? [] : statSync(join(process.cwd(), p)).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [] }) }
  const all = [...files('app'), ...files('lib'), ...files('components')]
  it('no other file makes a client of the mail service or asks its address', () => {
    expect(all.filter(f => /new Resend\b|api\.resend\.com/.test(read(f)))).toEqual(all.filter(f => ['lib/mail-door.ts', 'lib/service-check.ts'].includes(f) && /new Resend\b|api\.resend\.com/.test(read(f))))
    for (const f of all.filter(x => x !== 'lib/mail-door.ts')) expect([f, /import\s+(?!type)[^\n]*from\s+['"]resend['"]/.test(read(f))]).toEqual([f, false])
  })
  it('the kinds: an issue of the newsletter is the one newsletter; the notices to ourselves are "team"; the rest is waited for', () => {
    const kinds = all.flatMap(f => [...read(f).matchAll(/\bmailDoor\((['"])([a-z]+)\1\)/g)].map(m => [f.replace(getAdminPath(), '[team]'), m[2]]))
    expect([...new Set(kinds.filter(([, k]) => k !== 'waited').map(x => x.join(' ')))].sort().map(x => x.split(' '))).toEqual([['app/api/[team]/newsletter/route.ts', 'newsletter'], ['app/api/confirm-subscription/route.ts', 'newsletter'], ['app/api/confirm-subscription/route.ts', 'team'], ['app/api/cron/newsletter/route.ts', 'newsletter'], ['app/api/cron/prune-pending-subscribers/route.ts', 'newsletter'], ['app/api/recruitment/update-candidate/route.ts', 'team'], ['app/api/recruitment/update-employer/route.ts', 'team'], ['lib/provider-alerts.ts', 'team'], ['lib/scholarships-reminder.ts', 'team'], ['lib/waiting-reminder.ts', 'team']]); expect(new Set(kinds.map(k => k[0])).size).toBe(25)
  })
})
