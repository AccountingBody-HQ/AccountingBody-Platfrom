// WB-3 (owner rules D804, D818, D825, D881, D882, D884; batch 3 of the wording release, four approved rounds): the
// members' pages say that we introduce and that members are independent; nothing promises work or income; the country
// pages do not say the company has people in the named country; own services are marked by a flag, not by a title.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isOwnService } from '@/lib/network-match'
import { services } from '@/app/get-help/_services-data'
import { NETWORK_INVITATIONS } from '@/lib/network-invite'

const read = (f: string) => readFileSync(f, 'utf8')
const MEMBER_PAGES = ['app/firms-freelancers/page.tsx', 'app/firms-freelancers/join/page.tsx', 'app/freelancing-pathways/FreelancingPathwaysClient.tsx', 'app/freelancing-pathways/page.tsx', 'lib/network-invite.ts']
// The Operating rules' expressions (never said of professional work) and this batch's own old words.
const BANNED = /we manage|manages\b|managed\b|oversee|we handle|handles\b|\bour clients|on your behalf|end[- ]to[- ]end|guaranteed standard|quality[- ]check|quality assurance|quality oversight|vetting|verified|credentialled|premium|we match|match you\b|matched\b|pipeline|win clients|refer clients|trusted network|principal point of contact/i

describe('WB-3 the members\' pages follow the introduction model', () => {
  it.each(MEMBER_PAGES)('%s holds none of the old-model expressions', (f) => {
    const hit = read(f).split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => BANNED.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l))
    expect(hit.map(([n, l]) => `${n}: ${l.trim().slice(0, 90)}`)).toEqual([])
  })
  it('the Firms & Freelancers page states the model', () => {
    const ff = read('app/firms-freelancers/page.tsx')
    for (const t of ['The {platformName} Network</span>', 'Members are independent. Your work, your advice and your customers are your own: we do not supervise, check or approve them.', 'How the network works</h2>', "title: 'What You Confirm',", "title: 'We Introduce',", "title: 'Any Country',", "title: 'Your Work Is Your Own',",
      'we do not promise any introduction, work or income.', 'you pay us the commission stated in the introduction offer you accepted', 'I Need a Professional', "'Free to join: no joining fee and no subscription',"]) expect(ff, t).toContain(t)
    expect(ff.split("'Free to join: no joining fee and no subscription',")).toHaveLength(3)
    expect(ff).not.toMatch(/\d+ ?% of|per ?cent/i) // no commission figure on the public page (it is stated in each offer)
    expect(ff).not.toContain('jurisdiction')
  })
  it('Freelancing Pathways promises no work', () => {
    const fp = read('app/freelancing-pathways/FreelancingPathwaysClient.tsx')
    for (const old of ['opportunity waiting for you', 'will help you find it', 'find your first clients', 'Register as Freelancer', 'Hire a Freelancer', 'does not guarantee placement', 'suitable freelancing opportunity', 'a managed pathway']) expect(fp, old).not.toContain(old)
    expect(fp.split('Register Your Interest\n')).toHaveLength(3)
    for (const t of ['Looking to Hire?', 'Registering your interest does not guarantee work or income. We read every registration and may contact you.', 'We read every registration. We do not promise work or income.', "'Join our network when you are ready for customers',", "'Introductions through our network, if you join',"]) expect(fp, t).toContain(t)
  })
  it('the join form says what our checks are, and promises nothing', () => {
    const jf = read('app/firms-freelancers/join/page.tsx')
    for (const t of ['{`The ${platformName} Network`}', 'Joining the ${platformName} network is free, and acceptance is not guaranteed.`}', 'our checks are for our own purposes and are not a guarantee to anyone.', 'membership brings no promise of introductions, work or income.', 'These questions are for our recruitment service']) expect(jf, t).toContain(t)
    // A1-2: the message after the e-mail link is clicked holds the review time (lib/network-confirm.ts).
    expect(read('lib/network-confirm.ts')).toContain('We aim to review all applications within 5 working days, and you will hear from us once yours has been reviewed.')
    expect(jf).toContain('CONFIRM_WORDS.confirmed.member')
    expect(jf).not.toContain('reserves the right to verify')
  })
  it('the country invitations do not promise work or a local team', () => {
    expect(NETWORK_INVITATIONS.map((i) => [i.key, i.label, i.action])).toEqual([
      ['services', 'Accountants and advisers', 'Apply to join the network'], ['payroll-team', 'Payroll specialists', 'Register your interest'],
      ['contributor', 'Experts and contributors', 'Become a contributor'], ['student', 'Student contributors', 'Apply as a student']])
    for (const i of NETWORK_INVITATIONS) expect(i.text, i.key).not.toMatch(/local payroll team|visibility with clients|new engagements/i)
  })
})

describe('WB-3 the country pages (owner: option B, D908)', () => {
  const cp = read('app/countries/[slug]/page.tsx')
  it('the payroll part is headed as our own services and names no country', () => {
    expect(cp).toContain('eyebrow="Our own services" title="Payroll, Employer of Record and company set-up" intro="Employ staff, run payroll or set up your own company. We deliver these services ourselves, in-country, through our own entity."')
    for (const old of ['Local payroll', 'Hiring and paying people', 'local payroll team', 'trusted network', 'win clients']) expect(cp, old).not.toContain(old)
  })
  it('the customer cards and the network part say introduce, and promise nothing', () => {
    expect(cp).toContain('intro={`Need an accountant, tax adviser or business adviser in ${where}? Ask us for a free introduction to an independent professional.`}')
    expect(cp).toContain("{ title: 'Find an accountant', text: 'An introduction to an independent accountant.', href: '/get-help' },")
    expect(cp).toContain('Joining is free. We do not promise work or income.</p>')
    expect(cp).not.toContain("href: '/firms-freelancers' }")
  })
  it('no country intro says local professional help; the Global Payroll band does not say we offer local help', () => {
    const lc = read('lib/countries.ts')
    expect(lc).not.toContain('local professional help')
    expect(lc.split(': professional help, the key facts and free study, in one place.')).toHaveLength(13)
    expect(read('app/global-payroll/page.tsx')).not.toContain('the local help we offer there')
  })
})

describe('WB-3 the Contact page', () => {
  const page = read('app/contact/page.tsx'); const form = read('app/contact/ContactForm.tsx')
  it('every reply line is an aim', () => {
    expect((page + form).split('aim to reply within 2 business days')).toHaveLength(5) // the description, the top sentence, the two form lines
    expect(page).toContain('We aim to reply to all messages within 2 business days.')
    for (const old of ['and reply within 2 business days', 'We will reply within', "label: 'Response time'"]) expect(page + form, old).not.toContain(old)
    expect(page).toContain("{ label: 'Our aim to reply', value: 'Within 2 business days' }")
  })
  it('no answer speaks of paid study (D347)', () => {
    for (const old of ['free to start', 'subscription fee', 'discounted group access']) expect(page, old).not.toContain(old)
    expect(page).toContain('Study is free, with no sign-up: study notes, the dictionary, practice questions and mock exams.')
    expect(page).toContain('Study on the site is free for everyone, so no licence is needed.')
  })
})

describe('WB-3 menus, footer and home pages', () => {
  it('the EthioTax Get Help menu keeps introductions and own services apart', () => {
    const et = read('components/layout/nav-data.ts')
    const a = et.indexOf("title: 'Find a Professional',"); const b = et.indexOf("title: 'Our Own Services',"); const c = et.indexOf('cta: {', b)
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b)
    expect(Array.from(et.slice(a, b).matchAll(/href: '([^']+)'/g)).map((m) => m[1])).toEqual(['/get-help/tax-filing-compliance', '/get-help/accounting-bookkeeping', '/get-help/business-consulting', '/get-help/audit-assurance', '/get-help/financial-planning-advisory'])
    expect(Array.from(et.slice(b, c).matchAll(/href: '([^']+)'/g)).map((m) => m[1])).toEqual(['/get-help/payroll-services', '/get-help/company-formation'])
    expect(et).not.toContain("title: 'More Services',")
    expect(et).not.toContain('specialist network')
  })
  it('every Accounting Body introduction line in the Get Help menu says so', () => {
    const nav = read('components/layout/Navigation.tsx')
    const a = nav.indexOf("title: 'Find a Professional',"); const b = nav.indexOf("title: 'Our Own Services',")
    const lines = Array.from(nav.slice(a, b).matchAll(/description: '([^']+)'/g)).map((m) => m[1])
    expect(lines).toHaveLength(7)
    for (const l of lines) expect(l).toMatch(/^An introduction to /)
    for (const old of ['Verified professionals only', 'verified professional network', 'How we match professionals']) expect(nav, old).not.toContain(old)
  })
  it('a customer link never opens the members\' page', () => {
    const ft = read('components/layout/Footer.tsx')
    // WB-3b: the unused Accounting Body half of this column (shown on neither brand) is removed.
    for (const gone of ['Find an Accountant', 'Join Our Network', 'List Your Firm']) expect(ft, gone).not.toContain(gone)
    expect(ft).toContain("{ label: 'Get Help',                  href: '/get-help' },")
  })
  it('the home pages: the own-service card is marked by a flag, and the member card promises nothing', () => {
    const home = read('app/page.tsx')
    expect(home).toContain("          title: 'Payroll & Company Formation',\n          own: true,\n")
    expect(home).toContain("{'own' in service && service.own ? 'Ask about this service →' : 'Ask for an introduction →'}")
    expect(home).not.toContain("service.title === 'Payroll & Company Formation'")
    expect(home).toContain('leading-snug">Free introductions, and our own services in Ethiopia</h2>')
    expect(home).toContain("title: 'Join our professional network',")
    expect(home).not.toContain('verified')
  })
})

describe('WB-3 own services on the Get Help forms (the report\'s point 7)', () => {
  it('a Get Help service is delivered by us exactly when the admin side treats its name as an own service', () => {
    const rows = Object.values(services).map((s) => [s.name, s.model === 'deliver', isOwnService(s.name)] as const)
    expect(rows.length).toBeGreaterThanOrEqual(9)
    for (const [name, delivered, own] of rows) expect(own, name).toBe(delivered)
    expect(rows.filter(([, d]) => d).map(([n]) => n).sort()).toEqual(['Company Formation', 'Payroll'])
  })
})
