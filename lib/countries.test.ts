import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COUNTRY_CODES } from './ingestion/countries'
import { COUNTRIES, countryGroups, countryJobsHref, countrySources, findCountry, findShownCountry, shownCountries } from './countries'

// Wave 4 (D336, D639–D641): the country pages' evergreen facts.
describe('country facts (D336: evergreen, each with its source)', () => {
  it('the twelve countries, all in Accounting Body\'s global Country Guide (D653; batch 2, D777; batch 3, CG3)', () => {
    expect(COUNTRIES.map(c => [c.slug, c.code, c.owner])).toStrictEqual([['united-kingdom', 'GB', 'accountingbody'], ['ethiopia', 'ET', 'accountingbody'],
      ['united-states', 'US', 'accountingbody'], ['canada', 'CA', 'accountingbody'], ['australia', 'AU', 'accountingbody'], ['ireland', 'IE', 'accountingbody'],
      ['new-zealand', 'NZ', 'accountingbody'], ['singapore', 'SG', 'accountingbody'], ['india', 'IN', 'accountingbody'], ['south-africa', 'ZA', 'accountingbody'], ['kenya', 'KE', 'accountingbody'], ['nigeria', 'NG', 'accountingbody']])
    expect(COUNTRIES.map(c => c.jobsCountry)).toStrictEqual(['United Kingdom', 'Ethiopia', 'United States', 'Canada', 'Australia', 'Ireland', 'New Zealand', 'Singapore', 'India', 'South Africa', 'Kenya', 'Nigeria'])
  })

  it('every fact has a label, plain text and at least one https source; every country has a read date', () => {
    for (const c of COUNTRIES) {
      expect(c.readOn).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)
      expect(c.facts.length).toBeGreaterThanOrEqual(4)
      for (const f of c.facts) {
        expect(f.label.trim()).toBe(f.label)
        expect(f.text.length).toBeGreaterThan(5)
        expect(f.sources.length).toBeGreaterThanOrEqual(1)
        for (const s of f.sources) {
          expect(s.url).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/|$)/)
          expect(s.label.length).toBeGreaterThan(3)
        }
      }
    }
  })

  it('evergreen only: no percentage, money amount or deadline in any fact (D336)', () => {
    for (const c of COUNTRIES) for (const f of c.facts) {
      expect(f.text, f.text).not.toMatch(/%|£|\$|€|\bbirr\s+\d|\bETB\s*\d|\bdeadline\b|\bby \d{1,2} [A-Z][a-z]+\b/)
    }
  })

  it('every country has the same core facts in the same order (one template, D336)', () => {
    for (const c of COUNTRIES) {
      expect(c.facts.slice(0, 3).map(f => f.label)).toStrictEqual(['Regulator', 'Currency', 'Accounting standards'])
    }
  })

  it('the accuracy calls of D640: the AABE regulation number is not stated; ETICPA and the RSBs as confirmed', () => {
    const et = findCountry('ethiopia')!
    const text = et.facts.map(f => f.text).join(' ')
    expect(text).not.toMatch(/Regulation No\.|332|322/)
    expect(text).toContain('Proclamation No. 847/2014')
    expect(text).toContain('Proclamation No. 1372/2025')
    expect(text).toContain('Accounting Technician Qualification Ethiopia (ATQE)')
    const uk = findCountry('united-kingdom')!
    expect(uk.facts.find(f => f.label === 'Who may carry out a statutory audit')?.text).toContain('ACCA, Chartered Accountants Ireland, ICAEW and ICAS')
  })

  it('shown: the global Country Guide is Accounting Body\'s, Ethiopia included (D652, D653)', () => {
    expect(shownCountries().map(c => c.slug)).toStrictEqual(['united-kingdom', 'ethiopia', 'united-states', 'canada', 'australia', 'ireland', 'new-zealand', 'singapore', 'india', 'south-africa', 'kenya', 'nigeria'])
    expect(COUNTRIES.every(c => c.owner === 'accountingbody')).toBe(true)
    expect(findShownCountry('ethiopia')?.name).toBe('Ethiopia')
    expect(findShownCountry('nowhere')).toBeNull()
  })

  it('helpers: find, sources once each, jobs address', () => {
    expect(findCountry('nowhere')).toBeNull()
    const uk = findCountry('united-kingdom')!
    const urls = countrySources(uk).map(s => s.url)
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls.length).toBeGreaterThanOrEqual(5)
    expect(countryJobsHref(uk)).toBe('/jobs/listings?location_country=United%20Kingdom')
    expect(countryJobsHref(findCountry('ethiopia')!)).toBe('/jobs/listings?location_country=Ethiopia')
    expect(countryJobsHref(findCountry('united-states')!)).toBe('/jobs/listings?location_country=United%20States')
  })

  it('batch 2 (D779, D783, D787): every new country has the five key facts; the calls of the research hold', () => {
    for (const slug of ['united-states', 'canada', 'australia', 'ireland']) {
      const c = findCountry(slug)!
      expect(c.facts.map(f => f.label).slice(0, 4)).toStrictEqual(['Regulator', 'Currency', 'Accounting standards', 'Auditing standards'])
      expect(c.facts).toHaveLength(5)
      expect(c.facts[4].label).toBe(slug === 'ireland' ? 'Who may carry out a statutory audit' : 'Who may audit')
      expect(c.facts.filter(f => f.summary).map(f => f.label)).toStrictEqual(['Regulator', 'Currency'])
      expect(c.readOn).toBe('22 December 2026')
    }
    // D685: US CPA is local on the United States page; ACCA is local on the Ireland page.
    expect(findCountry('united-states')!.localRoute.routes.map(r => r.studySlug)).toStrictEqual(['us-cpa', undefined, undefined])
    expect(findCountry('ireland')!.localRoute.routes.map(r => r.studySlug)).toStrictEqual([undefined, 'acca', undefined])
    // D783: Canada's CPA card names no module, examination name or number of months (the programme changes in 2027).
    const ca = findCountry('canada')!.localRoute.routes
    expect(ca).toHaveLength(1)
    expect(JSON.stringify(ca)).not.toMatch(/PEP|CFE|Common Final|months|Capstone/)
    // D787: no CPA Ireland card (one institute with Chartered Accountants Ireland).
    expect(JSON.stringify(findCountry('ireland')!.localRoute)).not.toMatch(/CPA Ireland|Certified Public/)
    // D795: Australia's standard setters are one body, External Reporting Australia, since 1 December 2026.
    const au = JSON.stringify(findCountry('australia')!.facts)
    expect(au).toContain('External Reporting Australia')
    expect(au).toContain('https://www.era.gov.au/')
    expect(au).not.toMatch(/Financial Reporting Council|AUASB|government agency/)
    // D781: the page does not claim that only CPAs may sign an audit report.
    expect(JSON.stringify(findCountry('united-states')!.facts)).not.toMatch(/\bonly\b/i)
  })

  it('batch 3 (CG3): the five key facts in order, read on the day, and what the sources do not say is not said', () => {
    for (const slug of ['new-zealand', 'singapore', 'india', 'south-africa', 'kenya', 'nigeria']) {
      const c = findCountry(slug)!
      expect(c.facts.map(f => f.label)).toStrictEqual(['Regulator', 'Currency', 'Accounting standards', 'Auditing standards', 'Who may carry out a statutory audit'])
      expect(c.facts.filter(f => f.summary).map(f => f.label)).toStrictEqual(['Regulator', 'Currency']); expect(c.readOn).toBe('2 January 2027'); expect(c.intro).toContain(`in ${c.name}:`)
      expect(c.localRoute.routes.map(r => r.studySlug).filter(Boolean)).toStrictEqual([])
    }
    // SAICA's page gives no length of the whole training; the CA ANZ page that names the CA Program's subjects did not open.
    expect(JSON.stringify(findCountry('south-africa')!.localRoute)).not.toMatch(/\b(three|3|30|20) (years|months)/)
    // A member of ICAN is an associate or a fellow; ICAN's own pages do not agree on more letters than ACA.
    expect(JSON.stringify(findCountry('nigeria')!.localRoute)).not.toMatch(/FCA/)
    // Every name is one that the job filter knows.
    for (const c of COUNTRIES) expect([c.code, COUNTRY_CODES[c.code]]).toEqual([c.code, c.jobsCountry])
  })

  it('the menu: two columns of six, every shown country once', () => {
    const groups = countryGroups(); expect(groups.map(g => g.countries.length)).toEqual([6, 6]); expect(groups.flatMap(g => g.countries.map(c => c.slug)).sort()).toEqual(shownCountries().map(c => c.slug).sort())
  })
  it('CG4: no link leads to a test area of a body\'s site', () => {
    for (const address of readFileSync('lib/countries.ts', 'utf8').match(/https:\/\/[^']+/g) ?? []) expect(address).not.toMatch(/(?:^|[/.-])(?:test|nacitest|staging|dev|demo)(?:[/.-]|$)/i)
  })
})
