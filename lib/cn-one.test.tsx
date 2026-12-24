// CN-1 (D646, D672, D673): the Contributor Network's student path. The
// /contributors page and the student application on Accounting Body, both
// forwarding (308) to the home on EthioTax; the application text the admin
// reads; the country pages' fourth card; the menu, footer and join-form links.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync, readFileSync } from 'node:fs'

;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({ et: false }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  permanentRedirect: (to: string) => { throw new Error(`PERMANENT_REDIRECT:${to}`) },
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' }) }))

import ContributorsPage, { generateMetadata as contributorsMeta } from '@/app/contributors/page'
import StudentApplyPage from '@/app/contributors/apply/page'
import { CONTRIBUTOR_PAGE, STUDENT_TAG, STUDENT_TYPE, studentApplicationText, studentInviteCountry } from '@/lib/student-contributor'
import { CONTRIBUTOR_KINDS } from '@/lib/contributor-form'
import { NETWORK_INVITATIONS, networkJoinHref } from '@/lib/network-invite'

const read = (p: string) => readFileSync(p, 'utf8')
beforeEach(() => { H.et = false })

describe('the Contributor Network page', () => {
  it('on Accounting Body: title, who can join, the two ways to apply, the steps; canonical accountingbody.com', async () => {
    const html = renderToStaticMarkup(await ContributorsPage() as ReactElement)
    expect(html).toContain('>Contributor Network</h1>')
    for (const w of CONTRIBUTOR_PAGE.who) expect(html).toContain(`>${w.title}</h3>`)
    // A1-2 (D953): both cards and both foot buttons open the contributor form, each naming its kind;
    // ONE line leads a qualified professional to the member form.
    expect(html.match(/href="\/contributors\/apply\?kind=student"/g)?.length).toBe(2)
    expect(html.match(/href="\/contributors\/apply\?kind=professional"/g)?.length).toBe(2)
    expect(html.match(/href="\/firms-freelancers\/join"/g)?.length).toBe(1)
    expect(html).toContain('Qualified, and want us to introduce customers to you? That is our professional network:')
    for (const s of CONTRIBUTOR_PAGE.steps) expect(html).toContain(`>${s.title}</h3>`)
    expect(html).toContain('All our study notes, practice questions and courses stay free for everyone.')
    const m = await contributorsMeta()
    expect(m.alternates?.canonical).toBe('https://accountingbody.com/contributors')
  })

  it('rewards never include paid or "premium" learning (D347)', () => {
    for (const r of CONTRIBUTOR_PAGE.rewards) expect(r.toLowerCase()).not.toMatch(/premium|paid|exclusive/)
  })

  it('on EthioTax both pages forward to the home (CN-4 later)', async () => {
    H.et = true
    await expect(ContributorsPage()).rejects.toThrow('PERMANENT_REDIRECT:/')
    await expect(StudentApplyPage()).rejects.toThrow('PERMANENT_REDIRECT:/')
  })
})

describe('the student application', () => {
  it('the admin reads a [STUDENT] application with the studies, topics and the 18-or-over confirmation', () => {
    const text = studentApplicationText({ university: ' Addis Ababa University ', course: 'BSc Accounting', year: 'Second year', topics: ['Tax', 'Payroll'], about: 'I like tax.', country: 'Ethiopia' })
    expect(text).toBe('[STUDENT] Joining: Student contributors (Ethiopia). University or college: Addis Ababa University. Course: BSc Accounting. Year of study: Second year. Topics: Tax, Payroll. Confirmed 18 or over. I like tax.')
    expect(studentApplicationText({ university: 'U', course: 'C', year: '', topics: [], about: 'A', country: null }))
      .toBe('[STUDENT] Joining: Student contributors. University or college: U. Course: C. Confirmed 18 or over. A')
    expect(STUDENT_TAG).toBe('[STUDENT]')
    expect(STUDENT_TYPE).toBe('Student')
  })

  it('a country page passes its country; an unknown one is ignored', () => {
    expect(studentInviteCountry('?country=ethiopia')).toBe('Ethiopia')
    expect(studentInviteCountry('?country=france')).toBeNull()
    expect(studentInviteCountry('')).toBeNull()
  })

  it('the form requires the 18-or-over tick and sends to the same route, tagged Student (A1-2: one form for three kinds)', () => {
    expect(existsSync('components/StudentApplyForm.tsx')).toBe(false)
    const src = read('components/ContributorApplyForm.tsx')
    expect(src).toContain("if (!adult) found.adult = true")
    expect(src).toContain('I confirm that I am 18 or over.')
    expect(src).toContain("fetch('/api/firms-application'")
    expect(src).toContain("practice_type: CONTRIBUTOR_KINDS.find(k => k.value === kind)?.type ?? '',")
    expect(CONTRIBUTOR_KINDS.map(k => [k.value, k.type])).toStrictEqual([['student', STUDENT_TYPE], ['professional', 'Professional'], ['freelancer', 'Freelancer']])
    expect(src).toContain('<PersonCheck ref={personCheck}')
    // The line under the button says what the details are used for, and links to the Privacy Policy.
    expect(src).toContain('{CONTRIBUTOR_PURPOSE} See our')
    expect(src).toContain('<Link href="/privacy-policy"')
    // No device storage.
    expect(src).not.toMatch(/localStorage|sessionStorage|document\.cookie/)
  })

  it('the application route names a student in the notice e-mail (A1-1: by the kind read from the text)', () => {
    // A1-2: the notice is built from the stored application, once its address is confirmed.
    expect(read('lib/network-notice.ts')).toContain('const kind = applicationLabelOf(a)')
    expect(read('app/api/network-application/confirm/route.ts')).toContain('networkTeamNotice(brand, row)')
  })
})

describe('the links to it', () => {
  it('the country pages get a fourth card that opens the student form with the country', () => {
    expect(NETWORK_INVITATIONS.map(n => n.key)).toStrictEqual(['services', 'payroll-team', 'contributor', 'student'])
    expect(NETWORK_INVITATIONS[3]).toMatchObject({ label: 'Student contributors', action: 'Apply as a student' })
    expect(networkJoinHref('student', 'ethiopia')).toBe('/contributors/apply?country=ethiopia')
    // A1-2: a professional who wants to contribute applies on the contributor form too.
    expect(networkJoinHref('contributor', 'ethiopia')).toBe('/contributors/apply?kind=professional&country=ethiopia')
    expect(networkJoinHref('payroll-team', 'ethiopia')).toBe('/firms-freelancers/join?interest=payroll-team&country=ethiopia')
    // Four cards: two by two (the long button labels never wrap).
    expect(read('app/countries/[slug]/page.tsx')).toContain('<div className="grid grid-cols-1 md:grid-cols-2 gap-5">')
  })

  it('menu, footer and join form link to it on Accounting Body only', () => {
    const nav = read('components/layout/Navigation.tsx')
    expect(nav).toContain("{ label: 'Contributor Network', href: '/contributors',            description: 'Students and experts: research and write with us' }")
    expect(nav).toContain("link.href !== '/countries' && link.href !== '/contributors'")
    const footer = read('components/layout/Footer.tsx')
    // In the Services column, which only Accounting Body's footer shows.
    expect(footer.indexOf("{ label: 'Contributor Network',       href: '/contributors' }")).toBeGreaterThan(footer.indexOf("title: 'Services',"))
    expect(footer).toContain('[jobsColumn, practiceQuestionsColumn, studyColumn, servicesColumn]')
    const join = read('app/firms-freelancers/join/page.tsx')
    expect(join).toContain('const [showStudentPointer, setShowStudentPointer] = useState(false)')
    expect(join).toContain('setShowStudentPointer(!isEthioTaxBrowser(document.cookie, window.location.hostname))')
    expect(join).toContain('{showStudentPointer && (\n                  <p className="text-sm text-slate-600 mb-6">\n                    Want to research and write with us instead?')
    expect(join).toContain('<a href="/contributors/apply" className="font-semibold text-navy-800 hover:text-navy-950 underline">Apply to the Contributor Network</a>.')
  })
})
