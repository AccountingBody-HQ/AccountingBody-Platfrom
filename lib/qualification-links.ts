// The qualifications every public place names, from the admin list (QF-4a
// part 2, D525/D526: one switch in the admin Subjects screen and the whole
// platform follows). Pure and client-safe: the server reads the list
// (getShownExamBodies in lib/study-subjects.ts) and passes the rows here.
// Rules, the same everywhere:
//   - the order is the list's order (the admin Subjects screen sets it);
//   - Accounting Body shows every shown exam body of the list;
//   - EthioTax shows ETICPA first (its own qualification, not in the list),
//     then the list without ICAEW, as the study hub always has;
//   - menu and footer show at most QUALIFICATION_LINK_MAX qualifications;
//     the study hub lists every one;
//   - today's four keep their menu words; a qualification added in admin
//     gets words built from its own row (pathway, full name, description).
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'

/** The fields of a subjects-list row that the public places use. */
export type QualificationRow = Pick<Subject, 'slug' | 'name' | 'description' | 'fullName' | 'pathway'>

export interface Qualification {
  slug:        string
  name:        string
  description: string
  fullName:    string
  pathway:     readonly string[]
}

/** The built-in exam bodies (the list's fallback), in their order: the menu's rows before the list is read. */
export const BUILT_IN_EXAM_BODIES: readonly Subject[] = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body')

/** Only the public fields of the rows (never the admin-only ones, such as the AI rules), for client components. */
export function publicQualificationRows(rows: readonly QualificationRow[]): QualificationRow[] {
  return rows.map(r => ({ slug: r.slug, name: r.name, description: r.description, fullName: r.fullName, pathway: [...r.pathway] }))
}

/** EthioTax's own qualification: its pages live at /study/eticpa (not in the admin list). */
export const ETICPA_QUALIFICATION: Qualification = {
  slug: 'eticpa',
  name: 'ETICPA',
  description: "Ethiopia's national accountancy body — CPA and ATQ qualifications for finance professionals.",
  fullName: 'Institute of Certified Public Accountants of Ethiopia',
  pathway: [],
}

/** Menu and footer show at most this many qualifications (the study hub shows all). */
export const QUALIFICATION_LINK_MAX = 6

/** The qualifications a brand shows, in the list's order. */
export function brandQualifications(isEthioTax: boolean, rows: readonly QualificationRow[]): Qualification[] {
  const list = rows.map(r => ({ slug: r.slug, name: r.name, description: r.description, fullName: r.fullName, pathway: r.pathway }))
  return isEthioTax ? [ETICPA_QUALIFICATION, ...list.filter(q => q.slug !== 'icaew')] : list
}

/** "A", "A and B", "A, B and C" — names joined the way the site writes them. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// Today's menu words, kept exactly (labels and descriptions).
const MENU_LABEL: Record<string, string> = { icaew: 'ICAEW / ACA', eticpa: 'ETICPA / CPA' }
const MENU_DESCRIPTION: Record<string, string> = {
  acca:   'All 13 ACCA papers covered',
  cima:   'Certificate to Strategic level',
  aat:    'Level 2, 3 and 4 coverage',
  icaew:  'ACA qualification pathway',
  eticpa: "Ethiopia's national CPA qualification",
}
// The "Popular" badge stays where it is today: ACCA on Accounting Body, ETICPA on EthioTax.
const POPULAR = { ab: 'acca', et: 'eticpa' } as const

/** A qualification's short line: today's words, else its pathway ("First to Last"), full name or description. */
export function qualificationLine(q: Qualification): string {
  const fixed = MENU_DESCRIPTION[q.slug]
  if (fixed) return fixed
  const stages = q.pathway.filter(s => s.trim() !== '')
  if (stages.length >= 2) return `${stages[0]} to ${stages[stages.length - 1]}`
  return q.fullName || q.description
}

/** The name as the menu and footer write it ("ICAEW / ACA", "ETICPA / CPA"). */
export function qualificationLabel(q: Pick<Qualification, 'slug' | 'name'>): string {
  return MENU_LABEL[q.slug] ?? q.name
}

export interface QualificationMenuLink {
  label:       string
  href:        string
  badge?:      string
  description: string
  noTranslate: true
}

/** Study › By Qualification in the main menu. */
export function qualificationMenuLinks(isEthioTax: boolean, quals: readonly Qualification[]): QualificationMenuLink[] {
  const popular = isEthioTax ? POPULAR.et : POPULAR.ab
  return quals.slice(0, QUALIFICATION_LINK_MAX).map(q => ({
    label: qualificationLabel(q),
    href: `/study/${q.slug}`,
    ...(q.slug === popular ? { badge: 'Popular' } : {}),
    description: qualificationLine(q),
    noTranslate: true,
  }))
}

/** The Study menu's feature card: the first qualification of the list. */
export function qualificationFeature(quals: readonly Qualification[]): { label: string; href: string; description: string } | null {
  const q = quals[0]
  if (!q) return null
  return {
    label: `${q.name} Study Hub`,
    href: `/study/${q.slug}`,
    description: `Free ${q.name} study notes, practice questions and mock exams, all in one place.`,
  }
}

export interface QualificationFooterLink {
  label: string
  href:  string
  abbr:  string
}

/** The footer's Study column links (after "All Qualifications"). */
export function qualificationFooterLinks(quals: readonly Qualification[]): QualificationFooterLink[] {
  return quals.slice(0, QUALIFICATION_LINK_MAX).map(q => {
    const fixed = MENU_LABEL[q.slug]
    return fixed
      ? { label: fixed, href: `/study/${q.slug}`, abbr: fixed }
      : { label: `${q.name} Study Hub`, href: `/study/${q.slug}`, abbr: q.name }
  })
}
