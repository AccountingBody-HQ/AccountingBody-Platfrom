// QR-1 (STEP 1 of D678; D683): every country page has a Local qualification
// route (official sources only), the International qualifications (every
// shown qualification of the admin list, any market) and Study resources; the
// Study menu gains the standard footer line, with no address or label changed.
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
  counted: [] as string[],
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
  getExamBodyCounts: async (slugs: readonly string[]) => Object.fromEntries(slugs.map(s => [s, H.counted.includes(s) ? 3 : 0])),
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
import { COUNTRIES, countrySources, findCountry } from '@/lib/countries'
import CountryPage from '@/app/countries/[slug]/page'

const read = (f: string) => readFileSync(f, 'utf8')
const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'US Certified Public Accountant — three Core sections and one Discipline section.', sortOrder: 5, shown: true,
  hasMockExam: false, aiRules: '', market: 'us', fullName: 'Certified Public Accountant', pathway: ['Core: AUD, FAR and REG', 'Discipline: BAR, ISC or TCP'], colour: 'green',
}
async function page(slug: string): Promise<string> {
  return renderToStaticMarkup(await CountryPage({ params: Promise.resolve({ slug }) }) as ReactElement)
}
const ids = (html: string) => Array.from(html.matchAll(/<h2 id="([a-z-]+)"/g)).map(m => m[1])
const section = (html: string, id: string) => { const i = html.indexOf(`id="${id}"`); const j = html.indexOf('<section', i); return html.slice(i, j < 0 ? undefined : j) }
const OFFICIAL: Record<string, string[]> = {
  'united-kingdom': ['www.icaew.com', 'careers.icaew.com', 'www.accaglobal.com', 'www.aicpa-cima.com', 'www.aat.org.uk', 'www.icas.com', 'www.cipfa.org'],
  ethiopia: ['www.eticpa.et', 'aabe.gov.et'],
  'united-states': ['nasba.org', 'www.aicpa-cima.com', 'www.imaglobal.org', 'www.irs.gov'],
  canada: ['www.cpacanada.ca', 'www.ifac.org'],
  australia: ['www.charteredaccountantsanz.com', 'www.cpaaustralia.com.au', 'www.publicaccountants.org.au'],
  ireland: ['www.charteredaccountants.ie', 'www.accaglobal.com', 'www.accountingtechniciansireland.ie'],
  'new-zealand': ['www.charteredaccountantsanz.com', 'www.cpaaustralia.com.au', 'www.fma.govt.nz', 'www.ifac.org'],
  singapore: ['www.acra.gov.sg', 'isca.org.sg'],
  india: ['www.icai.org', 'icai-call-sahayata.icai.org', 'icmai.in', 'www.ifac.org'],
  'south-africa': ['www.saica.org.za', 'www.saipa.co.za', 'www.ifac.org'],
  kenya: ['www.kasneb.or.ke', 'www.ifac.org'],
  nigeria: ['icanig.org', 'anan.org.ng', 'www.ifac.org'],
}

beforeEach(() => {
  H.et = false
  H.rows = [...BUILT_IN_SUBJECTS, US_CPA]
  H.jobs = []
  H.total = null
  H.fail = false
  H.queries = []
  H.counted = ['us-cpa']
})

describe('QR-1: the sections in order (D678, D683)', () => {
  it('every country: key facts, then the local route (Study lands here), the international qualifications, study resources, sources', async () => {
    for (const c of COUNTRIES) {
      const order = ids(await page(c.slug)).filter(id => ['key-facts', 'study', 'international-qualifications', 'study-resources', 'sources'].includes(id))
      expect(order).toStrictEqual(['key-facts', 'study', 'international-qualifications', 'study-resources', 'sources'])
    }
  })

  it('the local route of the UK: the six bodies in order, each with its details, official site and sources', async () => {
    const html = section(await page('united-kingdom'), 'study')
    expect(html).toContain('>Local qualification route</h2>')
    expect(Array.from(html.matchAll(/bg-navy-950 text-white" translate="no">([A-Z]+)<\/span>/g)).map(m => m[1])).toStrictEqual(['ICAEW', 'ACCA', 'CIMA', 'AAT', 'ICAS', 'CIPFA'])
    expect(html.match(/>Official site <svg/g)?.length).toBe(6)
    for (const t of ['ACA: ICAEW Chartered Accountant', 'CGMA Professional Qualification', 'Chartered Public Finance Accountant (CPFA)', 'AAT full membership (MAAT)']) expect(html).toContain(t)
  })

  it('the local route of Ethiopia: ETICPA ATQE, ETICPA CPA, the AABE licence; no link to EthioTax\'s ETICPA pages (D653)', async () => {
    const all = await page('ethiopia')
    const html = section(all, 'study')
    expect(Array.from(html.matchAll(/bg-navy-950 text-white" translate="no">([A-Z]+)<\/span>/g)).map(m => m[1])).toStrictEqual(['ETICPA', 'ETICPA', 'AABE'])
    for (const t of ['Accounting Technician Qualification Ethiopia (ATQE)', 'Certified Public Accountant (CPA)', 'Licence to practise', '36 months of supervised practical experience.']) expect(html).toContain(t)
    expect(all).not.toContain('/study/eticpa')
  })

  it('the international qualifications: every shown qualification of the admin list, any market (D525), each once per page (D685)', async () => {
    const et = section(await page('ethiopia'), 'international-qualifications')
    expect(Array.from(et.matchAll(/href="\/study\/([a-z-]+)"/g)).map(m => m[1])).toStrictEqual(['acca', 'cima', 'icaew', 'aat', 'us-cpa'])
    expect(et).toContain('Core: AUD, FAR and REG · Discipline: BAR, ISC or TCP')
    expect(et).not.toContain('in the local route above')
    // The UK: ACCA, CIMA, ICAEW and AAT are UK bodies, so they sit in the local route (with their study link) and not here.
    const all = await page('united-kingdom')
    const intl = section(all, 'international-qualifications')
    expect(Array.from(intl.matchAll(/href="\/study\/([a-z-]+)"/g)).map(m => m[1])).toStrictEqual(['us-cpa'])
    expect(intl).toContain('ACCA, CIMA, ICAEW and AAT are in the local route above.')
    const local = section(all, 'study')
    expect(Array.from(local.matchAll(/href="\/study\/([a-z-]+)"/g)).map(m => m[1])).toStrictEqual(['icaew', 'acca', 'cima', 'aat'])
    for (const slug of ['acca', 'cima', 'icaew', 'aat', 'us-cpa']) expect(all.match(new RegExp(`href="/study/${slug}"`, 'g'))?.length).toBe(1)
  })

  it('a qualification hidden in admin loses its study link in the local card and appears nowhere (D525, D685)', async () => {
    H.rows = [...BUILT_IN_SUBJECTS.map(s => s.slug === 'acca' ? { ...s, shown: false } : s), US_CPA]
    const all = await page('united-kingdom')
    expect(all).not.toContain('href="/study/acca"')
    expect(section(all, 'study')).toContain('translate="no">ACCA</span>')
    expect(section(all, 'international-qualifications')).toContain('CIMA, ICAEW and AAT are in the local route above.')
  })

  it('an added qualification with no published note stays hidden (getShownExamBodies), as everywhere', async () => {
    H.counted = []
    const html = section(await page('ethiopia'), 'international-qualifications')
    expect(html).not.toContain('/study/us-cpa')
    expect(html).toContain('/study/acca')
  })

  it('study resources keep their three cards and words', async () => {
    const html = section(await page('ethiopia'), 'study-resources')
    expect(html).toContain('>Study for Ethiopia</h2>')
    for (const h of ['/study', '/practice-questions', '/mock-exams']) expect(html).toContain(`href="${h}"`)
  })

  it('the header links are unchanged: four, Study still lands on #study (D467, D650)', async () => {
    const html = await page('united-kingdom')
    const nav = html.slice(html.indexOf('aria-label="In the United Kingdom guide"'))
    expect(Array.from(nav.slice(0, nav.indexOf('</nav>')).matchAll(/href="(#[a-z-]+)"/g)).map(m => m[1])).toStrictEqual(['#jobs', '#payroll', '#network', '#study'])
  })
})

describe('QR-1: the data (official sources only, evergreen)', () => {
  it('every country has a local route; every route has details, an https official page and official sources', () => {
    for (const c of COUNTRIES) {
      expect(c.localRoute.intro.length).toBeGreaterThan(20)
      expect(c.localRoute.routes.length).toBeGreaterThan(0)
      for (const r of c.localRoute.routes) {
        expect(r.details.length).toBeGreaterThan(0)
        for (const u of [r.officialUrl, ...r.sources.map(s => s.url)]) {
          expect(u.startsWith('https://')).toBe(true)
          expect(OFFICIAL[c.slug]).toContain(new URL(u).host)
        }
      }
    }
  })

  it('no fees, dates or exam counts in the route wording (D336)', () => {
    for (const c of COUNTRIES) for (const r of c.localRoute.routes) {
      const text = [r.text, ...r.details.map(d => d.text)].join(' ')
      expect(text).not.toMatch(/\b(19|20)\d\d\b|£|\$|ETB|birr|\b1[0-9] exams\b|\b(13|14|15) (exams|papers)\b/i)
    }
  })

  it('Ethiopia\'s key fact is current: the CPA is offered, read from ETICPA itself', () => {
    const f = findCountry('ethiopia')!.facts.find(x => x.label === 'Professional body')!
    expect(f.text).toContain('it also offers a Certified Public Accountant (CPA) qualification.')
    expect(f.text).not.toContain('to follow')
    expect(f.sources.every(s => new URL(s.url).host === 'www.eticpa.et')).toBe(true)
  })

  it('the Sources list names every route source once, after the key facts', () => {
    for (const c of COUNTRIES) {
      const urls = countrySources(c).map(s => s.url)
      expect(new Set(urls).size).toBe(urls.length)
      for (const r of c.localRoute.routes) for (const s of r.sources) expect(urls).toContain(s.url)
      expect(urls.indexOf(c.facts[0].sources[0].url)).toBe(0)
    }
  })
})

describe('QR-1: the Study menu tidy (no address or label changed, D650)', () => {
  const nav = read('components/layout/Navigation.tsx')
  const study = nav.slice(nav.indexOf("id:    'study',"), nav.indexOf("id:    'firms',"))
  it('has the standard footer line, to /study', () => {
    expect(study).toContain("label:       'Browse All Study Notes →',")
    expect(study).toContain("href:        '/study',")
    expect(study).toContain("description: 'Free study notes for every qualification and subject, with no sign-up',")
  })
  it('keeps every group, label and address', () => {
    expect(Array.from(study.matchAll(/title: '([^']+)'/g)).map(m => m[1])).toStrictEqual(['By Qualification', 'By Subject', 'Free Courses', 'Free Tools'])
    expect(Array.from(study.matchAll(/\{ label: '([^']+)',\s+href: '([^']+)'/g)).map(m => `${m[1]} ${m[2]}`)).toStrictEqual([
      'Financial Accounting /study/financial-accounting', 'Financial Management /study/financial-management', 'Management Accounting /study/management-accounting',
      'Financial Market /study/financial-market', 'Business Management /study/business-management', 'Audit and Assurance /study/audit-assurance',
      'Tax /study/taxation', 'Economics /study/economics', 'Mock Exams /study/mock-exams',
      'All Courses /free-courses', 'Beginner Courses /free-courses?level=beginner', 'Intermediate Courses /free-courses?level=intermediate',
      'Advanced Courses /free-courses?level=advanced', 'Professional Courses /free-courses?level=professional',
      'Accounting Calculators /calculators', 'Dictionary /dictionary',
    ])
  })
  it('By Subject is compact; only the Study panel (featured + four groups) is wider', () => {
    expect(study).toMatch(/title: 'By Subject',\s+compact: true,/)
    expect(nav.match(/compact: true/g)?.length).toBe(1)
    expect(nav).toContain("minWidth: hasFeatured ? (colCount >= 4 ? '760px' : '680px') : colCount >= 2 ? '560px' : '280px'")
  })
})
