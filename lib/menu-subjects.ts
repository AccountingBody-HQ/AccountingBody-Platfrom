// The main menu's Study › By Subject links follow the subjects list (S-1e,
// D442, D443). Server only (the menu itself is a client component and gets
// these links from components/layout/NavigationWrapper.tsx). Rules:
//   - the eight subjects the menu always held keep their place, under their
//     names in the list;
//   - every other shown subject joins after them, in list order, once it has a
//     published study note, so the menu never links to an empty page: today
//     Cryptocurrency and Tools and Templates (on the study hub, left out of the
//     menu until S-1e — owner call 9 Dec, D456), and any subject added in the
//     admin Subjects screen;
//   - a hidden subject is left out; Mock Exams stays last while it is shown;
//   - at most MENU_SUBJECT_MAX subject links; beyond that the last link is
//     "All subjects" (the study hub lists every subject);
//   - when the list cannot be read, the built-in list is used (same rules).
import { getCategoryCounts } from '@/lib/db'
import { readSubjects } from '@/lib/subjects'
import { sortSubjects, type Subject } from '@/lib/subjects-rules'

export interface MenuLink { label: string; href: string }

/** The menu subjects before S-1e: always listed while shown. */
export const MENU_BUILT_IN: readonly string[] = [
  'financial-accounting', 'financial-management', 'management-accounting', 'financial-market',
  'business-management', 'audit-assurance', 'taxation', 'economics',
]
export const MENU_SUBJECT_MAX = 12
export const MENU_ALL_SUBJECTS: MenuLink = { label: 'All subjects', href: '/study' }

const MENU_ROWS = new Set(MENU_BUILT_IN)
const MOCK_EXAMS_SLUG = 'mock-exams'

/** A shown subject (not Mock Exams) outside the eight: listed once it has a published note. */
function isCounted(s: Subject): boolean {
  return s.kind === 'subject' && s.shown && s.slug !== MOCK_EXAMS_SLUG && !MENU_ROWS.has(s.slug)
}

/** The subjects whose published notes decide whether they are listed. */
export function countedMenuCandidates(subjects: readonly Subject[]): string[] {
  return sortSubjects(subjects).filter(isCounted).map(s => s.slug)
}

/** Pure: the By Subject links from the list and the published-note counts of the counted subjects. */
export function menuSubjectLinks(subjects: readonly Subject[], counts: Readonly<Record<string, number>>): MenuLink[] {
  const rows = sortSubjects(subjects).filter(s => s.kind === 'subject' && s.shown)
  const listed = rows.filter(s => MENU_ROWS.has(s.slug) || (isCounted(s) && (counts[s.slug] ?? 0) > 0))
  const links = listed.map(s => ({ label: s.name, href: `/study/${s.slug}` }))
  const capped = links.length > MENU_SUBJECT_MAX ? [...links.slice(0, MENU_SUBJECT_MAX - 1), MENU_ALL_SUBJECTS] : links
  const mock = rows.find(s => s.slug === MOCK_EXAMS_SLUG)
  return mock ? [...capped, { label: mock.name, href: `/study/${MOCK_EXAMS_SLUG}` }] : capped
}

/** The By Subject links for the menu. Never throws: an unreadable list gives today's menu, a failed count leaves that added subject out. */
export async function getMenuSubjectLinks(): Promise<MenuLink[]> {
  const subjects = await readSubjects()
  const counted = countedMenuCandidates(subjects)
  const counts = counted.length > 0 ? await getCategoryCounts(counted) : {}
  return menuSubjectLinks(subjects, counts)
}
