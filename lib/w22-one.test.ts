import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

// W2-2 (D466): the job page, the /jobs hub and /jobs/listings on the PAGE
// STANDARD — the approved wording, every approved removal, and the shared
// header's new optional `children` slot.

import { PageHeader } from '@/components/page/PageHeader'
import JobsHubClient from '@/app/jobs/JobsHubClient'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const count = (s: string, sub: string) => s.split(sub).length - 1

describe('PageHeader children slot', () => {
  it('shows a tool under the header text, inside the band', () => {
    const out = renderToStaticMarkup(React.createElement(PageHeader, { kind: 'hub', title: 'T' }, React.createElement('form', { id: 'tool' })))
    expect(out).toContain('<div class="mt-8"><form id="tool"></form></div></div></section>')
  })
  it('renders nothing extra when no children are passed (every other page unchanged)', () => {
    const out = renderToStaticMarkup(React.createElement(PageHeader, { kind: 'hub', title: 'T' }))
    expect(out).not.toContain('class="mt-8"')
    expect(out).toMatch(/<\/h1><\/div><\/div><\/section>$/)
  })
  it('the glow uses the brand gold #C9982A (201,152,42)', () => {
    const src = read('components/page/PageHeader.tsx')
    expect(src).toContain('rgba(201,152,42,0.3)')
    expect(src).not.toContain('212,160,23')
  })
})

describe('the /jobs hub', () => {
  for (const isEthioTax of [false, true]) {
    const out = renderToStaticMarkup(React.createElement(JobsHubClient, { isEthioTax, jobCount: 19938 }))
    const band = out.slice(0, out.indexOf('</section>'))
    it(`${isEthioTax ? 'EthioTax' : 'Accounting Body'}: hub header, title in two lines, the same intro and search`, () => {
      expect(count(out, '<h1')).toBe(1)
      expect(band).toContain('Find your next accounting<span class="block text-gold-400">or finance role</span></h1>')
      expect(band).toContain('Browse 19,000+ live accounting, tax, audit and finance vacancies. Updated daily, accounting and finance only.')
      expect(band).toContain('aria-label="Job title, role or keyword"')
      expect(band).toContain('>or browse all live jobs →</a>')
    })
    it(`${isEthioTax ? 'EthioTax' : 'Accounting Body'}: the three pills are gone; the two cards are below the band`, () => {
      expect(out).not.toContain('19,000+ live jobs')
      expect(out).not.toContain('>Updated daily<')
      expect(out).not.toContain('>Accounting &amp; finance only<')
      expect(band).not.toContain('Browse live jobs')
      expect(band).not.toContain('Get matched by our team')
      expect(count(out, '<div class="flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">')).toBe(2)
      expect(out).toContain('>Browse jobs →</a>')
      expect(out).toContain('>Register as a candidate →</a>')
    })
  }
})

describe('the job page source', () => {
  const src = read('app/jobs/[slug]/page.tsx')
  it('uses the detail header: breadcrumb Home › Jobs › title, company eyebrow, location, facts', () => {
    expect(src).toContain("crumbs={[{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/jobs' }, { label: displayTitle }]}")
    expect(src).toContain('eyebrow={displayCompany}')
    expect(src).toContain('intro={locationDisplay}')
    expect(src).toContain('facts={headerFacts}')
    // RJ-1 (D473): the work-mode fact comes from workModeLabel (Remote / Hybrid / On-site).
    expect(src).toContain('    workModeLabel(job),\n    `Posted ${formatRelativeDate(postedDate)}`,\n')
    expect(count(src, '<h1')).toBe(0)
  })
  it('the initials square and the in-card fact labels are gone', () => {
    expect(src).not.toContain('getCompanyInitials')
    for (const label of ['>Level<', '>Contract<', '>On site or Remote<', '>Posted<']) expect(src).not.toContain(label)
    expect(src).not.toContain('text-slate-400')
  })
  it('the phone apply bar is unchanged (one Apply on screen at a time)', () => {
    expect(src).toContain('{isOpen && <ApplyBarWithSticky job={job} isEthioTax={isEthioTax} />}')
  })
})

describe('the listings header', () => {
  const src = read('app/jobs/listings/page.tsx')
  it('has the breadcrumb Home › Jobs › Job listings with the current page marked', () => {
    expect(src).toContain('<nav aria-label="Breadcrumb" className="mb-6 md:mb-8">')
    expect(src).toContain('<span aria-current="page">Job listings</span>')
    expect(src).toContain('>Home</Link>')
    expect(src).toContain('>Jobs</Link>')
  })
  it('the gold title line is plain gold and the intro is white/75', () => {
    expect(src).toContain('<span className="text-gold-400">accounting role.</span>')
    expect(src).not.toContain('WebkitBackgroundClip')
    expect(src).toContain('<p className="text-white/75 text-base md:text-lg leading-relaxed">')
  })
})
