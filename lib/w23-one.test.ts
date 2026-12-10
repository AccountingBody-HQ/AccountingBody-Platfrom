import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), useSearchParams: () => new URLSearchParams() }))

// W2-3 (D467): the recruitment pages' hand-built heroes are the shared
// PageHeader (PAGE STANDARD, D460) with the same words; small grey text is
// slate-500 (contrast).

import FindWorkClient from '@/app/jobs/find-work/FindWorkClient'
import HireTalentClient from '@/app/jobs/hire-talent/HireTalentClient'
import { PageHeader } from '@/components/page/PageHeader'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const count = (s: string, sub: string) => s.split(sub).length - 1
const FILES = [
  'app/jobs/find-work/FindWorkClient.tsx',
  'app/jobs/hire-talent/HireTalentClient.tsx',
  'app/jobs/how-it-works/page.tsx',
  'app/jobs/ethiopian-professionals/page.tsx',
]

describe('every recruitment page uses ONE shared header', () => {
  for (const f of FILES) {
    it(f, () => {
      const src = read(f)
      expect(count(src, '<PageHeader')).toBe(1)
      expect(src).toContain("import { PageHeader } from '@/components/page/PageHeader'")
      expect(src).not.toContain('<h1')
      expect(src).not.toContain('{/* HERO */}')
      expect(src).not.toContain('text-slate-400')
      expect(src).toContain("crumbs={[{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/jobs' }, { label: '")
    })
  }
})

describe('the same words in the header', () => {
  const cases: Array<[string, React.FC<{ isEthioTax: boolean }>, string, string, string]> = [
    ['Find Work', FindWorkClient, 'Register as a Candidate',
      'Register with us and we will match you to suitable accounting and finance roles. We advocate for you — you never deal with employers directly. Every profile is reviewed personally by our team.',
      'Register with EthioTax and we will match you to permanent and contract roles with employers who value Ethiopian-origin finance professionals. Every profile is reviewed personally.'],
    ['Hire Talent', HireTalentClient, 'Tell us your hiring need',
      'Complete this brief and we will search our vetted candidate pool. We present you with shortlisted professionals — you only meet candidates we recommend. We will send you a Fee Agreement Letter before any search begins.',
      'Tell us the role you need to fill. We search our vetted pool of Ethiopian-origin finance professionals and present you with the right candidates. We will send you a Fee Agreement Letter before any search begins.'],
  ]
  for (const [crumb, Comp, title, abIntro, etIntro] of cases) {
    for (const isEthioTax of [false, true]) {
      it(`${crumb} — ${isEthioTax ? 'EthioTax' : 'Accounting Body'}`, () => {
        const out = renderToStaticMarkup(React.createElement(Comp, { isEthioTax }))
        const band = out.slice(0, out.indexOf('</section>'))
        expect(count(out, '<h1')).toBe(1)
        expect(band).toContain(`style="background:${isEthioTax ? '#1A4731' : '#0C1A3D'}"`)
        expect(band).toContain(`<span aria-current="page">${crumb}</span>`)
        expect(band).toContain(`${isEthioTax ? 'EthioTax' : 'Accounting Body'} Recruitment</span>`)
        expect(band).toContain(`${title}</h1>`)
        expect(band).toContain(isEthioTax ? etIntro : abIntro)
      })
    }
  }
  it('How It Works keeps its title and intro', () => {
    const src = read('app/jobs/how-it-works/page.tsx')
    expect(src).toContain('title="A fully managed recruitment service"')
    expect(src).toContain('intro="We sit in the middle of every placement. Candidates never deal with employers directly, and employers only meet candidates we have selected. Here is exactly how the process works."')
    expect(src).toContain("{ label: 'How It Works' }")
  })
  it('Ethiopian Professionals: hub header, the same sentence on two lines, the same two buttons', () => {
    const src = read('app/jobs/ethiopian-professionals/page.tsx')
    expect(src).toContain('kind="hub"')
    expect(src).toContain('title="You are qualified."')
    expect(src).toContain('accent="You should be working in finance."')
    expect(src).toContain('intro="Thousands of Ethiopian-origin professionals hold ACCA, CIMA, ETICPA, or CPA qualifications and are working in roles that do not reflect their training. We exist to change that."')
    expect(src).toContain("actions={[{ label: 'Register as a Candidate', href: '/jobs/find-work' }, { label: 'How It Works', href: '/jobs/how-it-works' }]}")
    expect(src).toContain("if (!isEthioTax) redirect('/jobs')")
  })
  it('every hub header keeps its two buttons the same width (owner, 10 Dec 19:34 and 19:41)', () => {
    const actions = [{ label: 'A', href: '/a' }, { label: 'Longer label B', href: '/b' }]
    const out = renderToStaticMarkup(React.createElement(PageHeader, { kind: 'hub', title: 'T', actions }))
    expect(out).toContain('<div class="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:max-w-md">')
    expect(count(out, 'class="justify-center inline-flex items-center h-11')).toBe(2)
    expect(out).not.toContain('flex flex-wrap gap-3')
  })
})
