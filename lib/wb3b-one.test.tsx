// WB-3b (the follow-up round to WB-3; owner approval D923): five sentences follow the introduction model, and the
// footer lines that no visitor saw are gone. The footer is checked as it is RENDERED, on both brands (L830).
import { describe, it, expect, vi } from 'vitest'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { NETWORK_INVITATIONS, readNetworkInvite, networkInviteLine } from '@/lib/network-invite'

;(globalThis as unknown as { React: typeof React }).React = React
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/components/PersonCheck', () => ({ default: () => null }))

const read = (f: string) => readFileSync(f, 'utf8')

describe('WB-3b the five sentences', () => {
  it('Freelancing Pathways promises no contact and no review', () => {
    const fp = read('app/freelancing-pathways/FreelancingPathwaysClient.tsx')
    expect(fp).toContain('>Register your interest. We read every registration and may contact you. No commitment required.</p>')
    expect(fp).toContain('Your registration of interest is complete only once you do.</p>') // WB-3c
    for (const old of ['our team will be in touch', 'will not be reviewed until you do']) expect(fp, old).not.toContain(old)
  })
  it('the EthioTax home heading names both kinds of help', () => {
    const home = read('app/page.tsx')
    expect(home).toContain('<h2 className="section-title">Find a professional, or use our own services</h2>')
    expect(home).not.toContain('Find the right professional')
  })
  it('the Contact answer about errors is an aim', () => {
    const page = read('app/contact/page.tsx')
    expect(page).toContain('We take accuracy very seriously and aim to correct errors promptly.')
    expect(page).not.toContain('will correct any errors')
  })
  it('the first invitation card is named after the people it is for; its key is unchanged', () => {
    expect(NETWORK_INVITATIONS[0]).toMatchObject({ key: 'services', label: 'Accountants and advisers', action: 'Apply to join the network' })
    expect(read('lib/network-invite.ts')).not.toContain('Local professional services')
    const invite = readNetworkInvite('?interest=services&country=ireland')
    expect(invite).toEqual({ label: 'Accountants and advisers', country: 'Ireland' })
    expect(networkInviteLine(invite)).toBe('Joining: Accountants and advisers (Ireland). ')
  })
})

describe('WB-3b the footer, as rendered', () => {
  const titles = (html: string) => Array.from(html.matchAll(/<h3 class="text-xs font-semibold text-white\/70 uppercase tracking-widest mb-4">([^<]*)<\/h3>/g)).map((m) => m[1])
  it('each brand shows its four columns, and none of the removed lines was ever among them', async () => {
    const { Footer } = await import('@/components/layout/Footer')
    const F = Footer as unknown as React.FC<Record<string, unknown>>
    const ab = renderToStaticMarkup(createElement(F, { isEthioTax: false }))
    const et = renderToStaticMarkup(createElement(F, { isEthioTax: true }))
    expect(titles(ab)).toEqual(['Jobs', 'Practice Questions', 'Study', 'Services'])
    expect(titles(et)).toEqual(['Jobs', 'Get Help', 'Study &amp; Practice', 'About EthioTax'])
    for (const html of [ab, et]) for (const gone of ['Find an Accountant', 'Join Our Network', 'CPD Resources', 'List Your Firm', '>Professionals<']) expect(html, gone).not.toContain(gone)
    expect(ab).toContain('href="/get-help"')
    expect(et).toContain('>Ask for an Introduction<')
  })
  it('the source holds no unused Accounting Body half of the Get Help column', () => {
    const ft = read('components/layout/Footer.tsx')
    for (const gone of ["title: 'Professionals',", 'Find an Accountant', 'CPD Resources']) expect(ft, gone).not.toContain(gone)
    expect(ft).toContain("  const professionalsColumn: FooterColumn = {\n    title: 'Get Help',")
    expect(ft).toContain('{(isEthioTax ? [jobsColumn, professionalsColumn, studyColumn, companyColumn] : [jobsColumn, practiceQuestionsColumn, studyColumn, servicesColumn]).map(column => (')
  })
})
