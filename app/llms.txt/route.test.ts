import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEO-1 S3 (owner decisions D348 item 1, D350 D): /llms.txt, one file per
// brand, on a fake network.

const H = vi.hoisted(() => ({ map: new Map<string, string>() }))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (k: string) => H.map.get(k.toLowerCase()) ?? null }),
}))
const C = vi.hoisted(() => ({ articles: 2017, sets: 181, questions: 3963, courses: [7, 103] as [number, number], fail: false }))
vi.mock('@/lib/db', () => ({
  getCachedPublishedArticleCount: vi.fn(async () => C.articles),
  getQuestionSetCount: vi.fn(async () => C.sets),
  getPublishedQuestionCount: vi.fn(async () => C.questions),
}))
vi.mock('@/lib/coursesNew', () => ({
  getPublishedCoursesOrThrow: vi.fn(async () => {
    if (C.fail) throw new Error('read failed')
    const [n, lessons] = C.courses
    return Array.from({ length: n }, (_, i) => ({ lessonCount: i === 0 ? lessons : 0 }))
  }),
}))
// The mock-exam pool sizes (ME-1 S3): every subject open unless a test says otherwise.
const P = vi.hoisted(() => ({ sizes: new Map<string, number | null>() }))
vi.mock('@/lib/mock-exam-pool', () => ({
  getAbMockPoolSize: vi.fn(async (category: string) => (P.sizes.has(category) ? P.sizes.get(category) : 500)),
  getEticpaMockPoolSize: vi.fn(async () => 300),
}))

// QF-4a part 2 (D525): the qualifications come from the admin list; the built-in list unless a test says otherwise.
const Q = vi.hoisted(() => ({ extra: [] as Array<Record<string, unknown>> }))
vi.mock('@/lib/study-subjects', async () => {
  const { BUILT_IN_EXAM_BODIES } = await import('@/lib/qualification-links')
  return { getShownExamBodies: vi.fn(async () => [...BUILT_IN_EXAM_BODIES, ...Q.extra]) }
})

import { GET } from './route'
import * as db from '@/lib/db'

const ROOT = process.cwd()

async function get(view: 'ab' | 'et') {
  H.map.clear()
  if (view === 'et') H.map.set('x-et-platform', 'ethiotax')
  const res = await GET()
  return { res, text: await res.text() }
}

const links = (text: string) => Array.from(text.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)/gm)).map(m => [m[1], m[2]] as const)
const headings = (text: string) => text.split('\n').filter(l => l.startsWith('#'))

// A path is a real page when every segment matches a folder (or a [param]
// folder) and the last folder holds a page or route file.
function isRealPage(path: string): boolean {
  let dir = join(ROOT, 'app')
  for (const seg of path.split('/').filter(Boolean)) {
    if (existsSync(join(dir, seg))) { dir = join(dir, seg); continue }
    const param = readdirSync(dir).find(n => n.startsWith('[') && !n.startsWith('[['))
    if (!param) return false
    dir = join(dir, param)
  }
  return ['page.tsx', 'route.ts'].some(f => existsSync(join(dir, f)))
}

beforeEach(() => {
  C.articles = 2017; C.sets = 181; C.questions = 3963; C.courses = [7, 103]; C.fail = false
  P.sizes.clear()
  vi.mocked(db.getCachedPublishedArticleCount).mockClear()
})

// ME-1 S3: a subject still under 50 questions ("Coming soon") is left out;
// the open ones stay exactly as before. A failed pool read keeps it in.
describe('Accounting Body /llms.txt mock exams', () => {
  it('leaves out the Coming soon subjects', async () => {
    for (const slug of ['financial-market', 'business-management', 'taxation', 'economics']) P.sizes.set(slug, 0)
    P.sizes.set('audit-assurance', null)
    const { text } = await get('ab')
    const mock = links(text).filter(([, url]) => url.includes('/mock-exams/'))
    expect(mock).toEqual([
      ['Financial Accounting', 'https://accountingbody.com/mock-exams/financial-accounting'],
      ['Financial Management', 'https://accountingbody.com/mock-exams/financial-management'],
      ['Management Accounting', 'https://accountingbody.com/mock-exams/management-accounting'],
      ['Audit and Assurance', 'https://accountingbody.com/mock-exams/audit-assurance'],
    ])
    expect(text).toContain('- [Financial Accounting](https://accountingbody.com/mock-exams/financial-accounting): mock exam')
    expect(text).toContain('- [Mock exams](https://accountingbody.com/mock-exams): timed exams drawn from the question bank')
  })

  it('the EthioTax file does not read the pools', async () => {
    const pool = await import('@/lib/mock-exam-pool')
    vi.mocked(pool.getAbMockPoolSize).mockClear()
    await get('et')
    expect(pool.getAbMockPoolSize).not.toHaveBeenCalled()
  })
})

describe('Accounting Body /llms.txt', () => {
  it('plain text, never in a shared cache, varies by brand', async () => {
    const { res } = await get('ab')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600')
    expect(res.headers.get('vary')).toBe('x-et-platform')
  })

  it('exact opening: H1, summary, the live counts sentence', async () => {
    const { text } = await get('ab')
    expect(text.split('\n').slice(0, 6)).toEqual([
      '# Accounting Body',
      '',
      '> Free study notes, practice questions, mock exams and courses for accounting students preparing for ACCA, CIMA, ICAEW and AAT exams, plus accounting and finance jobs, a network of firms and freelancers, and professional help for businesses. All learning is free and needs no account.',
      '',
      "Accounting Body publishes 2,017 study articles written or reviewed by qualified accountants, 181 practice question sets with 3,963 exam-style questions and worked explanations, timed mock exams, and 7 free courses with 103 lessons. Course progress is kept in the learner's own browser.",
      '',
    ])
    expect(db.getCachedPublishedArticleCount).toHaveBeenCalledWith('ab')
  })

  it('QF-4a part 2: a qualification switched on in admin joins the summary and the study links, in the list order', async () => {
    Q.extra = [{ slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'x', fullName: 'Certified Public Accountant', pathway: [], colour: 'green', shown: true }]
    try {
      const { text } = await get('ab')
      expect(text).toContain('preparing for ACCA, CIMA, ICAEW, AAT and US CPA exams, plus')
      expect(text).toContain('- [AAT](https://accountingbody.com/study/aat): study notes for AAT students\n- [US CPA](https://accountingbody.com/study/us-cpa): study notes for US CPA students\n- [All articles]')
      const et = await get('et')
      expect(et.text).not.toContain('US CPA')
    } finally {
      Q.extra = []
    }
  })

  it('exact sections and links, all on accountingbody.com, all real public pages', async () => {
    const { text } = await get('ab')
    expect(headings(text)).toEqual(['# Accounting Body', '## Study by qualification', '## Practice questions', '## Mock exams', '## Free courses',
      '## Dictionary', '## Calculators', '## Jobs', '## Firms and freelancers', '## Get help', '## About and contact', '## Optional'])
    const paths = links(text).map(([, url]) => url)
    expect(paths).toHaveLength(38) // the consent release: + the customer's Introduction Terms; W3-4: /glossary left out (it forwards to /dictionary); A1-2: + the Contributor Network and the Membership Terms
    for (const url of paths) {
      expect(url.startsWith('https://accountingbody.com/')).toBe(true)
      const path = url.slice('https://accountingbody.com'.length)
      expect(path).not.toMatch(/^\/api\//)
      expect(isRealPage(path), path).toBe(true)
    }
    expect(paths.filter(u => u.includes('/mock-exams/'))).toHaveLength(8)
    expect(text).toContain('- [Practice questions](https://accountingbody.com/practice-questions): 181 free question sets with instant marking and explanations')
    expect(text).toContain('- [Free courses](https://accountingbody.com/free-courses): 7 structured courses, 103 lessons, no registration')
    // EthioTax-owned pages are in EthioTax's file only.
    // (The customer's Introduction Terms are a document of both sites, not an EthioTax service page.)
    expect(text).not.toMatch(/ethiotax\.com|\/faq\)|\/how-it-works\)|\/get-help\/(?!introduction-terms\))|eticpa/i)
    expect(text).toContain('- [Introduction terms](https://accountingbody.com/get-help/introduction-terms): the terms for customers who ask to be introduced to a professional')
    expect(text.split('\n').length).toBeLessThanOrEqual(120)
    expect(text.endsWith('\n')).toBe(true)
  })

  it('failed count reads: the sentences keep no number', async () => {
    C.articles = 0; C.sets = 0; C.questions = 0; C.fail = true
    const { res, text } = await get('ab')
    expect(res.status).toBe(200)
    expect(text.split('\n')[4]).toBe("Accounting Body publishes study articles written or reviewed by qualified accountants, practice question sets with exam-style questions and worked explanations, timed mock exams, and free courses. Course progress is kept in the learner's own browser.")
    expect(text).toContain('- [Practice questions](https://accountingbody.com/practice-questions): free question sets with instant marking and explanations')
    expect(text).toContain('- [Free courses](https://accountingbody.com/free-courses): structured courses, no registration')
    expect(text).not.toMatch(/\b0 /)
  })
})

describe('EthioTax /llms.txt', () => {
  it('its own file: EthioTax pages only, on ethiotax.com, no database read', async () => {
    const { res, text } = await get('et')
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(text.split('\n').slice(0, 3)).toEqual([
      '# EthioTax',
      '',
      '> Introductions to independent accountants, tax advisers and auditors for the Ethiopian community; payroll, Employer of Record and company formation in Ethiopia delivered by us; and free ETICPA study notes and mock exams. All learning is free and needs no account.',
    ])
    expect(headings(text)).toEqual(['# EthioTax', '## Services', '## ETICPA study', '## Firms and freelancers', '## About', '## Optional'])
    const all = links(text)
    expect(all.map(([name]) => name)).toEqual(['Get help', 'Tax filing and compliance', 'Accounting and bookkeeping', 'Business consulting', 'Payroll services',
      'Company formation', 'Audit and assurance', 'Financial planning and advisory', 'How it works', 'ETICPA', 'ATQ Level 1', 'ATQ Level 2', 'CPA',
      'Mock exams', 'Firms and freelancers', 'Apply to join', 'About EthioTax', 'FAQ', 'Terms'])
    for (const [, url] of all) {
      expect(url.startsWith('https://ethiotax.com/')).toBe(true)
      expect(isRealPage(url.slice('https://ethiotax.com'.length)), url).toBe(true)
    }
    expect(text).not.toContain('accountingbody.com')
    expect(db.getCachedPublishedArticleCount).not.toHaveBeenCalled()
    expect(text.split('\n').length).toBeLessThanOrEqual(120)
  })
})

describe('the route is listed as a public segment', () => {
  it('llms.txt is in PUBLIC_PAGE_SEGMENTS', async () => {
    const { PUBLIC_PAGE_SEGMENTS } = await import('@/lib/sentry-browser-privacy')
    expect(PUBLIC_PAGE_SEGMENTS).toContain('llms.txt')
  })
})
