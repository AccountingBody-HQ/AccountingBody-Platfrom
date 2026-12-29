// ET-H2 (D596, D597): the EthioTax hero card is the same card as the Accounting Body one
// ("Practice Questions and Study Notes": pills to /study/<slug>, button to /study); the gold
// hero line has room for the tails of j, g, p; no old gold rgba(212,160,23,...) on the home page.
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'

;(globalThis as unknown as { React: typeof React }).React = React

const ROWS = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body')
const state = vi.hoisted(() => ({ brand: '' }))
vi.mock('next/headers', () => ({ headers: async () => new Map([['x-et-platform', state.brand]]) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {} }) }))
vi.mock('@/lib/jobs', () => ({ getCachedBrowsableJobsCount: async () => 1200 }))
vi.mock('@/lib/featured-articles', () => ({
  HOME_LATEST_COUNT: 8,
  getHomeLatestFront: async () => ({ news: true, items: [{ id: 'a1', title: 'A lead story', slug: 'a-lead-story', category: 'taxation', category_title: 'Tax', read_time: 5, published_at: '2026-12-16T09:00:00Z' }] }),
}))
vi.mock('@/lib/study-subjects', async orig => ({ ...(await orig() as object), getShownExamBodies: async () => ROWS }))

async function home(brand: '' | 'ethiotax'): Promise<string> {
  state.brand = brand
  const { default: HomePage } = await import('@/app/page')
  return renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }) as React.ReactElement)
}
const count = (s: string, needle: string) => s.split(needle).length - 1
// the hero card: from its label to its button
function card(html: string): string {
  const a = html.indexOf('>Practice Questions and Study Notes</p>')
  expect(a).toBeGreaterThan(-1)
  return html.slice(a, html.indexOf('Start studying and practising free →</a>', a) + 40)
}

describe('ET-H2 the EthioTax hero card and hero line', () => {
  it('the EthioTax hero card is the Accounting Body card: same label, heading, text and button', async () => {
    const et = card(await home('ethiotax'))
    const ab = card(await home(''))
    const strip = (s: string) => s.replace(/<ul[\s\S]*?<\/ul>/, '<ul/>')
    // CT1: only the gold of the words differs; the plain gold cannot be read on EthioTax's lighter ground.
    expect(et.split('color:#efc85d').length - 1).toBe(1)
    expect(strip(et).replaceAll('color:#efc85d', 'color:#C9982A')).toBe(strip(ab))
    expect(et).toContain('>Exam-standard questions</h2>')
    expect(et).toContain('No account needed.</p>')
    expect(et).toContain('href="/study">Start studying and practising free →</a>')
  })

  it('the EthioTax pills lead to each qualification page, ETICPA included', async () => {
    const et = card(await home('ethiotax'))
    for (const slug of ['eticpa', 'acca', 'cima', 'aat']) expect(et, slug).toContain(`href="/study/${slug}"`)
    expect(et).not.toContain('practice-questions?qualification=')
    const html = await home('ethiotax')
    expect(html).not.toContain('>Exam Practice</p>')
    expect(html).not.toContain('leading-snug">Exam-standard questions — free to start</h2>') // the hero card's old heading (the practice section keeps its own)
  })

  it('the gold hero line has room below it (the "j" is not cut) and the layout is unchanged', async () => {
    const html = await home('ethiotax')
    expect(count(html, 'display:block;padding-bottom:0.14em;margin-bottom:-0.14em">Accounting &amp; finance jobs.</span>')).toBe(1)
  })

  it('no old gold rgba(212,160,23,...) is left on the home page', () => {
    const src = readFileSync(join(process.cwd(), 'app/page.tsx'), 'utf8')
    expect(src).not.toContain('212,160,23')
    expect(src).not.toContain('212, 160, 23')
  })
})
