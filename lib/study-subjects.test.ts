// S-1b (D442, D443): what the public study pages list from the subjects list.
// Today's 15 rows give exactly today's lists; a hidden row is left out; a row
// added in the admin screen is listed only once it has a published note.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_SUBJECTS, type Subject } from './subjects-rules'

const state = vi.hoisted(() => ({
  rows: [] as Subject[],
  categoryCounts: {} as Record<string, number>,
  examBodyCounts: {} as Record<string, number>,
  countCalls: [] as string[][],
  examBodyCalls: [] as string[][],
}))

vi.mock('@/lib/subjects', () => ({ readSubjects: async () => state.rows }))
vi.mock('@/lib/db', () => ({
  getCategoryCounts: async (cats: string[]) => {
    state.countCalls.push([...cats])
    return Object.fromEntries(cats.map(c => [c, state.categoryCounts[c] ?? 0]))
  },
  getExamBodyCounts: async (bodies: string[]) => {
    state.examBodyCalls.push([...bodies])
    return Object.fromEntries(bodies.map(b => [b, state.examBodyCounts[b] ?? 0]))
  },
}))

import { findSubject, getStudyLists, isBuiltInSubject } from './study-subjects'
import { hubExamBodyText, studyStyle, DEFAULT_STUDY_STYLE } from './study-styles'

const NEW_SUBJECT: Subject = { slug: 'forensic-accounting', kind: 'subject', name: 'Forensic Accounting', description: 'Fraud.', sortOrder: 12, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '' }
const NEW_BODY: Subject = { slug: 'cipfa', kind: 'exam-body', name: 'CIPFA', description: 'Public finance.', sortOrder: 5, shown: true, hasMockExam: false, aiRules: '', market: 'uk-international', fullName: '', pathway: [], colour: '' }
const TEN = ['financial-accounting', 'financial-management', 'management-accounting', 'financial-market', 'business-management',
  'audit-assurance', 'taxation', 'economics', 'cryptocurrency', 'tools-templates']

beforeEach(() => {
  state.rows = [...BUILT_IN_SUBJECTS]
  state.categoryCounts = {}
  state.examBodyCounts = {}
  state.countCalls = []
  state.examBodyCalls = []
})

describe('getStudyLists (S-1b)', () => {
  it('today\'s rows give today\'s lists, in the hub\'s order, counting the same ten subjects as before', async () => {
    const lists = await getStudyLists()
    expect(lists.subjects.map(s => s.slug)).toEqual([...TEN.slice(0, 8), 'mock-exams', 'cryptocurrency', 'tools-templates'])
    expect(lists.examBodies.map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    // The same ten addresses, in the same order, as getCategoryCounts read before S-1b (the same cache keys).
    expect(state.countCalls).toEqual([TEN])
    expect(state.examBodyCalls).toEqual([])
  })

  it('keeps a built-in row with no published note (its page says "Articles coming soon", as before)', async () => {
    state.categoryCounts = { taxation: 0 }
    expect((await getStudyLists()).subjects.map(s => s.slug)).toContain('taxation')
  })

  it('leaves out a hidden row, built in or new', async () => {
    state.rows = state.rows.map(s => (s.slug === 'cryptocurrency' || s.slug === 'aat' ? { ...s, shown: false } : s))
    const lists = await getStudyLists()
    expect(lists.subjects.map(s => s.slug)).not.toContain('cryptocurrency')
    expect(lists.examBodies.map(s => s.slug)).toEqual(['acca', 'cima', 'icaew'])
    expect(state.countCalls[0]).not.toContain('cryptocurrency')
  })

  it('lists a new subject only once it has a published note, in its place in the order', async () => {
    state.rows = [...state.rows, { ...NEW_SUBJECT, sortOrder: 2 }]
    expect((await getStudyLists()).subjects.map(s => s.slug)).not.toContain('forensic-accounting')
    state.rows = [...BUILT_IN_SUBJECTS, { ...NEW_SUBJECT, sortOrder: 2 }].sort((a, b) => (a.kind === b.kind ? a.sortOrder - b.sortOrder : a.kind === 'subject' ? -1 : 1))
    state.categoryCounts = { 'forensic-accounting': 1 }
    const slugs = (await getStudyLists()).subjects.map(s => s.slug)
    // Order 2 is shared with Financial Management: a tie goes by name.
    expect(slugs.slice(0, 3)).toEqual(['financial-accounting', 'financial-management', 'forensic-accounting'])
  })

  it('lists a new exam body only once a published note carries it (and counts only new exam bodies)', async () => {
    state.rows = [...state.rows, NEW_BODY]
    expect((await getStudyLists()).examBodies.map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    expect(state.examBodyCalls).toEqual([['cipfa']])
    state.examBodyCounts = { cipfa: 3 }
    expect((await getStudyLists()).examBodies.map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat', 'cipfa'])
  })

  it('a renamed row shows its new name; its address never changes', async () => {
    state.rows = state.rows.map(s => (s.slug === 'taxation' ? { ...s, name: 'Tax and VAT' } : s))
    expect((await getStudyLists()).subjects.find(s => s.slug === 'taxation')?.name).toBe('Tax and VAT')
  })
})

describe('findSubject and isBuiltInSubject', () => {
  it('finds a row by its address in any case, hidden or not; nothing for an unknown address', async () => {
    state.rows = state.rows.map(s => (s.slug === 'aat' ? { ...s, shown: false } : s))
    expect((await findSubject('ACCA'))?.name).toBe('ACCA')
    expect((await findSubject('aat'))?.shown).toBe(false)
    expect(await findSubject('ifrs-updates')).toBeNull()
  })

  it('knows exactly today\'s 15 rows', () => {
    expect(BUILT_IN_SUBJECTS.every(s => isBuiltInSubject(s.slug) && isBuiltInSubject(s.slug.toUpperCase()))).toBe(true)
    expect(isBuiltInSubject('forensic-accounting')).toBe(false)
    expect(isBuiltInSubject('eticpa')).toBe(false)
  })
})

describe('the study pages\' look (lib/study-styles.ts)', () => {
  it('keeps today\'s exam-body colours and hub card text; a new row gets the navy look and its own description', () => {
    expect(studyStyle('ACCA')).toEqual({ accent: 'bg-[#004B8D]', badgeBg: 'bg-blue-50', badgeText: 'text-[#004B8D]' })
    expect(studyStyle('icaew').accent).toBe('bg-[#8B0000]')
    expect(studyStyle('taxation')).toEqual(DEFAULT_STUDY_STYLE)
    expect(studyStyle('cipfa')).toEqual(DEFAULT_STUDY_STYLE)
    expect(hubExamBodyText('cima', 'x').highlights).toHaveLength(4)
    expect(hubExamBodyText('cipfa', 'Public finance.')).toEqual({ description: 'Public finance.', highlights: [] })
  })
})
