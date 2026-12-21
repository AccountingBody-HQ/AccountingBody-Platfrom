import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MATCH_LIMIT, MATCH_WORDS, REQUEST_LANGUAGES, SERVICE_SPECIALISMS, cleanCountry, cleanLanguage, matchMembers, memberFacts,
  requestFacts, requestText, specialismsFor,
} from './network-match'

// VP-2 (D761, D770): which network members offer the service a client asked
// for, and the country and language an EthioTax request carries. Pure rules.

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const TODAY = '2026-12-21'
// The text the join route really writes for an application.
const application = (location: string, specialisms: string, kind = 'FIRM') =>
  `Location: ${location}\nSpecialisms: ${specialisms}\n[${kind}] Qualifications: ACCA, ICAEW / ACA. We are a small practice.`
const member = (id: string, name: string, specialisms: string, extra: Record<string, unknown> = {}) =>
  ({ id, firm_name: name, contact_name: 'Someone', firm_type: 'Accounting Firm', status: 'approved', verified_on: null, message: application('London, United Kingdom', specialisms), ...extra })

describe('VP-2: the service table', () => {
  it('knows every service name the two request forms send, and only tick-list specialisms', () => {
    const tickList = read('app/firms-freelancers/join/page.tsx').match(/const specialismOptions = \[([^\]]+)\]/)?.[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')) ?? []
    expect(tickList).toHaveLength(12)
    for (const list of Object.values(SERVICE_SPECIALISMS)) for (const s of list) expect(tickList).toContain(s)
    const abNames = Array.from(read('app/get-help/_services-data.ts').matchAll(/^    name: '([^']+)',$/gm)).map(m => m[1])
    expect(abNames).toHaveLength(9)
    const etNames = ['accounting-bookkeeping/page.tsx', 'audit-assurance/page.tsx', 'business-consulting/page.tsx', 'company-formation/_client.tsx',
      'financial-planning-advisory/page.tsx', 'payroll-services/page.tsx', 'tax-filing-compliance/page.tsx']
      .map(f => read('app/get-help/' + f).match(/service_type: '([^']+)'/)?.[1])
    expect(etNames.every(Boolean)).toBe(true)
    // "Company Formation" is the one name both brands use.
    expect(Object.keys(SERVICE_SPECIALISMS).sort()).toEqual(Array.from(new Set([...abNames, ...etNames])).sort())
  })

  it('answers null for a name it does not know, and never reads an inherited key', () => {
    for (const name of ['', 'Gardening', 'constructor', '__proto__', 'toString', 'hasOwnProperty', null, undefined, 7, {}]) expect(specialismsFor(name)).toBeNull()
    expect(specialismsFor('  Payroll  ')).toEqual(['Payroll'])
    expect(specialismsFor('Audit')).toEqual(['Audit & Assurance'])
  })
})

describe('VP-2: reading a member', () => {
  it('reads the location and the specialisms from the application text', () => {
    expect(memberFacts(application('Addis Ababa, Ethiopia', 'Tax Advice, Payroll, VAT & Sales Tax'))).toEqual({ location: 'Addis Ababa, Ethiopia', specialisms: ['Tax Advice', 'Payroll', 'VAT & Sales Tax'] })
    expect(memberFacts('[INDEPENDENT] Qualifications: AAT. No lines at all.')).toEqual({ location: '', specialisms: [] })
    for (const odd of [null, undefined, 5, {}, '']) expect(memberFacts(odd)).toEqual({ location: '', specialisms: [] })
  })
})

describe('VP-2: matching', () => {
  const members = [
    member('m1', 'Zed Practice', 'Payroll, Bookkeeping'),
    member('m2', 'Alpha Payroll', 'Payroll', { verified_on: '2026-06-01' }),
    member('m3', 'Old Check Ltd', 'Payroll', { verified_on: '2025-01-10' }),
    member('m4', 'Tax Only', 'Tax Advice'),
    member('m5', 'Pending Payroll', 'Payroll', { status: 'pending' }),
    member('m6', 'Rejected Payroll', 'Payroll', { status: 'rejected', verified_on: '2026-06-01' }),
    member('m7', 'Beta Books', 'Bookkeeping'),
  ]

  it('lists only approved members who offer the service: verified, then re-check due, then the rest', () => {
    expect(matchMembers('Payroll', members, TODAY)?.map(m => [m.name, m.state])).toEqual([['Alpha Payroll', 'verified'], ['Old Check Ltd', 'due'], ['Zed Practice', 'none']])
    expect(matchMembers('Payroll Services', members, TODAY)?.map(m => m.id)).toEqual(['m2', 'm3', 'm1'])
    expect(matchMembers('Tax Filing & Compliance', members, TODAY)?.map(m => m.id)).toEqual(['m4'])
    expect(matchMembers('Accounting & Bookkeeping', members, TODAY)?.map(m => m.name)).toEqual(['Beta Books', 'Zed Practice'])
  })

  it('gives an empty list when no one offers it, and null for an unknown service', () => {
    expect(matchMembers('Company Formation', members, TODAY)).toEqual([])
    expect(matchMembers('Gardening', members, TODAY)).toBeNull()
    expect(matchMembers('Payroll', [], TODAY)).toEqual([])
  })

  it('carries the name, type and location, and nothing else of the application', () => {
    const row: Record<string, unknown> = { ...member('m9', '', 'Tax Advice'), contact_name: 'Sole Trader', contact_email: 'private@example.invalid', contact_phone: '0123' }
    const [m] = matchMembers('Tax Advice', [row], TODAY) ?? []
    expect(m).toEqual({ id: 'm9', name: 'Sole Trader', type: 'Accounting Firm', location: 'London, United Kingdom', state: 'none' })
    expect(JSON.stringify(m)).not.toContain('private@example.invalid')
  })

  it('skips rows without an id and survives odd values', () => {
    expect(matchMembers('Payroll', [{ status: 'approved', message: application('X', 'Payroll') }, { id: 7, status: 'approved', message: application('X', 'Payroll') }, { id: 'ok', status: 'approved', message: 12 }], TODAY)).toEqual([])
  })

  it('a specialism must match whole: "Audit" does not match a member who ticked nothing like it', () => {
    expect(matchMembers('Audit', [member('a', 'Aud', 'Audit & Assurance'), member('b', 'Not', 'Auditing Extra')], TODAY)?.map(m => m.id)).toEqual(['a'])
  })

  it('has a limit and words for the rest', () => {
    expect(MATCH_LIMIT).toBe(8)
    expect(MATCH_WORDS.more(3)).toBe('and 3 more in Jobs & Firms')
  })
})

describe('VP-2: the country and language of a request', () => {
  it('keeps a plain country name and one of the form\'s own languages', () => {
    for (const ok of ['Ethiopia', 'United Kingdom', "Cote d'Ivoire", 'Guinea-Bissau', 'Saint Kitts and Nevis', 'Congo (Brazzaville)', 'São Tomé and Príncipe']) expect(cleanCountry(ok)).toBe(ok)
    expect(cleanCountry('  Kenya ')).toBe('Kenya')
    for (const bad of ['', 'X', 'a'.repeat(61), 'Kenya\nSpecialisms: Payroll', 'Kenya: yes', '<b>Kenya</b>', 'Kenya; DROP', '12345', ' ', null, undefined, 4, ['Kenya']]) expect(cleanCountry(bad)).toBe('')
    for (const l of REQUEST_LANGUAGES) expect(cleanLanguage(l)).toBe(l)
    for (const bad of ['', 'english', 'French', 'Amharic\nx', null, 3]) expect(cleanLanguage(bad)).toBe('')
  })

  it('the form offers exactly those languages', () => {
    const page = read('app/get-help/payroll-services/page.tsx')
    const select = page.slice(page.indexOf('<option value="">No preference</option>'), page.indexOf('</select>', page.indexOf('<option value="">No preference</option>')))
    expect(Array.from(select.matchAll(/<option value="([^"]+)">/g)).map(m => m[1])).toEqual([...REQUEST_LANGUAGES])
  })

  it('writes them as the first lines and reads them back; the message itself is untouched', () => {
    const message = 'I need payroll for six staff.\nCountry: this line is the client\'s own.'
    const saved = requestText(message, 'Ethiopia', 'Amharic')
    expect(saved).toBe('Country: Ethiopia\nPreferred language: Amharic\n' + message)
    expect(requestFacts(saved)).toEqual({ country: 'Ethiopia', language: 'Amharic', text: message })
    expect(requestText(message, '', '')).toBe(message)
    expect(requestText(message, 'Kenya', 'Klingon')).toBe('Country: Kenya\n' + message)
    expect(requestFacts('Preferred language: English\nHello there.')).toEqual({ country: '', language: 'English', text: 'Hello there.' })
    expect(requestFacts('Hello there.')).toEqual({ country: '', language: '', text: 'Hello there.' })
    expect(requestFacts('Country: <script>\nHello')).toEqual({ country: '', language: '', text: 'Country: <script>\nHello' })
    for (const odd of [null, undefined, 9]) expect(requestFacts(odd)).toEqual({ country: '', language: '', text: '' })
  })
})

describe('VP-2: nothing reaches a public page', () => {
  it('the matcher is used by the admin requests screen and the request route only, and stores nothing', () => {
    const lib = read('lib/network-match.ts')
    expect(lib).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(|process\.env/)
    for (const path of ['app/firms-freelancers/page.tsx', 'app/firms-freelancers/join/page.tsx', 'app/get-help/page.tsx', 'app/get-help/_service-page-client.tsx', 'app/get-help/payroll-services/page.tsx']) {
      expect(read(path)).not.toMatch(/network-match|matchMembers/)
    }
    const route = read('app/api/help-request/route.ts')
    expect(route).not.toMatch(/matchMembers|firms_applications/)
  })
})
