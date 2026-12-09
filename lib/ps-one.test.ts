import { renderToStaticMarkup } from 'react-dom/server'
import React, { type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

// PS-1 (D460): the PAGE STANDARD's shared header and empty state, and the
// three approved sample pages (saved jobs, 404, /jobs/guarantee) — exact
// approved wording, the brand colour per site, breadcrumbs, one h1, and
// nothing below 4.5:1 (no slate-400 text) in the touched files.

const brand = vi.hoisted(() => ({ ethiotax: false }))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (n: string) => (n === 'x-et-platform' && brand.ethiotax ? 'ethiotax' : null) }),
}))

import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'
import NotFound from '@/app/not-found'
import SavedJobsPage from '@/app/jobs/saved/page'
import GuaranteePage from '@/app/jobs/guarantee/page'

const html = (el: ReactElement) => renderToStaticMarkup(el)
const count = (s: string, sub: string) => s.split(sub).length - 1
const ICON = React.createElement('svg')

beforeEach(() => { brand.ethiotax = false })

describe('PageHeader', () => {
  it('uses the navy band on Accounting Body and the green band on EthioTax', () => {
    expect(html(React.createElement(PageHeader, { kind: 'quiet', title: 'T' }))).toContain('background:#0C1A3D')
    expect(html(React.createElement(PageHeader, { kind: 'quiet', title: 'T', isEthioTax: true }))).toContain('background:#1A4731')
  })

  it('renders exactly one h1, a labelled breadcrumb and marks the current page', () => {
    const out = html(React.createElement(PageHeader, {
      kind: 'detail', title: 'Title', eyebrow: 'Eyebrow',
      crumbs: [{ label: 'Home', href: '/' }, { label: 'Here' }],
    }))
    expect(count(out, '<h1')).toBe(1)
    expect(out).toContain('aria-label="Breadcrumb"')
    expect(out).toContain('<span aria-current="page">Here</span>')
    expect(out).toContain('href="/"')
  })

  it('hub: gold second line and at most two buttons; others ignore them', () => {
    const actions = [{ label: 'A', href: '/a' }, { label: 'B', href: '/b' }, { label: 'C', href: '/c' }]
    const hub = html(React.createElement(PageHeader, { kind: 'hub', title: 'Main', accent: 'Gold', actions }))
    expect(hub).toContain('<span class="block text-gold-400">Gold</span>')
    expect(hub).toContain('href="/a"')
    expect(hub).toContain('href="/b"')
    expect(hub).not.toContain('href="/c"')
    const quiet = html(React.createElement(PageHeader, { kind: 'quiet', title: 'Main', accent: 'Gold', actions }))
    expect(quiet).not.toContain('Gold')
    expect(quiet).not.toContain('href="/a"')
  })

  it('detail: facts row only on detail', () => {
    const facts = ['One', 'Two']
    expect(html(React.createElement(PageHeader, { kind: 'detail', title: 'T', facts }))).toContain('aria-label="Key facts"')
    expect(html(React.createElement(PageHeader, { kind: 'hub', title: 'T', facts }))).not.toContain('Key facts')
  })
})

describe('EmptyState', () => {
  it('shows icon, title, one sentence, one main step and at most seven links (D461)', () => {
    const links = Array.from({ length: 8 }, (_, i) => ({ label: `L${i}`, href: `/l${i}` }))
    const out = html(React.createElement(EmptyState, { icon: ICON, title: 'Empty', text: 'Do this.', action: { label: 'Go', href: '/go' }, linksLabel: 'More', links }))
    expect(out).toContain('<h2')
    expect(out).toContain('Empty')
    expect(out).toContain('Do this.')
    expect(out).toContain('href="/go"')
    expect(count(out, 'href="/l')).toBe(7)
    expect(out).toContain('aria-hidden="true"')
  })
})

describe('the three approved sample pages (D460)', () => {
  it('404: quiet header + the standard empty state with today\'s links', async () => {
    const out = html(await NotFound())
    expect(count(out, '<h1')).toBe(1)
    for (const s of ['Error 404', 'Page not found', 'The page you are looking for does not exist or may have moved.',
      'Let&#x27;s get you back on track', 'Try browsing our study notes, exploring our services, or returning to the homepage.',
      'Go to homepage', 'Looking for something specific?']) expect(out).toContain(s)
    for (const h of ['/study/acca', '/study/cima', '/study/icaew', '/study/aat', '/practice-questions', '/get-help']) expect(out).toContain(`href="${h}"`)
    expect(out).toContain('background:#0C1A3D')
    brand.ethiotax = true
    expect(html(await NotFound())).toContain('background:#1A4731')
  })

  it('saved jobs: quiet header with breadcrumb and the approved line', async () => {
    const out = html(await SavedJobsPage())
    expect(count(out, '<h1')).toBe(1)
    expect(out).toContain('Saved jobs are kept on this device for 7 days after your last visit.')
    expect(out).toContain('<span aria-current="page">Saved jobs</span>')
    expect(out).toContain('href="/jobs"')
  })

  it('guarantee: detail header with the three approved facts; words otherwise unchanged', async () => {
    const out = html(await GuaranteePage())
    expect(count(out, '<h1')).toBe(1)
    for (const s of ['90-day replacement guarantee', 'Accounting Body Recruitment', '90 days from the start date', 'All permanent placements', 'No additional fee',
      'Every permanent placement we make carries a 90-day replacement guarantee. If it does not work out, we conduct a replacement search at no additional cost.',
      'What the guarantee covers', 'Submit a Hiring Brief', 'Register as a Candidate']) expect(out).toContain(s)
    expect(out).toContain('<span aria-current="page">Our Guarantee</span>')
    brand.ethiotax = true
    const et = html(await GuaranteePage())
    expect(et).toContain('EthioTax Recruitment')
    expect(et).toContain('background:#1A4731')
  })
})

describe('saved jobs empty state (client)', () => {
  it('carries the approved wording and links', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync('app/jobs/saved/SavedJobsClient.tsx', 'utf8')
    for (const s of ['title="No saved jobs yet"', 'Tap the bookmark on any job and it will be kept here for ${SAVED_JOBS_RETENTION_DAYS} days.',
      "label: 'Browse jobs', href: '/jobs/listings'", 'linksLabel="Also useful"', "label: 'Find work', href: '/jobs/find-work'",
      "label: 'How placement works', href: '/jobs/how-it-works'", "label: 'Jobs home', href: '/jobs'"]) expect(src).toContain(s)
    expect(src).not.toContain('You haven&apos;t saved any jobs yet.')
  })
})

describe('contrast in the touched files', () => {
  it('no slate-400 text in the shared parts or the three pages', async () => {
    const fs = await import('node:fs')
    for (const f of ['components/page/PageHeader.tsx', 'components/page/EmptyState.tsx', 'app/not-found.tsx', 'app/jobs/saved/page.tsx', 'app/jobs/guarantee/page.tsx']) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/text-slate-400/)
    }
  })
})
