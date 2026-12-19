// W4 extras (D661, D664): the Country Guide is also reached from the Global
// Payroll and Firms & Freelancers pages (a slim band) and from a job list
// filtered to a country that has a guide (a one-line link). Accounting Body
// only (D652, D653): none of it on EthioTax.
import { describe, it, expect } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as { React?: typeof React }).React = React

import { CountryGuideBand, COUNTRY_GUIDE_BUTTON } from '@/components/CountryGuideBand'
import { countryGuideFor, type CountryGuideLink } from '@/app/jobs/listings/JobListingsClient'
import { shownCountries } from '@/lib/countries'

const read = (p: string) => readFileSync(p, 'utf8')
const GP_TITLE = 'Hiring, payroll and set-up, country by country'
const GP_TEXT = 'Our country guides bring together the key employment, payroll and tax facts for each country, with their official sources, and the local help we offer there.'
const FF_TITLE = 'Jobs, payroll and professional help, country by country'
const FF_TEXT = 'Our country guides bring together jobs, payroll and professional services for each country, with the key facts and their official sources.'

describe('the Country Guide band', () => {
  it('shows the eyebrow, the title, the text and one link to the hub', () => {
    const html = renderToStaticMarkup(<CountryGuideBand title={FF_TITLE} text={FF_TEXT} /> as ReactElement)
    expect(html).toContain('>Country Guide</span>')
    expect(html).toContain(`>${FF_TITLE}</h2>`)
    expect(html).toContain(`>${FF_TEXT}</p>`)
    expect(html.match(/href="\/countries"/g)?.length).toBe(1)
    expect(html).toContain(`>${COUNTRY_GUIDE_BUTTON}<svg`)
    expect(COUNTRY_GUIDE_BUTTON).toBe('Explore the country guides')
  })

  it('Global Payroll: the band sits after the services, with its own words, and only after the browser check says Accounting Body', () => {
    const src = read('app/global-payroll/page.tsx')
    expect(src).toContain(`title="${GP_TITLE}"`)
    expect(src).toContain(`text="${GP_TEXT}"`)
    expect(src.indexOf('<CountryGuideBand')).toBeGreaterThan(src.indexOf('{/* SERVICES GRID */}'))
    expect(src.indexOf('<CountryGuideBand')).toBeLessThan(src.indexOf('{/* WHO WE SERVE */}'))
    // Built in the browser: hidden in the first HTML, shown after mount on Accounting Body only.
    expect(src).toContain('const [showCountryGuide, setShowCountryGuide] = useState(false)')
    expect(src).toContain('setShowCountryGuide(!isEthioTaxBrowser(document.cookie, window.location.hostname))')
    expect(src).toContain('{showCountryGuide && (\n        <CountryGuideBand')
  })

  it('Firms & Freelancers: the band sits before the jobs section, on Accounting Body only', () => {
    const src = read('app/firms-freelancers/page.tsx')
    expect(src).toContain(`title="${FF_TITLE}"`)
    expect(src).toContain(`text="${FF_TEXT}"`)
    expect(src).toContain('{!isEthioTax && (\n        <CountryGuideBand')
    expect(src.indexOf('<CountryGuideBand')).toBeLessThan(src.indexOf('<JobsRecruitmentSection'))
  })
})

describe('the guide link on a filtered job list', () => {
  const guides: CountryGuideLink[] = shownCountries().map(c => ({ jobsCountry: c.jobsCountry, slug: c.slug, name: c.name }))

  it('finds the guide only for a country that has one', () => {
    expect(countryGuideFor(guides, 'United Kingdom')).toStrictEqual({ jobsCountry: 'United Kingdom', slug: 'united-kingdom', name: 'United Kingdom' })
    expect(countryGuideFor(guides, 'Ethiopia')?.slug).toBe('ethiopia')
    expect(countryGuideFor(guides, 'France')).toBeNull()
    expect(countryGuideFor(guides, 'all')).toBeNull()
    expect(countryGuideFor(guides, '')).toBeNull()
    expect(countryGuideFor([], 'United Kingdom')).toBeNull()
  })

  it('the list page passes no guides on EthioTax and the tiny list (no facts) on Accounting Body', () => {
    const src = read('app/jobs/listings/page.tsx')
    expect(src).toContain('const countryGuides = isEthioTax ? [] : shownCountries().map(c => ({ jobsCountry: c.jobsCountry, slug: c.slug, name: c.name }))')
    expect(src).toContain('countryGuides={countryGuides}')
    // The client never imports the facts file (kept out of the browser bundle).
    expect(read('app/jobs/listings/JobListingsClient.tsx')).not.toContain("from '@/lib/countries'")
  })

  it('the line reads "<country> country guide — …" and links "See the <country> guide"', () => {
    const src = read('app/jobs/listings/JobListingsClient.tsx')
    expect(src).toContain('<span className="font-semibold text-navy-950">{countryGuide.name} country guide</span> — payroll, tax, professional help and the key facts.')
    expect(src).toContain('<Link href={`/countries/${countryGuide.slug}`}')
    expect(src).toContain('See the {countryGuide.name} guide')
  })
})
