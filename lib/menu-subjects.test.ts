// S-1e (D442, D443, D456): the main menu's Study › By Subject links follow the
// subjects list. Day one: today's nine links plus Cryptocurrency and Tools and
// Templates (both on the study hub with published notes; owner call D456).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const S = vi.hoisted(() => ({ list: null as unknown[] | null, counts: {} as Record<string, number>, asked: [] as string[][] }))
vi.mock('@/lib/subjects', async () => {
  const { BUILT_IN_SUBJECTS } = await import('@/lib/subjects-rules')
  return { readSubjects: async () => (S.list ?? [...BUILT_IN_SUBJECTS]) }
})
vi.mock('@/lib/db', () => ({
  getCategoryCounts: async (cats: string[]) => {
    S.asked.push([...cats])
    return Object.fromEntries(cats.map(c => [c, S.counts[c] ?? 0]))
  },
}))

import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import { MENU_ALL_SUBJECTS, MENU_SUBJECT_MAX, getMenuSubjectLinks, menuSubjectLinks } from './menu-subjects'

const OLD_MENU = [
  { label: 'Financial Accounting', href: '/study/financial-accounting' },
  { label: 'Financial Management', href: '/study/financial-management' },
  { label: 'Management Accounting', href: '/study/management-accounting' },
  { label: 'Financial Market', href: '/study/financial-market' },
  { label: 'Business Management', href: '/study/business-management' },
  { label: 'Audit and Assurance', href: '/study/audit-assurance' },
  { label: 'Tax', href: '/study/taxation' },
  { label: 'Economics', href: '/study/economics' },
  { label: 'Mock Exams', href: '/study/mock-exams' },
]
const NEW_TWO = [
  { label: 'Cryptocurrency', href: '/study/cryptocurrency' },
  { label: 'Tools and Templates', href: '/study/tools-templates' },
]
const DAY_ONE = [...OLD_MENU.slice(0, 8), ...NEW_TWO, OLD_MENU[8]]
const LIVE_COUNTS = { cryptocurrency: 7, 'tools-templates': 2 }

function added(slug: string, name: string, sortOrder: number, extra: Partial<Subject> = {}): Subject {
  return { slug, kind: 'subject', name, description: 'x', sortOrder, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '', ...extra }
}

beforeEach(() => {
  S.list = null
  S.counts = { ...LIVE_COUNTS }
  S.asked = []
})

describe('day one (S-1e)', () => {
  it('today\'s list gives the old nine links with Cryptocurrency and Tools and Templates before Mock Exams; counts are asked for those two only', async () => {
    expect(await getMenuSubjectLinks()).toEqual(DAY_ONE)
    expect(S.asked).toEqual([['cryptocurrency', 'tools-templates']])
  })

  it('a subject outside the old eight with no published note stays out (e.g. a count read that failed and gave 0)', async () => {
    S.counts = { cryptocurrency: 7 }
    expect(await getMenuSubjectLinks()).toEqual([...OLD_MENU.slice(0, 8), NEW_TWO[0], OLD_MENU[8]])
  })

  it('the old static list in Navigation.tsx (the fallback) is unchanged', () => {
    const nav = readFileSync(path.join(process.cwd(), 'components/layout/Navigation.tsx'), 'utf8')
    const group = nav.split("title: 'By Subject',")[1].split('],')[0]
    const links = Array.from(group.matchAll(/\{ label: '([^']+)',\s+href: '([^']+)' \}/g), m => ({ label: m[1], href: m[2] }))
    expect(links).toEqual(OLD_MENU)
  })
})

describe('the list decides (S-1e)', () => {
  it('an added subject joins after today\'s eight once it has a published note; Mock Exams stays last', async () => {
    S.list = [...BUILT_IN_SUBJECTS, added('public-sector-accounting', 'Public Sector Accounting', 12), added('forensic-accounting', 'Forensic Accounting', 13)]
    S.counts = { ...LIVE_COUNTS, 'public-sector-accounting': 3 }
    const links = await getMenuSubjectLinks()
    expect(links.slice(0, 10)).toEqual(DAY_ONE.slice(0, 10))
    expect(links.slice(10)).toEqual([{ label: 'Public Sector Accounting', href: '/study/public-sector-accounting' }, OLD_MENU[8]])
    expect(S.asked).toEqual([['cryptocurrency', 'tools-templates', 'public-sector-accounting', 'forensic-accounting']])
  })

  it('hidden rows and exam bodies stay out; a renamed subject shows its new name', () => {
    const list = BUILT_IN_SUBJECTS.map(s => s.slug === 'economics' ? { ...s, shown: false } : s.slug === 'taxation' ? { ...s, name: 'Taxation' } : s)
    const links = menuSubjectLinks([...list, { ...added('cipfa', 'CIPFA', 5), kind: 'exam-body' }, added('hidden-one', 'Hidden One', 14, { shown: false })], { cipfa: 9, 'hidden-one': 9 })
    expect(links.map(l => l.href)).not.toContain('/study/economics')
    expect(links.map(l => l.href)).not.toContain('/study/cipfa')
    expect(links.map(l => l.href)).not.toContain('/study/hidden-one')
    expect(links.find(l => l.href === '/study/taxation')?.label).toBe('Taxation')
  })

  it('at most 12 subject links: beyond that the 12th is "All subjects" (the study hub)', () => {
    const extra = Array.from({ length: 6 }, (_, i) => added(`extra-${i + 1}`, `Extra ${i + 1}`, 20 + i))
    const counts = Object.fromEntries(extra.map(s => [s.slug, 1]))
    const links = menuSubjectLinks([...BUILT_IN_SUBJECTS, ...extra], { ...LIVE_COUNTS, ...counts })
    expect(MENU_SUBJECT_MAX).toBe(12)
    expect(links).toHaveLength(13)
    expect(links[10]).toEqual({ label: 'Extra 1', href: '/study/extra-1' })
    expect(links[11]).toEqual(MENU_ALL_SUBJECTS)
    expect(links[12]).toEqual(OLD_MENU[8])
    expect(menuSubjectLinks([...BUILT_IN_SUBJECTS, ...extra.slice(0, 2)], { ...LIVE_COUNTS, ...counts })).toHaveLength(13)
    expect(menuSubjectLinks([...BUILT_IN_SUBJECTS, ...extra.slice(0, 2)], { ...LIVE_COUNTS, ...counts })).not.toContainEqual(MENU_ALL_SUBJECTS)
  })

  it('a hidden Mock Exams row leaves the menu', () => {
    const links = menuSubjectLinks(BUILT_IN_SUBJECTS.map(s => s.slug === 'mock-exams' ? { ...s, shown: false } : s), {})
    expect(links).toEqual(OLD_MENU.slice(0, 8))
  })

  it('the menu gets the links from the server wrapper and keeps the Mock Exams address rule by address', () => {
    const wrapper = readFileSync(path.join(process.cwd(), 'components/layout/NavigationWrapper.tsx'), 'utf8')
    // QF-4a part 2: read together with the qualifications of the admin list.
    // SC-3 (D709): the wrapper also reads the published scholarships (Study › Scholarships).
    expect(wrapper).toContain('const [studySubjectLinks, examBodies, scholarships] = await Promise.all([getMenuSubjectLinks(), getShownExamBodies(), readPublishedScholarships()])')
    expect(wrapper).toContain('studySubjectLinks={studySubjectLinks}')
    const nav = readFileSync(path.join(process.cwd(), 'components/layout/Navigation.tsx'), 'utf8')
    expect(nav).toContain("links: (studySubjectLinks ?? group.links).map(link =>\n                  link.href === '/study/mock-exams'")
  })
})
