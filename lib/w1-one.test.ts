import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import React, { type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

// W1-1 (D462): Wave 1, first group — the practice questions and mock exams
// pages on the PAGE STANDARD (D460): the shared header on all five pages,
// the shared empty state on the two lists that can be empty, one h1 on the
// mock exam subject page (the band title is not a heading there, so the
// shared exam card — ETICPA too — stays untouched), the tab titles carry the
// brand once, and the 404 page gains "Study notes" (D461).

const brand = vi.hoisted(() => ({ ethiotax: false }))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (n: string) => (n === 'x-et-platform' && brand.ethiotax ? 'ethiotax' : null) }),
}))

import { PageHeader } from '@/components/page/PageHeader'
import NotFound from '@/app/not-found'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const html = (el: ReactElement) => renderToStaticMarkup(el)
const count = (s: string, sub: string) => s.split(sub).length - 1

beforeEach(() => { brand.ethiotax = false })

describe('PageHeader titleTag', () => {
  it('is an h1 by default and a plain paragraph when the page body holds the h1', () => {
    const h1 = html(React.createElement(PageHeader, { kind: 'detail', title: 'Financial Accounting' }))
    expect(count(h1, '<h1')).toBe(1)
    const p = html(React.createElement(PageHeader, { kind: 'detail', title: 'Financial Accounting', titleTag: 'p' }))
    expect(p).not.toContain('<h1')
    expect(p).toContain('<p class="font-display text-white')
    expect(p).toContain('Financial Accounting')
  })
})

describe('the five pages use the shared header (D460, D462)', () => {
  const PAGES: [string, string][] = [
    ['app/practice-questions/page.tsx', 'kind="hub"'],
    ['app/practice-questions/[slug]/page.tsx', 'kind="detail"'],
    ['app/practice-questions/[slug]/explained/[explainer]/page.tsx', 'kind="detail"'],
    ['app/mock-exams/page.tsx', 'kind="hub"'],
    ['app/mock-exams/[category]/page.tsx', 'kind="detail"'],
  ]
  for (const [file, kind] of PAGES) {
    it(`${file}: one PageHeader (${kind}), no hand-built hero or h1`, () => {
      const src = read(file)
      expect(count(src, '<PageHeader')).toBe(1)
      expect(src).toContain(kind)
      expect(src).not.toContain('<h1')
      expect(src).not.toContain('{/* HERO */}')
      expect(src).not.toContain('text-slate-400')
    })
  }

  it('approved words (D462)', () => {
    const hub = read('app/practice-questions/page.tsx')
    expect(hub).toContain("{ label: 'Browse question sets', href: '#practice-content' }")
    expect(hub).toContain('title="No question sets found"')
    expect(hub).toContain('text="Try another letter, a different search word or fewer filters."')
    expect(hub).toContain('linksLabel="Or try"')
    const set = read('app/practice-questions/[slug]/page.tsx')
    expect(set).toContain("'A fresh random set every session', 'Free, no sign-up']")
    expect(set).toContain('intro={post.excerpt || undefined}')
    const mx = read('app/mock-exams/page.tsx')
    expect(mx).toContain("actions={[{ label: 'Choose your subject', href: '#subjects' }, { label: 'Practice Questions', href: `/practice-questions${withQual}` }]}")
    expect(mx).toContain('<section id="subjects"')
    expect(mx).toContain('title="No exam subjects yet"')
    expect(mx).toContain('text="Mock exams open subject by subject as their question banks grow. Practise with the question sets in the meantime."')
    const cat = read('app/mock-exams/[category]/page.tsx')
    expect(cat).toContain('titleTag="p"')
    expect(cat).toContain('eyebrow={qual ? `Mock Exam · for ${qual.name}` : \'Mock Exam\'}')
  })

  it('the mock exam card keeps the one h1 in every phase (MockExamClient unchanged)', () => {
    const client = read('components/course/MockExamClient.tsx')
    expect(client).toContain('<h1 className="font-display text-2xl md:text-3xl text-navy-950 mb-3">{moduleName} Mock Exam</h1>')
    expect(client).toContain('<h1 className="sr-only">{moduleName} Mock Exam</h1>')
  })

  it('tab titles carry the brand once (PAGE STANDARD rule 9)', () => {
    expect(read('app/practice-questions/[slug]/page.tsx')).not.toMatch(/\$\{name\} Practice Questions/)
    expect(read('app/practice-questions/[slug]/explained/[explainer]/page.tsx')).toContain('title:       `${found.explainer.title} | Practice Questions`,')
  })
})

describe('404 quick links (D461)', () => {
  it('seven links, the last "Study notes" → /study, one main button', async () => {
    const out = html(await NotFound())
    for (const l of ['ACCA', 'CIMA', 'ICAEW', 'AAT', 'Practice Questions', 'Get Help', 'Study notes']) expect(out).toContain(`>${l}</a>`)
    expect(out).toContain('href="/study"')
    expect(count(out, 'Go to homepage')).toBe(1)
    expect(out).not.toContain('Browse study notes')
  })
})
