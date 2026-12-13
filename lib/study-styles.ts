import type { BadgeColour } from '@/lib/subjects-rules'

// The look of the study pages that the subjects table does not hold (S-1b).
// QF-1 (D523): an exam body's colours follow its badge colour in the admin
// Subjects screen; today's four keep exactly their colours (the palette's
// blue, sky, teal and red are their classes).
// Moved unchanged from app/study/page.tsx (hub cards) and
// app/study/[category]/page.tsx (badge colours). Names and descriptions come
// from the subjects list; a row added in the admin Subjects screen gets the
// default look.

export interface StudyStyle {
  accent:    string
  badgeBg:   string
  badgeText: string
}

/** The site's navy look: every subject, and any exam body without its own colours. */
export const DEFAULT_STUDY_STYLE: StudyStyle = { accent: 'bg-navy-950', badgeBg: 'bg-navy-50', badgeText: 'text-navy-700' }

const EXAM_BODY_STYLES: Record<string, StudyStyle> = {
  acca:  { accent: 'bg-[#004B8D]', badgeBg: 'bg-blue-50', badgeText: 'text-[#004B8D]' },
  cima:  { accent: 'bg-[#0081C6]', badgeBg: 'bg-sky-50',  badgeText: 'text-[#0369a1]' },
  aat:   { accent: 'bg-[#00857A]', badgeBg: 'bg-teal-50', badgeText: 'text-teal-700'  },
  icaew: { accent: 'bg-[#8B0000]', badgeBg: 'bg-red-50',  badgeText: 'text-red-800'   },
}

/** The badge colours an exam body can take in the admin Subjects screen. */
export const BADGE_COLOUR_STYLES: Record<BadgeColour, StudyStyle> = {
  blue:   EXAM_BODY_STYLES.acca,
  sky:    EXAM_BODY_STYLES.cima,
  teal:   EXAM_BODY_STYLES.aat,
  red:    EXAM_BODY_STYLES.icaew,
  green:  { accent: 'bg-emerald-700', badgeBg: 'bg-emerald-50', badgeText: 'text-emerald-800' },
  purple: { accent: 'bg-violet-700',  badgeBg: 'bg-violet-50',  badgeText: 'text-violet-800'  },
  amber:  { accent: 'bg-amber-600',   badgeBg: 'bg-amber-50',   badgeText: 'text-amber-800'   },
}

/**
 * An address's colours. `colour` is the row's badge colour from the subjects
 * list ('' = the navy look); without a row (the list's built-in fallback has
 * the same colours), today's four keep their own and anything else is navy.
 */
export function studyStyle(slug: string, colour?: BadgeColour | ''): StudyStyle {
  if (colour !== undefined) return colour === '' ? DEFAULT_STUDY_STYLE : BADGE_COLOUR_STYLES[colour]
  return EXAM_BODY_STYLES[slug.toLowerCase()] ?? DEFAULT_STUDY_STYLE
}

/**
 * The study hub's own card text for today's four exam bodies (a fuller line
 * than the subject page's description, and four highlights). An exam body
 * added in the admin screen shows its description and no highlights.
 */
const HUB_EXAM_BODY_TEXT: Record<string, { description: string; highlights: string[] }> = {
  acca:  { description: 'All 13 papers from Applied Knowledge through Strategic Professional.', highlights: ['Applied Knowledge', 'Applied Skills', 'Strategic Professional', 'Ethics module'] },
  cima:  { description: 'Operational, Management, and Strategic levels plus Case Study prep.',  highlights: ['Operational level', 'Management level', 'Strategic level', 'Case Study prep'] },
  icaew: { description: 'ACA qualification — Certificate, Professional, and Advanced levels.',  highlights: ['Certificate level', 'Professional level', 'Advanced level', 'Case Study'] },
  aat:   { description: 'Level 2 Foundation through Level 4 Professional Diploma.',             highlights: ['Level 2 Foundation', 'Level 3 Advanced', 'Level 4 Professional', 'Synoptic prep'] },
}

export function hubExamBodyText(slug: string, description: string): { description: string; highlights: string[] } {
  return HUB_EXAM_BODY_TEXT[slug.toLowerCase()] ?? { description, highlights: [] }
}
