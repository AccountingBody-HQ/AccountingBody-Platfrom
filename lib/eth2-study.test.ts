// ET-H2 (D597): on /study/<slug> every A-Z letter link also names the top of the list, so the
// chosen letter opens at the list (#notes on a qualification, #letters on a subject) instead
// of the top of the page; the page's canonical address carries no anchor.
import { describe, it, expect, vi, beforeAll } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

;(globalThis as { React?: typeof React }).React = React

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: false, name: 'Accounting Body' }) }))
vi.mock('@/lib/subjects', async () => ({ readSubjects: async () => (await import('@/lib/subjects-rules')).BUILT_IN_SUBJECTS }))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getArticlesByCategory: async () => ['Accruals', 'Bank reconciliations', 'Cash flow'].map((t, i) => ({
    id: `n${i}`, title: t, slug: `note-${i}`, excerpt: 'A study note.', read_time: 5, published_at: null,
  })),
}))

let page: typeof import('@/app/study/[category]/page')
beforeAll(async () => { page = await import('@/app/study/[category]/page') })

async function html(category: string, letter?: string): Promise<string> {
  const el = await page.default({ params: Promise.resolve({ category }), searchParams: Promise.resolve(letter ? { letter } : {}) })
  return renderToStaticMarkup(el as ReactElement)
}
const letterLinks = (s: string) => Array.from(s.matchAll(/<a [^>]*translate="no" href="([^"]+)">[A-Z#]<\/a>/g), m => m[1])

describe('ET-H2 A-Z letters open at the list', () => {
  it('a qualification: every letter link ends with #notes and that anchor exists', async () => {
    const s = await html('acca', 'B')
    const links = letterLinks(s)
    expect(links.length).toBeGreaterThanOrEqual(6) // three letters, top and bottom bars
    for (const l of links) expect(l, l).toMatch(/^\/study\/acca(\?letter=[A-Z])?#notes$/)
    expect(links).toContain('/study/acca#notes')
    expect(links).toContain('/study/acca?letter=B#notes')
    expect(s).toContain('<div id="notes" class="scroll-mt-16')
  })

  it('a subject: every letter link ends with #letters and the top letter bar carries that id', async () => {
    const s = await html('financial-accounting')
    const links = letterLinks(s)
    expect(links.length).toBeGreaterThanOrEqual(6)
    for (const l of links) expect(l, l).toMatch(/^\/study\/financial-accounting(\?letter=[A-Z])?#letters$/)
    expect(s).toContain('<nav id="letters" aria-label="Letters, top" class="scroll-mt-16 sticky top-16')
  })

  it('the canonical address carries no anchor', async () => {
    const md = await page.generateMetadata({ params: Promise.resolve({ category: 'acca' }), searchParams: Promise.resolve({ letter: 'B' }) })
    expect(String(md.alternates?.canonical)).not.toContain('#')
    expect(String(md.alternates?.canonical)).toContain('letter=B')
  })
})
