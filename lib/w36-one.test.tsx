import { describe, it, expect, vi } from 'vitest'
import React, { type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// W3-6 (D577): the ETICPA pages on EthioTax — one module template and one data
// list, live mock-exam counts instead of typed numbers, empty modules shown as
// empty, the brand once in every title, the PAGE STANDARD header.
;(globalThis as unknown as { React: typeof React }).React = React
vi.mock('next/headers', () => ({ headers: async () => new Map([['x-et-platform', 'ethiotax']]) }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') }, notFound: () => { throw new Error('404') } }))
const state = { articles: 0, pool: 437 as number | null }
vi.mock('@/lib/db', () => ({
  getETICPAModuleArticles: vi.fn(async () => Array.from({ length: state.articles }, (_, i) => ({ id: `a${i}`, title: `Note ${i}`, slug: `n${i}`, excerpt: null, read_time: 5 }))),
}))
vi.mock('@/lib/coursesNew', () => ({ getCourseBySlug: vi.fn(async () => null) }))
vi.mock('@/lib/mock-exam-pool', () => ({ getEticpaMockPoolSize: vi.fn(async () => state.pool) }))

import { ETICPA_MODULES, findEticpaModule, readyModulesPhrase } from '@/lib/eticpa-modules'
import { ETICPA_MOCK_MODULES } from '@/lib/mock-exam-subjects'
import EticpaModulePage from '@/components/eticpa/ModulePage'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const MOCK_LAYOUTS = ETICPA_MOCK_MODULES.map(m => `app/study/eticpa/atq/${m.level}/${m.module}/mock-exam/layout.tsx`)

async function html(slug: string): Promise<string> {
  const el = (await EticpaModulePage({ slug })) as ReactElement
  return renderToStaticMarkup(el).replace(/<!-- -->/g, '')
}

describe('W3-6 data list', () => {
  it('holds the nine modules: five with a course and a mock exam, four still without notes', () => {
    expect(ETICPA_MODULES).toHaveLength(9)
    const full = ETICPA_MODULES.filter(m => m.kind !== 'empty')
    expect(full.map(m => `${m.level}/${m.slug}`)).toEqual(ETICPA_MOCK_MODULES.map(m => `${m.level}/${m.module}`))
    for (const m of full) expect(m.courseSlug, m.slug).toMatch(/^eticpa-atq-/)
    for (const m of ETICPA_MODULES.filter(x => x.kind === 'empty')) {
      expect(m.topics, m.slug).toHaveLength(5) // the page says "Five core topics"
      expect(m.courseSlug, m.slug).toBeUndefined()
    }
    for (const m of ETICPA_MODULES.filter(x => x.kind === 'l1')) expect(m.pathTail && m.mockFootnote, m.slug).toBeTruthy()
  })

  it('every module address is still served by a thin page that keeps the brand check', () => {
    for (const m of ETICPA_MODULES) {
      const f = `app/study/eticpa/atq/${m.level}/${m.slug}/page.tsx`
      expect(existsSync(join(process.cwd(), f)), f).toBe(true)
      const src = read(f)
      expect(src, f).toContain(`<EticpaModulePage slug="${m.slug}" />`)
      expect(src, f).toContain("if (!isEthioTax) redirect('/study')")
      expect(src, f).toContain('export const revalidate = 3600')
    }
  })

  it('names the ready modules of a level as one phrase', () => {
    expect(readyModulesPhrase('level-1')).toBe('Introduction to Accounting and Cost Accounting')
    expect(readyModulesPhrase('level-2')).toBe('Financial Accounting, Management Accounting and Assurance, Controls & Ethics')
    expect(() => findEticpaModule('nope')).toThrow()
  })
})

describe('W3-6 no typed numbers, no removed claims, brand once', () => {
  const files = [
    'app/study/eticpa/page.tsx', 'components/eticpa/ModulePage.tsx', 'lib/eticpa-modules.ts',
    ...ETICPA_MODULES.map(m => `app/study/eticpa/atq/${m.level}/${m.slug}/page.tsx`), ...MOCK_LAYOUTS,
  ]
  it('no "3000" and no typed pool size anywhere in the ETICPA pages', () => {
    for (const f of files) {
      const src = read(f)
      expect(src, f).not.toMatch(/3000|totalQuestions|questions: \d+|pool of \d+/)
    }
  })

  it('the hub no longer makes the removed claims', () => {
    const src = read('app/study/eticpa/page.tsx')
    for (const t of ['opens every door', 'Recognised by all Ethiopian regulators', 'Valued by diaspora employers worldwide', 'approximately 13 papers', 'must hold', 'employers and regulators demand']) {
      expect(src, t).not.toContain(t)
    }
    expect(src).toContain('getOpenEticpaModuleCount()')
  })

  it('the brand once in every title', () => {
    // The root template ("%s | EthioTax") reaches the hub layout's title only: the hub layout sets a plain
    // title, so pages below it show their own title as written (the mock exam titles keep "EthioTax ETICPA").
    expect(read('app/study/eticpa/layout.tsx')).toContain("  title: 'ETICPA Study Notes | CPA & ATQ Qualification',\n")
    for (const f of MOCK_LAYOUTS) expect(read(f), f).toMatch(/ {2}title: '[^']+ Mock Exam \| EthioTax ETICPA',\n/)
  })
})

describe('W3-6 rendered module pages', () => {
  it('a module with a mock exam shows the live pool size and no typed number', async () => {
    state.articles = 2
    state.pool = 437
    for (const slug of ['management-accounting', 'introduction-to-accounting']) {
      const h = await html(slug)
      expect(h, slug).toContain('Mock exam: 437 questions')
      expect(h, slug).toContain('>437 questions</span>')
      expect(h, slug).not.toContain('3000')
      expect(h, slug).toContain('href="#mock-exam"')
    }
  })

  it('an unknown pool size says so, never a number', async () => {
    state.pool = null
    const h = await html('financial-accounting')
    expect(h).toContain('>Questions from the live bank</span>')
    expect(h).not.toMatch(/\d+ questions</)
  })

  it('an empty module has no button to its empty notes and shows the standard empty state', async () => {
    state.articles = 0
    const h = await html('business-skills')
    expect(h).not.toContain('href="#study-notes"')
    expect(h).toContain('href="#topics"')
    expect(h).toContain('Notes for this module are being written')
    expect(h).toContain('the Level 1 notes for Introduction to Accounting and Cost Accounting are ready to study.')
    expect(h).toContain('Mock exam later')
    expect(h).not.toContain('Study notes coming soon')
    expect(h).not.toContain('built for exam success')
  })

  it('an empty module that gains notes shows the notes button again', async () => {
    state.articles = 3
    const h = await html('ethiopian-taxation')
    expect(h).toContain('href="#study-notes"')
    expect(h).toContain('3 study notes')
  })

  it('every module page has one h1 (the standard header) and the module name in it', async () => {
    state.articles = 0
    for (const m of ETICPA_MODULES) {
      const h = await html(m.slug)
      expect(h.match(/<h1[ >]/g), m.slug).toHaveLength(1)
      expect(h, m.slug).toContain(`>${m.title.replace(/&/g, '&amp;')}</h1>`)
    }
  })
})
