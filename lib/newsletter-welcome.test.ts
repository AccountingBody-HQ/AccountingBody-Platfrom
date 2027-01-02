// WL1: the letter of welcome: to the one who confirmed, once, with his own links, on his own site; its failure never undoes the press.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { U, mailer } from './newsletter-testkit'
import { verifyChoicesToken, verifyUnsubscribeToken } from './newsletter-tokens'
import { WELCOME_PLACES, WELCOME_WORDS, sendWelcome, welcomeLetter } from './newsletter-welcome'

const told = vi.hoisted(() => [] as string[])
vi.mock('./report-error', () => ({ reportServerError: (label: string) => { told.push(label) } }))
beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })
beforeEach(() => { told.length = 0; vi.spyOn(console, 'error').mockImplementation(() => {}) })
const reader = (platform: 'ab' | 'et') => ({ id: U + '0001', email: 'ada@example.org', platform })

describe('the letter of welcome', () => {
  it('goes to the reader with links of her own: to choose, and to leave in one press; each site speaks for itself', async () => {
    for (const [platform, domain, other] of [['ab', 'accountingbody.com', 'ethiotax'], ['et', 'ethiotax.com', 'accountingbody.com/']] as const) {
      const sent: Record<string, unknown>[] = [], keys: unknown[] = []
      expect(await sendWelcome({ emails: { send: async (mail, options) => { sent.push(mail); keys.push(options); return { data: { id: 'x' }, error: null } } } }, reader(platform))).toBe(true)
      const mail = sent[0] as { to: string; html: string; text: string; headers: Record<string, string> }
      expect([sent.length, mail.to, keys[0]]).toEqual([1, 'ada@example.org', { idempotencyKey: `welcome/${U}0001` }])
      const choices = /newsletter\/choices\?token=([^\s"&]+)/.exec(mail.text)?.[1] ?? '', leave = /\/unsubscribe\?token=([^\s"&]+)/.exec(mail.text)?.[1] ?? ''
      expect([await verifyChoicesToken(decodeURIComponent(choices)), await verifyUnsubscribeToken(decodeURIComponent(leave))]).toEqual([{ id: U + '0001', platform }, { id: U + '0001', platform }])
      for (const form of [mail.html, mail.text]) { expect(form).toContain(choices); expect(form).toContain(leave); expect(form).toContain('about once a week'); expect(form.toLowerCase()).not.toContain(other) }
      expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click'); expect(mail.headers['List-Unsubscribe']).toContain(`https://${domain}/api/unsubscribe?token=`)
    }
  })
  it('names three places that stand, on the site it speaks for', () => {
    for (const platform of ['ab', 'et'] as const) for (const place of WELCOME_PLACES[platform]) {
      expect([place.path, existsSync(`app${place.path}/page.tsx`)]).toEqual([place.path, true])
      const letter = welcomeLetter(platform, { choices: 'https://c.test/?a=1&b=2', unsubscribe: 'https://u.test' })
      expect(letter.text).toContain(`- ${place.name}: ${place.more}. https://`); expect(letter.html).toContain(`>${place.name}</a>`); expect(letter.html).toContain('a=1&amp;b=2')
    }
    expect(JSON.stringify(WELCOME_WORDS) + JSON.stringify(WELCOME_PLACES)).not.toMatch(/\bAI\b|guarantee|thousands|best/i)
  })
  it('a service that says no, or does not answer, is reported and undoes nothing; a letter taken before counts as gone', async () => {
    expect(await sendWelcome(mailer(() => true).resend, reader('ab'))).toBe(false); expect(told).toEqual(['email: newsletter welcome'])
    told.length = 0; expect(await sendWelcome({ emails: { send: async () => { throw new Error('the line broke') } } }, reader('ab'))).toBe(false); expect(told).toEqual(['newsletter welcome not sent'])
    expect(await sendWelcome({ emails: { send: async () => ({ data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }) } }, reader('ab'))).toBe(true)
  })
  it('the press sends it only when the subscription stands, never to one who is on the list already, and the reader does not wait for it', () => {
    const route = readFileSync('app/api/confirm-subscription/route.ts', 'utf8'), at = route.indexOf('afterAnswer("welcome-letter", () => sendWelcome(')
    expect(route.split('sendWelcome(').length - 1).toBe(1); expect(at).toBeGreaterThan(route.indexOf('if (again) return')); expect(at).toBeGreaterThan(route.indexOf('if (updateError'))
    expect(route.indexOf('resend.emails.send(')).toBeGreaterThan(route.indexOf('afterAnswer("team-notice"'))
  })
})
