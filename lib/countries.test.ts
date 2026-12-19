import { describe, expect, it } from 'vitest'
import { COUNTRIES, countryJobsHref, countrySources, findCountry, findShownCountry, shownCountries } from './countries'

// Wave 4 (D336, D639–D641): the country pages' evergreen facts.
describe('country facts (D336: evergreen, each with its source)', () => {
  it('the first two countries: the UK and Ethiopia, both in Accounting Body\'s global Country Guide (D653)', () => {
    expect(COUNTRIES.map(c => [c.slug, c.code, c.owner])).toStrictEqual([['united-kingdom', 'GB', 'accountingbody'], ['ethiopia', 'ET', 'accountingbody']])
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
    expect(shownCountries().map(c => c.slug)).toStrictEqual(['united-kingdom', 'ethiopia'])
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
  })
})
