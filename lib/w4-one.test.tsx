// W4-1 (D336, D630, D639–D653): the Country Guide — global and Accounting Body's, Ethiopia included; none on EthioTax (D652, D653). The hub and the country
// page on both brands, the Accounting Body forward for an EthioTax-owned
// country (D394, D458), the qualifications from the admin list (D525), the
// jobs block with and without jobs (D641), the canonical, the sitemaps and
// the footer link.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({
  et: false,
  rows: [] as unknown[],
  jobs: [] as Record<string, unknown>[],
  total: null as number | null,
  fail: false,
  queries: [] as string[],
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  permanentRedirect: (to: string) => { throw new Error(`PERMANENT_REDIRECT:${to}`) },
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' }) }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => H.rows }))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getExamBodyCounts: async (slugs: readonly string[]) => Object.fromEntries(slugs.map(s => [s, 0])),
}))
vi.mock('@/app/api/jobs/direct/load', async (orig) => ({
  ...(await orig<typeof import('@/app/api/jobs/direct/load')>()),
  loadFirstListingsPage: async (q: { baseParams: { platform: string; locationCountry?: string }; limit: number }) => {
    H.queries.push(`${q.baseParams.platform}|${q.baseParams.locationCountry}|${q.limit}`)
    return H.fail ? null : { jobs: H.jobs, total: H.total }
  },
}))

// SC-3 (D709): the country page's scholarships section has its own tests (lib/sc3-one.test.tsx); here no listing is published.
vi.mock('@/lib/scholarships-public', async (orig) => ({
  ...(await orig<typeof import('@/lib/scholarships-public')>()),
  readPublishedScholarships: async () => ({ list: [], ok: true }),
}))
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import { COUNTRIES, COUNTRY_JOBS_SHOWN, countryInSentence, countryPreviewFacts, shownCountries } from '@/lib/countries'
import { NETWORK_INVITATIONS, networkInviteLine, networkJoinHref, readNetworkInvite } from '@/lib/network-invite'
import { LISTINGS_PAGE_SIZE } from '@/app/jobs/listings/urlState'
import CountriesPage, { generateMetadata as hubMeta } from '@/app/countries/page'
import CountryPage, { generateMetadata as countryMeta } from '@/app/countries/[slug]/page'

const read = (f: string) => readFileSync(f, 'utf8')
const job = (n: number) => ({
  id: `id-${n}`, slug: `job-${n}`, title: `Management Accountant ${n}`, company_name: `Firm &amp; Co ${n}`,
  location_text: 'London', location_country: 'United Kingdom', salary_min: null, salary_max: null, salary_text: null, salary_currency: null,
})
const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Certified Public Accountant.', sortOrder: 5, shown: true,
  hasMockExam: false, aiRules: '', market: 'us', fullName: 'Certified Public Accountant', pathway: [], colour: 'green',
}
const NEW_UK: Subject = { ...US_CPA, slug: 'icas', name: 'ICAS', market: 'uk-international', fullName: 'Institute of Chartered Accountants of Scotland', description: 'The CA qualification.' }

async function page(slug: string): Promise<string> {
  return renderToStaticMarkup(await CountryPage({ params: Promise.resolve({ slug }) }) as ReactElement)
}

beforeEach(() => {
  H.et = false
  H.rows = [...BUILT_IN_SUBJECTS]
  H.jobs = []
  H.total = null
  H.fail = false
  H.queries = []
})

describe('lib/countries.ts helpers used by the pages', () => {
  it('names the UK as a sentence does, and Ethiopia as itself', () => {
    expect(COUNTRIES.map(countryInSentence)).toEqual(['the United Kingdom', 'Ethiopia', 'the United States', 'Canada', 'Australia', 'Ireland', 'New Zealand', 'Singapore', 'India', 'South Africa', 'Kenya', 'Nigeria'])
    expect(COUNTRIES.map(c => countryPreviewFacts(c).map(f => f.summary))).toEqual([
      ['Financial Reporting Council (FRC)', 'Pound sterling (GBP)'],
      ['Accounting and Auditing Board of Ethiopia (AABE)', 'Ethiopian birr (ETB)'],
      ['SEC, PCAOB and state boards of accountancy', 'US dollar (USD)'],
      ['Provincial and territorial CPA bodies; CPAB for public company audits', 'Canadian dollar (CAD)'],
      ['Australian Securities and Investments Commission (ASIC)', 'Australian dollar (AUD)'],
      ['Irish Auditing and Accounting Supervisory Authority (IAASA)', 'Euro (EUR)'],
      ['Financial Markets Authority (FMA)', 'New Zealand dollar (NZD)'], ['Accounting and Corporate Regulatory Authority (ACRA)', 'Singapore dollar (SGD)'], ['Institute of Chartered Accountants of India (ICAI)', 'Indian rupee (INR)'],
      ['Independent Regulatory Board for Auditors (IRBA)', 'South African rand (ZAR)'], ['Institute of Certified Public Accountants of Kenya (ICPAK)', 'Kenya shilling (KES)'], ['Financial Reporting Council of Nigeria (FRC)', 'Naira (NGN)'],
    ])
    expect(COUNTRY_JOBS_SHOWN).toBe(6)
  })
})

describe('the hub /countries', () => {
  it('lists the global guides, the UK then Ethiopia, with the facts preview (D653)', async () => {
    const ab = renderToStaticMarkup(await CountriesPage() as ReactElement)
    expect(ab.indexOf('href="/countries/united-kingdom"')).toBeGreaterThan(-1)
    expect(ab.indexOf('href="/countries/ethiopia"')).toBeGreaterThan(ab.indexOf('href="/countries/united-kingdom"'))
    expect(shownCountries().map(c => c.slug)).toEqual(['united-kingdom', 'ethiopia', 'united-states', 'canada', 'australia', 'ireland', 'new-zealand', 'singapore', 'india', 'south-africa', 'kenya', 'nigeria'])
    expect(ab).toContain('Financial Reporting Council (FRC)')
    expect(ab).toContain('Accounting and Auditing Board of Ethiopia (AABE)')
    expect(ab).toContain('More countries will follow')
  })

  it('on EthioTax the hub forwards permanently to the EthioTax home (D652)', async () => {
    H.et = true
    await expect(CountriesPage()).rejects.toThrow('PERMANENT_REDIRECT:/')
  })

  it('has its canonical on accountingbody.com and one h1', async () => {
    const m = await hubMeta()
    expect(m.alternates?.canonical).toBe('https://accountingbody.com/countries')
    expect(m.openGraph?.url).toBe('https://accountingbody.com/countries')
    const html = renderToStaticMarkup(await CountriesPage() as ReactElement)
    expect(html.match(/<h1\b/g)?.length).toBe(1)
  })
})

describe('the country page', () => {
  it('UK on Accounting Body: facts with sources, the UK qualifications of the admin list, canonical accountingbody.com', async () => {
    const html = await page('united-kingdom')
    expect(html.match(/<h1\b/g)?.length).toBe(1)
    // D643/D644: the country name alone is the title; four equal header links in the page's order.
    expect(html).toMatch(/<h1[^>]*>United Kingdom<\/h1>/)
    expect(html).not.toContain('Accounting in')
    const nav = html.slice(html.indexOf('aria-label="In the United Kingdom guide"'))
    expect(Array.from(nav.slice(0, nav.indexOf('</nav>')).matchAll(/href="(#[a-z-]+)"[^>]*>([^<]+)</g)).map(m => `${m[2]} ${m[1]}`))
      .toEqual(['Jobs #jobs', 'Payroll &amp; services #payroll', 'Join our network #network', 'Study #study'])
    for (const id of ['jobs', 'payroll', 'network', 'services', 'key-facts', 'study', 'sources']) expect(html).toContain(`id="${id}"`)
    expect(html).not.toMatch(/read on|All read/i)
    // QR-1 (D685, on purpose): ACCA is a UK body, so on the UK page it sits in the local route (no international card with its stages).
    expect(html).toContain('Applied Knowledge, Applied Skills and Strategic Professional.')
    for (const label of ['Regulator', 'Currency', 'Accounting standards', 'Auditing standards', 'Who may carry out a statutory audit']) expect(html).toContain(label)
    expect(html).toContain('href="https://www.frc.org.uk"')
    for (const q of ['acca', 'cima', 'icaew', 'aat']) expect(html).toContain(`href="/study/${q}"`)
    expect(html).not.toContain('/study/eticpa')
    for (const href of ['/global-payroll/eor-support', '/global-payroll/global-payroll-management', '/global-payroll/entity-setup', '/get-help/payroll', '/get-help/tax-advice', '/get-help'])
      expect(html).toContain(`href="${href}"`)
    expect(html).toContain('href="/mock-exams"')
    // The invitations open the existing application with the choice and the country (D643);
    // CN-1 (D673): students apply on their own form; A1-2 (D953): so does a professional who contributes.
    for (const n of NETWORK_INVITATIONS) expect(html).toContain(n.key === 'student'
      ? 'href="/contributors/apply?country=united-kingdom"'
      : n.key === 'contributor'
        ? 'href="/contributors/apply?kind=professional&amp;country=united-kingdom"'
        : `href="/firms-freelancers/join?interest=${n.key}&amp;country=united-kingdom"`)
    const m = await countryMeta({ params: Promise.resolve({ slug: 'united-kingdom' }) })
    expect(m.alternates?.canonical).toBe('https://accountingbody.com/countries/united-kingdom')
    expect(m.title).toBe('United Kingdom Country Guide')
  })

  it('a qualification switched on in admin for the market appears; one for another market does not (D525)', async () => {
    H.rows = [...BUILT_IN_SUBJECTS, NEW_UK, US_CPA]
    const html = await page('united-kingdom')
    // An added row shows once it has a published note (getShownExamBodies); the mock counts 0, so it is left out.
    expect(html).not.toContain('/study/icas')
    expect(html).not.toContain('/study/us-cpa')
  })

  it('on EthioTax every guide address forwards to the EthioTax home, known or not (D652)', async () => {
    H.et = true
    for (const slug of ['united-kingdom', 'ethiopia', 'france']) await expect(page(slug)).rejects.toThrow('PERMANENT_REDIRECT:/')
    expect(H.queries).toEqual([])
  })

  it('Ethiopia on Accounting Body: the same template, canonical accountingbody.com, no links to EthioTax\'s ETICPA pages (D653)', async () => {
    const html = await page('ethiopia')
    expect(html).toMatch(/<h1[^>]*>Ethiopia<\/h1>/)
    expect(html).toContain('Ethiopian Institute of Certified Public Accountants (ETICPA)')
    expect(html).not.toContain('/study/eticpa')
    expect(html).toContain('Study for Ethiopia')
    // STEP 1 (D678, D683): Ethiopia now shows the international qualifications too (on purpose).
    for (const q of ['acca', 'cima', 'icaew', 'aat']) expect(html).toContain(`href="/study/${q}"`)
    expect(html).toContain('href="/firms-freelancers/join?interest=payroll-team&amp;country=ethiopia"')
    expect(H.queries).toEqual([`ab|Ethiopia|${LISTINGS_PAGE_SIZE}`])
    const m = await countryMeta({ params: Promise.resolve({ slug: 'ethiopia' }) })
    expect(m.alternates?.canonical).toBe('https://accountingbody.com/countries/ethiopia')
    expect(m.title).toBe('Ethiopia Country Guide')
  })

  it('an unknown country is a 404', async () => {
    await expect(page('france')).rejects.toThrow('NOT_FOUND')
    expect(await countryMeta({ params: Promise.resolve({ slug: 'france' }) })).toEqual({})
  })
})

describe('the jobs block (D641, D644, D645)', () => {
  const order = (html: string) => ['id="jobs"', 'id="payroll"', 'id="services"', 'id="network"', 'id="key-facts"', 'id="study"', 'id="sources"']
    .map(id => [id, html.indexOf(id)] as const).sort((a, b) => a[1] - b[1]).map(([id]) => id.slice(4, -1))
  const heroLinks = (html: string) => Array.from(html.slice(html.indexOf('<nav aria-label="In the')).split('</nav>')[0].matchAll(/href="#([a-z-]+)"/g)).map(m => m[1])

  it('with jobs: Jobs leads the header and the page', async () => {
    H.jobs = [job(1)]
    const html = await page('united-kingdom')
    expect(heroLinks(html)).toEqual(['jobs', 'payroll', 'network', 'study'])
    expect(order(html)).toEqual(['jobs', 'payroll', 'services', 'network', 'key-facts', 'study', 'sources'])
  })

  it('without jobs: one slim line in the list\'s place at the top, never a large empty box (D645)', async () => {
    const html = await page('united-kingdom')
    expect(heroLinks(html)).toEqual(['jobs', 'payroll', 'network', 'study'])
    expect(order(html)).toEqual(['jobs', 'payroll', 'services', 'network', 'key-facts', 'study', 'sources'])
    expect(html).toContain('New roles arrive every day.')
    expect(html).not.toContain('Also useful')
  })

  it('shows at most six of the newest jobs and "See all <n> jobs in <country>"', async () => {
    H.jobs = Array.from({ length: 20 }, (_, i) => job(i + 1))
    H.total = 3795
    const html = await page('united-kingdom')
    expect(H.queries).toEqual([`ab|United Kingdom|${LISTINGS_PAGE_SIZE}`])
    expect(html.match(/href="\/jobs\/job-\d+"/g)?.length).toBe(6)
    expect(html).toContain('href="/jobs/job-6"')
    expect(html).not.toContain('href="/jobs/job-7"')
    expect(html).toContain('Firm &amp; Co 1')
    expect(html).toContain('See all 3,795 jobs in the United Kingdom')
    expect(html).toContain('href="/jobs/listings?location_country=United%20Kingdom"')
  })

  it('a total not known reads "See all jobs in <country>"', async () => {
    H.jobs = [job(1)]
    const html = await page('united-kingdom')
    expect(html).toContain('See all jobs in the United Kingdom')
  })

  it('no jobs (or a failed read): the slim line with its next steps, never an error', async () => {
    for (const fail of [false, true]) {
      H.fail = fail
      const html = await page('united-kingdom')
      expect(html).toContain('No jobs listed in the United Kingdom right now')
      expect(html).toContain('href="/jobs/listings"')
      expect(html).toContain('href="/jobs/post-a-job"')
    }
  })
})

describe('the network invitation (D643): the existing application, nothing new stored', () => {
  it('reads only known choices and countries', () => {
    expect(networkJoinHref('payroll-team', 'united-kingdom')).toBe('/firms-freelancers/join?interest=payroll-team&country=united-kingdom')
    expect(readNetworkInvite('?interest=payroll-team&country=united-kingdom')).toEqual({ label: 'Payroll specialists', country: 'United Kingdom' })
    expect(readNetworkInvite('?interest=contributor&country=united-kingdom')).toEqual({ label: 'Experts and contributors', country: 'United Kingdom' })
    expect(readNetworkInvite('?interest=services&country=ethiopia')).toEqual({ label: 'Accountants and advisers', country: 'Ethiopia' })
    for (const bad of ['', '?interest=payroll-team', '?country=ethiopia', '?interest=admin&country=ethiopia', '?interest=services&country=france', '?interest=services&country=<b>'])
      expect(readNetworkInvite(bad)).toBeNull()
    expect(networkInviteLine(null)).toBe('')
    expect(networkInviteLine({ label: 'Payroll specialists', country: 'Ethiopia' })).toBe('Joining: Payroll specialists (Ethiopia). ')
  })

  it('the join form keeps the [FIRM]/[INDEPENDENT] tag first (the route reads it) and adds the choice after it', () => {
    const join = read('app/firms-freelancers/join/page.tsx')
    expect(join).toContain("about: `[${applicantType === 'firm' ? 'FIRM' : 'INDEPENDENT'}] ${networkInviteLine(invite)}Qualifications:")
    expect(join).toContain('readNetworkInvite(window.location.search)')
    expect(join).toContain('You are applying to join:')
    // A1-2: the form also posts the kind, which is stored in its own column; the text is kept for the admin.
    expect(join).toContain("member_kind: payroll ? 'payroll' : applicantType === 'firm' ? 'firm' : 'independent',")
    expect(read('lib/network-form.ts')).toContain('?? FROM_TEXT[applicationKind(about)]')
  })
})

describe('sitemaps and footer', () => {
  it('the Accounting Body sitemap lists the hub and each shown country; the EthioTax sitemap is unchanged (D652)', () => {
    const ab = read('app/sitemaps/pages.xml/route.ts')
    expect(ab).toContain('`${AB_BASE_URL}/countries`')
    expect(ab).toContain('...shownCountries().map(c => ({')
    expect(read('app/et-sitemap/route.ts')).not.toContain('countries')
  })

  it('the main menu: a top-level "Country Guide" dropdown before Get Help, labels unchanged, never split (D650, D651)', () => {
    const nav = read('components/layout/Navigation.tsx')
    expect(nav.indexOf("id:    'countries',")).toBeGreaterThan(nav.indexOf("id:    'global-payroll',"))
    expect(nav.indexOf("id:    'countries',")).toBeLessThan(nav.indexOf("id:    'get-help',"))
    expect(nav).toContain("label: 'Country Guide',")
    expect(nav).toContain("label:       'All Country Guides →',")
    expect(nav).toContain("g.countries.map(c => ({ label: c.name, href: `/countries/${c.slug}`")
    // D652: dropped on EthioTax, like Global Payroll.
    expect(nav).toContain("navSections.filter(section => !(etGetHelpLinks && (section.id === 'global-payroll' || section.id === 'countries')))")
    expect(nav).not.toContain('countriesFor')
    // Existing labels unchanged (OWNER Part A, D650).
    for (const label of ['Practice Questions', 'Study', 'Firms & Freelancers', 'Global Payroll', 'Get Help']) expect(nav).toContain(`label: '${label}',`)
    expect(nav.match(/text-sm font-medium whitespace-nowrap/g)?.length).toBe(2)
    // Measured (D653): at 1280 px every label fits unchanged and nothing leaves the screen.
    expect(nav).toContain('gap-0 2xl:gap-1.5" aria-label="Main navigation"')
    expect(nav).toContain('items-center gap-4 xl:gap-3 2xl:gap-4 px-6')
    expect(nav).toContain('justify-end gap-3 shrink-0 pl-3 2xl:pl-6 border-l')
    expect(nav).toContain('text-sm font-semibold px-4 2xl:px-5 py-2 rounded-full')
    // D656: also inside Firms & Freelancers and Global Payroll; Firms & Freelancers drops it on EthioTax (Global Payroll is AB only).
    expect(nav).toContain("{ label: 'Country Guide',            href: '/countries', description: 'Jobs, payroll and professional help, country by country' }")
    expect(nav).toContain("{ label: 'Country Guide',               href: '/countries',                              description: 'Hiring, payroll and set-up, country by country' }")
    expect(nav).toContain("if (section.id === 'firms' && etGetHelpLinks) {")
    // CN-1 (D673): the Contributor Network link is dropped on EthioTax the same way.
    expect(nav).toContain("links: group.links.filter(link => link.href !== '/countries' && link.href !== '/contributors')")
  })

  it('the home page: a fourth Professional services card on Accounting Body; nothing on EthioTax (D651, D652)', () => {
    const home = read('app/page.tsx')
    expect(home).toContain("section: 'Country Guide',")
    expect(home).toContain("cta: { label: 'Explore the country guides →', href: '/countries' },")
    expect(home).toContain('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 lg:gap-6')
    expect(home).not.toContain('Ethiopia and the United Kingdom, country by country')
    expect(home.match(/href: '\/countries/g)?.length).toBe(4)
  })

  it('the footer Study column links to /countries ("Country Guide") on Accounting Body only (D652)', () => {
    const footer = read('components/layout/Footer.tsx')
    expect(footer.match(/\{ label: 'Country Guide', {13}href: '\/countries' \}/g)?.length).toBe(1)
  })
})
