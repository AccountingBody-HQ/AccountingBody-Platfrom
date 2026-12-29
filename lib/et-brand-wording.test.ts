import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// vitest compiles .tsx with the classic JSX transform, which reads a global
// React (as lib/error-page.test.ts does); Next's own build does not need this.
;(globalThis as { React?: typeof React }).React = React

// ET-1 (owner decision D248): on EthioTax the brand name in these template
// texts becomes "EthioTax" and every other word stays the same; Accounting
// Body text is unchanged (only doubled title suffixes are reduced to one).
// Brand names come from lib/brand.ts. Changed JSX text is written as one
// template-literal text node, so Accounting Body HTML stays byte-identical.

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children?: unknown; className?: string }) =>
    createElement('a', { href, className }, children as never),
}))
const at = vi.hoisted(() => ({ slug: 'entity-setup' }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), useParams: () => at, notFound: () => { throw new Error('not found') } }))
vi.mock('@/components/PersonCheck', () => ({ default: () => null }))

import { ApplyButton } from '@/app/jobs/[slug]/ApplyButton'
import JobsHubClient from '@/app/jobs/JobsHubClient'
import JoinPage from '@/app/firms-freelancers/join/page'
import { EthioTaxViewProvider } from '@/components/EthioTaxViewContext'
import type { Job } from '@/lib/jobs'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('template text names the brand through lib/brand.ts', () => {
  const swaps: [string, string[], string[]][] = [
    ['components/layout/Footer.tsx',
      ['                Accounting Body — jobs, placement and practice for accounting and finance professionals.\n'],
      ['{`${brandName(isEthioTax)} — jobs, placement and practice for accounting and finance professionals.`}']],
    ['components/layout/Navigation.tsx',
      ['whitespace-nowrap">Accounting Body</span>'],
      ['<span className="font-display text-xl text-navy-950 whitespace-nowrap">{brandName(Boolean(isEthioTax))}</span>']],
    ['app/jobs/JobsHubClient.tsx',
      ["const platformName = 'Accounting Body'"],
      ['const platformName = brandName(isEthioTax)']],
    ['app/jobs/[slug]/ApplyButton.tsx',
      ["return 'Apply on Accounting Body'"],
      ['return `Apply on ${brandName(isEthioTax)}`', 'const label = getApplyLabel(job, isEthioTax)']],
    ['app/jobs/[slug]/ApplyBarWithSticky.tsx',
      ['<ApplyButton job={job} />', '<ApplyButton job={job} size="compact" />'],
      ['<ApplyButton job={job} isEthioTax={isEthioTax} />', '<ApplyButton job={job} isEthioTax={isEthioTax} size="compact" />']],
    ['app/jobs/[slug]/page.tsx',
      ['<ApplyBarWithSticky job={job} />'],
      ['<ApplyBarWithSticky job={job} isEthioTax={isEthioTax} />']],
    ['app/search/SearchClient.tsx',
      ['aria-label="Search Accounting Body"'],
      ['aria-label={`Search ${brandName(isEthioTax)}`}']],
    // W3-4 (D505): the trust box moved from the glossary page to the dictionary's front.
    ['app/dictionary/page.tsx',
      ['Every term on Accounting Body is written or'],
      ['{`The internet is full of accounting content written by people who have never sat an exam. Every term on ${platformName} is written or reviewed by a qualified accountant. We have been trusted by students since 2018.`}']],
    ['app/firms-freelancers/page.tsx',
      ["'Accounting Body manages the full client journey.", "'All work delivered through Accounting Body is subject", "'Accounting Body manages all client-facing communication'", "'Accounting Body handles billing and client management'"],
      ['The {platformName} Network</span>', '{platformName} introduces customers who ask us for help', 'introductions to customers through the {platformName} network.', 'Members of the {platformName} network are independent businesses.']],
    ['app/firms-freelancers/join/page.tsx',
      ['>Accounting Body Professionals</span>', 'Acceptance into the Accounting Body professional network'],
      ['{`The ${platformName} Network`}', 'Joining the ${platformName} network is free, and acceptance is not guaranteed.`}', 'isEthioTaxBrowser(document.cookie, window.location.hostname)']],
    ['app/contact/page.tsx',
      ["'Contact Accounting Body — Get in Touch'", 'with the Accounting Body team', "'Is Accounting Body really free?'", "'How do I engage Accounting Body for professional services?'", '>Contact Accounting Body</h1>'],
      ['`Contact ${name} — Get in Touch`', 'Get in touch with the ${name} team — we aim to reply within 2 business days.`', '`Is ${name} really free?`', '`How do I ask ${name} for help?`', '{`Contact ${name}`}</h1>']],
    ['app/free-courses/[slug]/page.tsx',
      ['>Accounting Body Editorial Team</p>'],
      ['{`${name} Editorial Team`}</p>']],
    ['app/free-courses/[slug]/learn/[lessonSlug]/page.tsx',
      ['>Accounting Body Editorial Team</strong>'],
      ['{`${brandName(isEthioTax)} Editorial Team`}</strong>']],
    ['app/jobs/listings/structured-data.tsx',
      ["name: 'Accounting & Finance Jobs | Accounting Body'"],
      ['name: `Accounting & Finance Jobs | ${brandName(isEthioTax)}`']],
    ['app/jobs/listings/page.tsx',
      ['<JobListingsStructuredData />'],
      ['<JobListingsStructuredData isEthioTax={isEthioTax} />']],
    ['app/jobs/post-a-job/page.tsx',
      ["'Post a Job | AccountingBody — Accounting & Finance Recruitment'", 'vacancy on AccountingBody.'],
      // W2-1 (D465): "vacancy on <brand> for free."
      ['`Post a Job | ${brand.compactName} — Accounting & Finance Recruitment`', 'vacancy on ${brand.compactName} for free.']],
  ]

  for (const [file, gone, present] of swaps) {
    it(`${file}: the fixed Accounting Body text is gone and the brand form is present`, () => {
      const src = read(file)
      for (const g of gone) expect(src, g).not.toContain(g)
      for (const p of present) expect(src, p).toContain(p)
    })
  }
})

describe('page titles carry one brand suffix (the root template adds it)', () => {
  const titleFiles = [
    'app/jobs/listings/page.tsx', 'app/practice-questions/page.tsx', 'app/practice-questions/[slug]/page.tsx',
    'app/study/page.tsx', 'app/study/[category]/page.tsx', 'app/study/[category]/[slug]/page.tsx',
    'app/free-courses/page.tsx', 'app/free-courses/[slug]/page.tsx', 'app/free-courses/[slug]/learn/[lessonSlug]/page.tsx',
    'app/dictionary/page.tsx', 'app/mock-exams/page.tsx', 'app/mock-exams/[category]/page.tsx',
    'app/study/mock-exams/page.tsx', 'app/jobs/guarantee/page.tsx', 'app/jobs/how-it-works/page.tsx',
    'app/jobs/find-work/manage/page.tsx', 'app/jobs/hire-talent/manage/page.tsx', 'app/jobs/manage-listing/page.tsx',
    'app/jobs/post-a-job/page.tsx', 'app/contact/page.tsx',
  ]
  const BARE_SUFFIX = /\| (Accounting Body|AccountingBody|EthioTax)['`"]/

  for (const file of titleFiles) {
    it(`${file}: no title literal ends with a hard-coded brand suffix, and no title hard-codes Accounting Body`, () => {
      const src = read(file)
      const titles = src.split('\n').filter((l) => /^\s*(title:|\? `|: '|: `)/.test(l) || /\btitle:\s/.test(l))
      for (const line of titles) {
        expect(line, line).not.toMatch(BARE_SUFFIX)
        expect(line, line).not.toMatch(/title:[^\n]*Accounting ?Body/)
      }
    })
  }

  const expected: [string, string][] = [
    ['app/jobs/listings/page.tsx', "title: 'Accounting & Finance Jobs',"],
    ['app/practice-questions/page.tsx', "title:       'Practice Questions',"],
    ['app/practice-questions/[slug]/page.tsx', 'const title = /practice questions\\s*$/i.test(qset.title) ? qset.title : `${qset.title} | Practice Questions`'],
    ['app/study/page.tsx', "title: 'Study Notes',"],
    ['app/study/[category]/page.tsx', 'title: `${meta.name} Study Notes`,'],
    ['app/study/[category]/[slug]/page.tsx', 'title:       article.title,'],
    ['app/free-courses/page.tsx', "title: 'Free Accounting Courses',"],
    ['app/free-courses/[slug]/page.tsx', "if (!course) return { title: 'Course Not Found' }"],
    ['app/free-courses/[slug]/page.tsx', 'title: courseTitleFor(course.title, isEthioTax),'], // W3-5 (D570)
    ['app/free-courses/[slug]/learn/[lessonSlug]/page.tsx', "if (!data) return { title: 'Lesson Not Found' }"],
    ['app/free-courses/[slug]/learn/[lessonSlug]/page.tsx', 'title: `${data.lesson.title} — ${courseTitleFor(data.course.title, isEthioTax)}`,'], // W3-5 (D570)
    ['app/dictionary/page.tsx', 'title: `${title} — Accounting Dictionary`,'],
    ['app/dictionary/page.tsx', '? `Accounting Dictionary — ${letter}`'],
    ['app/dictionary/page.tsx', ": 'Accounting Dictionary & Glossary',"],
    ['app/mock-exams/page.tsx', "title: 'Mock Exams',"],
    ['app/mock-exams/[category]/page.tsx', 'title: `${title} Mock Exam`,'],
    ['app/study/mock-exams/page.tsx', "title: 'Mock Exams | ETICPA ATQ',"],
    ['app/jobs/guarantee/page.tsx', 'title: `Our Guarantee | ${name} Recruitment`,'],
    ['app/jobs/how-it-works/page.tsx', 'title: `How It Works | ${name} Recruitment`,'],
    ['app/jobs/find-work/manage/page.tsx', 'title: `Manage Your Candidate Profile | ${name} Recruitment`,'],
    ['app/jobs/hire-talent/manage/page.tsx', 'title: `Manage Your Hiring Brief | ${name} Recruitment`,'],
    ['app/jobs/manage-listing/page.tsx', "title: 'Manage Your Job Listing',"],
  ]
  for (const [file, line] of expected) {
    it(`${file}: ${line}`, () => {
      expect(read(file)).toContain(line)
    })
  }
})

describe('items left as they are (OUT of ET-1)', () => {
  it('keeps the Accounting Body footer legal line; EthioTax reads the D253 line (ET-2)', () => {
    const src = read('components/layout/Footer.tsx')
    expect(src).toContain('© {new Date().getFullYear()} Accounting Body Ltd. All rights reserved.{\' \'}')
    expect(src).toContain('Registered in England &amp; Wales.')
    expect(src).toContain('{isEthioTax ? `© ${new Date().getFullYear()} EthioTax. All rights reserved.` : (')
  })
  it('the join-page declaration names no brand (WB-3: our checks are for our own purposes)', () => {
    expect(read('app/firms-freelancers/join/page.tsx')).toContain('We may check it against public registers; our checks are for our own purposes and are not a guarantee to anyone.')
  })
  it('keeps the jobs-listing JSON-LD address', () => {
    expect(read('app/jobs/listings/structured-data.tsx')).toContain("url: 'https://accountingbody.com/jobs/listings',")
  })
  it('keeps the Accounting Body find-work description that names both brands; EthioTax names EthioTax only (ET-2)', () => {
    const src = read('app/jobs/find-work/page.tsx')
    expect(src).toContain(": 'Register as a candidate with Accounting Body or EthioTax.")
    expect(src).toContain("? 'Register as a candidate with EthioTax. We place")
  })
  it('keeps every sending and contact address in the two e-mail routes', () => {
    const manage = read('app/api/jobs/manage/route.ts')
    const hook = read('app/api/jobs/employer/webhook/route.ts')
    expect(manage.split('noreply@accountingbody.com').length - 1).toBe(1)
    expect(manage.split('info@accountingbody.com').length - 1).toBe(1)
    expect(hook.split('noreply@accountingbody.com').length - 1).toBe(1)
  })
  it('keeps how the brand is decided: the root layout header and its title template', () => {
    const layout = read('app/layout.tsx')
    expect(layout).toContain("headersList.get('x-et-platform') === 'ethiotax'")
    expect(layout).toContain("template: isEthioTax ? '%s | EthioTax' : '%s | Accounting Body',")
  })
})

const job = (over: Partial<Job>) => ({ id: 'j1', title: 'T', apply_method: 'platform', application_url: null, application_email: null, company_name: 'C', ...over }) as unknown as Job

describe('rendered labels', () => {
  it('ApplyButton names the brand for a job applied for on the site', () => {
    expect(renderToStaticMarkup(createElement(ApplyButton, { job: job({}), isEthioTax: true }))).toContain('>Apply on EthioTax</span>')
    expect(renderToStaticMarkup(createElement(ApplyButton, { job: job({}), isEthioTax: false }))).toContain('>Apply on Accounting Body</span>')
  })
  it('ApplyButton keeps the employer and e-mail labels on both brands', () => {
    for (const isEthioTax of [true, false]) {
      expect(renderToStaticMarkup(createElement(ApplyButton, { job: job({ apply_method: 'external', application_url: 'https://example.com/a' }), isEthioTax }))).toContain('>Apply on C</span>')
      expect(renderToStaticMarkup(createElement(ApplyButton, { job: job({ apply_method: 'email', application_email: 'a@example.com' }), isEthioTax }))).toContain('>Email your application</span>')
    }
  })
  it('the jobs hub sentence names the brand', () => {
    const tail = ' sits in the middle of every placement. Neither side deals with the other directly — we manage every introduction, negotiation, and guarantee.'
    expect(renderToStaticMarkup(createElement(JobsHubClient, { isEthioTax: true, jobCount: 10 }))).toContain('EthioTax' + tail)
    const ab = renderToStaticMarkup(createElement(JobsHubClient, { isEthioTax: false, jobCount: 10 }))
    expect(ab).toContain('Accounting Body' + tail)
  })
  it('the join page first render keeps the Accounting Body wording exactly', () => {
    const html = renderToStaticMarkup(createElement(JoinPage))
    expect(html).toContain('>The Accounting Body Network</span>')
    expect(html).toContain('>Every application is read by our team. Joining the Accounting Body network is free, and acceptance is not guaranteed.</p>')
    expect(html).not.toContain('The EthioTax Network')
  })
  // The EthioTax site changes the HTML on its way to the reader, and the page then wakes up in the browser: a word that is the
  // other site's name in the first render does not match and is drawn twice (React's error 418).
  it('the join page, global payroll and the job form hold the EthioTax name in their first render on EthioTax, and never the other', async () => {
    // global payroll draws its icons when it is loaded, with React as the site gives it.
    vi.stubGlobal('React', await import('react'))
    const { default: GlobalPayrollPage } = await import('@/app/global-payroll/page'), { default: PayrollServicePage } = await import('@/app/global-payroll/[slug]/page'), { default: PostAJobClient } = await import('@/app/jobs/post-a-job/PostAJobClient')
    const shown = (page: () => React.ReactNode, isEthioTax: boolean) => renderToStaticMarkup(createElement(EthioTaxViewProvider, { isEthioTax } as never, createElement(page as never)))
    const join = shown(JoinPage, true), payroll = shown(GlobalPayrollPage, true)
    expect(join).toContain('The EthioTax Network'); expect(join).not.toContain('Accounting Body'); expect(join).not.toContain('ICAEW')
    expect(payroll).toContain('EthioTax Global Payroll'); expect(payroll).toContain('Why EthioTax'); expect(payroll).not.toContain('Accounting Body')
    const own = shown(GlobalPayrollPage, false); expect(own).toContain('>Accounting Body Global Payroll</span>'); expect(own).toContain('You deal with Accounting Body directly.'); expect(own).not.toContain('EthioTax')
    // The service pages under it take their texts through the same name.
    for (const slug of ['entity-setup', 'global-payroll-management', 'payroll-compliance', 'multi-country-payroll', 'payroll-advisory', 'eor-support']) {
      at.slug = slug; expect(shown(PayrollServicePage, true)).toContain('Why EthioTax'); expect(shown(PayrollServicePage, true)).not.toContain('Accounting Body'); expect(shown(PayrollServicePage, false)).toContain('Accounting Body'); expect(shown(PayrollServicePage, false)).not.toContain('EthioTax')
    }
    const job = (et: boolean) => renderToStaticMarkup(createElement(PostAJobClient, { isEthioTax: et })); expect([job(true).includes('ICAEW'), job(true).includes('ETICPA'), job(false).includes('ICAEW')]).toEqual([false, true, true])
  })
  it('the join form says what financial planning covers', () => { expect(read('app/firms-freelancers/join/page.tsx')).toContain('It does not cover investment, pension, insurance, mortgage or credit advice.') })
  it('the chip of a chosen qualification reads like its tick', () => {
    const src = read('app/jobs/listings/JobListingsClient.tsx')
    expect(src).toContain('    label: brandText(isEthioTax, q),')
    expect(src).toContain('            label={brandText(isEthioTax, q)}')
    expect(src).toContain('<ActiveFilterChips isEthioTax={isEthioTax}')
  })
})
