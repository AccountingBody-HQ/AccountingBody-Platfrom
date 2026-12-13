// lib/mock-exam-subjects.ts — the Accounting Body mock-exam subjects, used by
// the /mock-exams hub, each subject page, the practice-questions filter, the
// pages sitemap and /llms.txt, and the five live ETICPA mock-exam modules
// counted on /study.
//
// S-1d-2 (D442, D450): the subjects come from the admin Subjects list: every
// SHOWN subject with "Has a mock exam" ticked, in the list's order, under its
// name (readMockExamSubjects). MOCK_EXAM_SUBJECTS is what today's list gives
// (a test keeps the two the same) and stays the built-in fallback through
// readSubjects. A subject without an icon of its own gets the hub's default.
//
// A subject is open when its question pool (lib/mock-exam-pool.ts) holds at
// least MOCK_EXAM_OPEN_MIN questions; otherwise it is shown as "Coming soon"
// and left out of the sitemap and llms.txt. When the pool cannot be read,
// the subject is treated as open, as it was before this list existed, so a
// database problem never hides a working exam.
import { getAbMockPoolSize, getEticpaMockPoolSize } from '@/lib/mock-exam-pool'
import { readSubjects } from '@/lib/subjects'
import { sortSubjects, type Subject } from '@/lib/subjects-rules'
import { pickQualification, practiceQualifications, type PracticeQualification } from '@/lib/practice-list'

export const MOCK_EXAM_OPEN_MIN = 50

export interface MockExamSubject {
  /** The address part: /mock-exams/<slug>. */
  slug: string
  title: string
  /** Key of the subject's icon on the hub. */
  icon: string
  /** The article category whose question sets make up the pool. */
  category: string
}

// In the hub's order.
export const MOCK_EXAM_SUBJECTS: readonly MockExamSubject[] = [
  { slug: 'financial-accounting',  title: 'Financial Accounting',  icon: 'ledger',       category: 'financial-accounting' },
  { slug: 'financial-management',  title: 'Financial Management',  icon: 'trend-up',     category: 'financial-management' },
  { slug: 'management-accounting', title: 'Management Accounting', icon: 'bar-chart',    category: 'management-accounting' },
  { slug: 'financial-market',      title: 'Financial Market',      icon: 'trend-down',   category: 'financial-market' },
  { slug: 'business-management',   title: 'Business Management',   icon: 'briefcase',    category: 'business-management' },
  { slug: 'audit-assurance',       title: 'Audit and Assurance',   icon: 'shield-check', category: 'audit-assurance' },
  { slug: 'taxation',              title: 'Tax',                   icon: 'cash',         category: 'taxation' },
  { slug: 'economics',             title: 'Economics',             icon: 'presentation', category: 'economics' },
]

/** The hub icon of each of today's subjects; any other subject gets the hub's default icon. */
const ICON_OF: Readonly<Record<string, string>> = Object.fromEntries(MOCK_EXAM_SUBJECTS.map(s => [s.slug, s.icon]))
export const DEFAULT_MOCK_EXAM_ICON = 'book'

/** The mock-exam subjects of a subjects list: shown subjects with a mock exam, in list order, under their names. */
export function mockExamSubjectsOf(subjects: readonly Subject[]): MockExamSubject[] {
  return sortSubjects(subjects)
    .filter(s => s.kind === 'subject' && s.shown && s.hasMockExam)
    .map(s => ({ slug: s.slug, title: s.name, icon: ICON_OF[s.slug] ?? DEFAULT_MOCK_EXAM_ICON, category: s.slug }))
}

/** Today's mock-exam subjects from the admin Subjects list (cached; the built-in list when it cannot be read). */
export async function readMockExamSubjects(): Promise<MockExamSubject[]> {
  return mockExamSubjectsOf(await readSubjects())
}

export async function findMockExamSubject(slug: string): Promise<MockExamSubject | undefined> {
  return (await readMockExamSubjects()).find(s => s.slug === slug)
}

/** Open unless the pool was read and holds fewer than 50 questions. */
export function isOpenPool(size: number | null): boolean {
  return size === null || size >= MOCK_EXAM_OPEN_MIN
}

/** Open for everyone, or (QF-2b) for one market: counted on the sets that suit it. */
export async function isMockExamSubjectOpen(subject: MockExamSubject, market?: string): Promise<boolean> {
  return isOpenPool(await getAbMockPoolSize(subject.category, market))
}

/** Every subject with whether it is open, in the hub's order. */
export async function getMockExamSubjectStates(market?: string): Promise<{ subject: MockExamSubject; open: boolean }[]> {
  const subjects = await readMockExamSubjects()
  const sizes = await Promise.all(subjects.map(s => getAbMockPoolSize(s.category, market)))
  return subjects.map((subject, i) => ({ subject, open: isOpenPool(sizes[i]) }))
}

// QF-2b (D542): the qualification chosen in an address (?qualification=<slug>):
// only a SHOWN qualification of the admin list with a market (the same rule as
// the Practice Questions filter, lib/practice-list.ts); anything else = none.
export async function readQualificationChoices(): Promise<PracticeQualification[]> {
  return practiceQualifications(sortSubjects(await readSubjects()))
}

export async function pickQualificationFromList(raw: unknown): Promise<PracticeQualification | undefined> {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  return pickQualification(await readQualificationChoices(), raw)
}

export async function getOpenMockExamSubjects(): Promise<MockExamSubject[]> {
  return (await getMockExamSubjectStates()).filter(s => s.open).map(s => s.subject)
}

// The live ETICPA mock-exam modules (app/study/mock-exams lists them with
// their pages); /study counts the open ones.
export const ETICPA_MOCK_MODULES: readonly { level: string; module: string }[] = [
  { level: 'level-1', module: 'introduction-to-accounting' },
  { level: 'level-1', module: 'cost-accounting' },
  { level: 'level-2', module: 'financial-accounting' },
  { level: 'level-2', module: 'management-accounting' },
  { level: 'level-2', module: 'assurance-controls-ethics' },
]

export async function getOpenEticpaModuleCount(): Promise<number> {
  const sizes = await Promise.all(ETICPA_MOCK_MODULES.map(m => getEticpaMockPoolSize(m.level, m.module)))
  return sizes.filter(isOpenPool).length
}
