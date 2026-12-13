import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import React, { type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

// QF-2b (D542): the "Qualification" filter on /mock-exams. A known qualification
// counts and draws only the sets that suit its market; anything else = all.

const P = vi.hoisted(() => ({ sizes: new Map<string, number>(), calls: [] as string[] }))
vi.mock('@/lib/mock-exam-pool', () => ({
  getAbMockPoolSize: vi.fn(async (category: string, market?: string) => {
    P.calls.push(`${category}|${market ?? ''}`)
    const key = `${category}|${market ?? ''}`
    return P.sizes.has(key) ? P.sizes.get(key) : 500
  }),
  getEticpaMockPoolSize: vi.fn(async () => 300),
}))
vi.mock('@/lib/subjects', async () => {
  const { BUILT_IN_SUBJECTS } = await import('@/lib/subjects-rules')
  return { readSubjects: async () => [...BUILT_IN_SUBJECTS] }
})
vi.mock('next/headers', () => ({
  headers: async () => ({ get: () => null }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }),
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => { throw new Error(`NEXT_REDIRECT ${to}`) }),
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

import { pickQualificationFromList, readQualificationChoices } from './mock-exam-subjects'
import HubPage from '@/app/mock-exams/page'
import SubjectPage from '@/app/mock-exams/[category]/page'

const ROOT = process.cwd()
const hub = async (qualification?: string) =>
  renderToStaticMarkup((await HubPage({ searchParams: Promise.resolve({ qualification }) })) as ReactElement)
const subject = async (category: string, qualification?: string) =>
  renderToStaticMarkup((await SubjectPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({ qualification }) })) as ReactElement)

beforeEach(() => { P.sizes.clear(); P.calls.length = 0 })

describe('the qualification of an address', () => {
  it('only a shown qualification of the list (any case, trimmed); anything else is none', async () => {
    expect((await readQualificationChoices()).map(q => q.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    expect((await pickQualificationFromList(' ACCA '))?.market).toBe('uk-international')
    for (const raw of ['', '  ', 'nope', 'us-cpa', undefined, null, ['acca'], 3]) expect(await pickQualificationFromList(raw)).toBeUndefined()
  })
})

describe('the hub', () => {
  it('shows the Qualification row; "All qualifications" is chosen and the subject links carry nothing', async () => {
    const html = await hub()
    expect(html).toContain('>Qualification</p>')
    expect(html).toContain('aria-current="true" class="px-3 py-1.5 rounded-lg text-sm transition-colors bg-navy-950 text-white font-semibold" href="/mock-exams#subjects">All qualifications</a>')
    expect(html).toContain('href="/mock-exams?qualification=acca#subjects"')
    expect(html).toContain('href="/mock-exams/financial-accounting"')
    expect(html).not.toContain('· for ')
    expect(P.calls.every(c => c.endsWith('|'))).toBe(true)
  })
  it('a chosen qualification is marked, counts on its market, and is kept in the subject and Practice Questions links', async () => {
    P.sizes.set('audit-assurance|uk-international', 10)
    const html = await hub('acca')
    expect(html).toContain('By Subject · for ACCA</p>')
    expect(html).toContain('aria-current="true" class="px-3 py-1.5 rounded-lg text-sm transition-colors bg-navy-950 text-white font-semibold" href="/mock-exams?qualification=acca#subjects">ACCA</a>')
    expect(html).toContain('href="/mock-exams/financial-accounting?qualification=acca"')
    expect(html).toContain('data-coming-soon="audit-assurance"')
    expect(html).toContain('href="/practice-questions?qualification=acca"')
    expect(P.calls.every(c => c.endsWith('|uk-international'))).toBe(true)
  })
  it('an unknown qualification is ignored', async () => {
    const html = await hub('nope')
    expect(html).not.toContain('qualification=nope')
    expect(html).toContain('href="/mock-exams/financial-accounting"')
  })
})

describe('the subject page', () => {
  it('keeps the qualification: eyebrow, way back, open state and the exam request', async () => {
    const html = await subject('financial-accounting', 'cima')
    expect(html).toContain('Mock Exam · for CIMA')
    expect(html).toContain('href="/mock-exams?qualification=cima"')
    expect(P.calls).toEqual(['financial-accounting|uk-international'])
    P.sizes.set('taxation|uk-international', 0)
    expect(await subject('taxation', 'cima')).toContain('This mock exam is not open yet.')
  })
  it('without one, as before', async () => {
    const html = await subject('financial-accounting')
    expect(html).not.toContain('· for ')
    expect(html).toContain('href="/mock-exams"')
    expect(P.calls).toEqual(['financial-accounting|'])
  })
})

describe('source', () => {
  it('the exam screen sends the qualification to the Accounting Body exam API only; Back keeps its words', () => {
    const client = readFileSync(join(ROOT, 'components/course/MockExamClient.tsx'), 'utf8')
    expect(client).toContain('`${apiPath}?category=${module}&count=50${qualification ? `&qualification=${encodeURIComponent(qualification)}` : \'\'}`')
    expect(client).toContain('`${apiPath}?level=${level}&module=${module}&count=50`')
    expect(client.match(/backHref\.startsWith\("\/mock-exams"\)/g) ?? []).toHaveLength(2)
  })
  it('the API picks the qualification from the list before reading the pool', () => {
    const route = readFileSync(join(ROOT, 'app/api/mock-exam/route.ts'), 'utf8')
    expect(route).toContain("await pickQualificationFromList(req.nextUrl.searchParams.get('qualification'))")
    expect(route).toContain('getAbMockPool(category, qualification?.market)')
  })
  it('Practice Questions: "Clear filters" also shows when only a qualification is chosen', () => {
    const page = readFileSync(join(ROOT, 'app/practice-questions/page.tsx'), 'utf8')
    expect(page).toContain('{(letter || search || difficulty || category || qual) && (')
  })
})
