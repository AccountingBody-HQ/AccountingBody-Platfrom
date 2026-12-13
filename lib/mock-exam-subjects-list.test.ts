import { renderToStaticMarkup } from 'react-dom/server'
import React, { type ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

// S-1d-2 (D442, D450): the mock-exam subjects follow the admin Subjects list:
// every SHOWN subject with "Has a mock exam" ticked, in the list's order, under
// its name. Day one (today's list) gives exactly today's eight. A new subject
// is "Coming soon" until its bank reaches 50 questions, like today.

const P = vi.hoisted(() => ({ sizes: new Map<string, number | null>(), list: null as unknown[] | null }))
vi.mock('@/lib/mock-exam-pool', () => ({
  getAbMockPoolSize: vi.fn(async (category: string) => (P.sizes.has(category) ? P.sizes.get(category) : 500)),
  getEticpaMockPoolSize: vi.fn(async () => 300),
}))
vi.mock('@/lib/subjects', async () => {
  const { BUILT_IN_SUBJECTS } = await import('@/lib/subjects-rules')
  return { readSubjects: async () => (P.list ?? [...BUILT_IN_SUBJECTS]) }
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

import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import {
  DEFAULT_MOCK_EXAM_ICON, MOCK_EXAM_SUBJECTS, findMockExamSubject, getMockExamSubjectStates, getOpenMockExamSubjects,
  mockExamSubjectsOf, readMockExamSubjects,
} from './mock-exam-subjects'
import { planFrom } from './content-studio/plan'
import HubPage from '@/app/mock-exams/page'
import SubjectPage from '@/app/mock-exams/[category]/page'

const TODAY: Subject[] = [...BUILT_IN_SUBJECTS]
function added(slug: string, name: string, extra: Partial<Subject> = {}): Subject {
  return { slug, kind: 'subject', name, description: 'An added subject.', sortOrder: 12, shown: true, hasMockExam: true, aiRules: '', market: '', fullName: '', pathway: [], colour: '', ...extra }
}
const IPSAS = added('public-sector-accounting', 'Public Sector Accounting')
const WITH_NEW: Subject[] = [
  ...TODAY,
  IPSAS,
  added('hidden-ticked', 'Hidden Ticked', { shown: false, sortOrder: 13 }),
  added('not-ticked', 'Not Ticked', { hasMockExam: false, sortOrder: 14 }),
  { ...added('cipfa', 'CIPFA', { sortOrder: 5 }), kind: 'exam-body' },
]

const hubHtml = async () => renderToStaticMarkup((await HubPage({})) as ReactElement)
const subjectHtml = async (category: string) =>
  renderToStaticMarkup((await SubjectPage({ params: Promise.resolve({ category }) })) as ReactElement)

beforeEach(() => {
  P.sizes.clear()
  P.list = null
})

describe('day one: today\'s list gives today\'s eight (S-1d-2)', () => {
  it('the same subjects, order, titles, icons and categories as the built-in list', async () => {
    expect(mockExamSubjectsOf(TODAY)).toEqual(MOCK_EXAM_SUBJECTS)
    expect(await readMockExamSubjects()).toEqual(MOCK_EXAM_SUBJECTS)
    expect((await getMockExamSubjectStates()).map(s => s.subject)).toEqual(MOCK_EXAM_SUBJECTS)
  })
})

describe('the list decides (S-1d-2)', () => {
  it('a shown, ticked added subject follows today\'s eight with the default icon; hidden, unticked and exam-body rows never appear', () => {
    const list = mockExamSubjectsOf(WITH_NEW)
    expect(list.slice(0, 8)).toEqual(MOCK_EXAM_SUBJECTS)
    expect(list.slice(8)).toEqual([{ slug: 'public-sector-accounting', title: 'Public Sector Accounting', icon: DEFAULT_MOCK_EXAM_ICON, category: 'public-sector-accounting' }])
  })

  it('a built-in subject untick removes it; a renamed one keeps its icon under its new name', async () => {
    P.list = TODAY.map(s => s.slug === 'economics' ? { ...s, hasMockExam: false } : s.slug === 'taxation' ? { ...s, name: 'Taxation' } : s)
    const list = await readMockExamSubjects()
    expect(list.map(s => s.slug)).not.toContain('economics')
    expect(list.find(s => s.slug === 'taxation')).toEqual({ slug: 'taxation', title: 'Taxation', icon: 'cash', category: 'taxation' })
    expect(await findMockExamSubject('economics')).toBeUndefined()
  })

  it('a new subject under 50 questions is "Coming soon" on the hub and its own page, and left out of the open list', async () => {
    P.list = WITH_NEW
    P.sizes.set('public-sector-accounting', 0)
    const hub = await hubHtml()
    expect(hub).toContain('data-coming-soon="public-sector-accounting"')
    expect(hub).not.toContain('href="/mock-exams/public-sector-accounting"')
    expect(hub).toContain('Public Sector Accounting')
    for (const slug of ['hidden-ticked', 'not-ticked', 'cipfa']) expect(hub).not.toContain(slug)
    expect((await getOpenMockExamSubjects()).map(s => s.slug)).not.toContain('public-sector-accounting')
    const page = await subjectHtml('public-sector-accounting')
    expect(page).toContain('Public Sector Accounting')
    await expect(subjectHtml('hidden-ticked')).rejects.toThrow('NEXT_REDIRECT /mock-exams')
  })

  it('opens at 50 questions like today\'s subjects', async () => {
    P.list = WITH_NEW
    P.sizes.set('public-sector-accounting', 50)
    expect(await hubHtml()).toContain('href="/mock-exams/public-sector-accounting"')
    expect((await getOpenMockExamSubjects()).map(s => s.slug)).toContain('public-sector-accounting')
  })

  it('the Content Studio plan counts a new subject\'s empty bank like today\'s', () => {
    const subjects = mockExamSubjectsOf(WITH_NEW)
    const sizes = subjects.map(s => (s.slug === 'public-sector-accounting' ? 3 : 500))
    const notes = [{ content_id: 'AB-ART-09001', title: 'IPSAS 1', category: 'public-sector-accounting', category_title: 'Public Sector Accounting', eticpa_level: null, eticpa_module: null, created_at: '2026-12-01', slug: 'ipsas-1' }]
    const plan = planFrom(notes as never, [], sizes, subjects)
    expect(plan.subjects).toEqual([{ slug: 'public-sector-accounting', title: 'Public Sector Accounting', poolSize: 3, notesWithoutSet: 1 }])
    expect(plan.queue1.map(r => r.contentId)).toEqual(['AB-ART-09001'])
  })
})
