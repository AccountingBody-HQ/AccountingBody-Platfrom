// The Content Studio's tools, in the owner's order (D1051): the ONE list behind the tool row that is shown
// on the Studio and on each course tool's page (D1048). The first six are the Studio's own tabs; the course
// tools keep their own pages and addresses and are reached by a link. A later tool is ONE line here.
import { WORDING } from '@/lib/content-studio/wording'

/** The Studio's own tabs, in order. */
export const STUDIO_TABS = ['plan', 'make', 'notes', 'explain', 'video', 'social'] as const
export type StudioTab = (typeof STUDIO_TABS)[number]
export type StudioToolId = StudioTab | 'course-planner' | 'course-factory' | 'news-desk'

export type StudioTool = { id: StudioToolId; label: string; href: string; tab: StudioTab | null }

/** The tab a `?tool=` value names: one of the six, or the first. Anything else (a list, a number, another word) is the first. */
export function studioTabOf(value: unknown): StudioTab {
  return typeof value === 'string' && (STUDIO_TABS as readonly string[]).indexOf(value) >= 0 ? (value as StudioTab) : STUDIO_TABS[0]
}

export type TabMark = 'work' | 'message' | 'both'

/** The mark of ONE part that is not on screen: it holds unsaved work, it has said something nobody has seen, or both (ML1: work no longer hides a message). */
export function markOf(held: boolean | undefined, unseen: boolean | undefined): TabMark | undefined {
  return held && unseen ? 'both' : held ? 'work' : unseen ? 'message' : undefined
}

/** The mark on each tab that is NOT open (MH4). */
export function tabMarks(current: StudioToolId, held: Partial<Record<StudioTab, boolean>>, unseen: Partial<Record<StudioTab, boolean>>): Partial<Record<StudioTab, TabMark>> {
  const marks: Partial<Record<StudioTab, TabMark>> = {}
  for (const tab of STUDIO_TABS) {
    const mark = tab === current ? undefined : markOf(held[tab], unseen[tab])
    if (mark) marks[tab] = mark
  }
  return marks
}

/** The name of one of the Studio's own tabs, as its button shows it. */
export function toolLabel(tab: StudioTab): string {
  return { plan: WORDING.tabPlan, make: WORDING.tabMake, notes: WORDING.tabNotes, explain: WORDING.tabExplain, video: WORDING.tabVideo, social: WORDING.tabSocial }[tab]
}

/** Every tool with its label and its address under `base` (the admin area's own path, given by the page). */
export function studioTools(base: string): StudioTool[] {
  const labels: Record<StudioTab, string> = {
    plan: WORDING.tabPlan, make: WORDING.tabMake, notes: WORDING.tabNotes, explain: WORDING.tabExplain, video: WORDING.tabVideo, social: WORDING.tabSocial,
  }
  const studio = `${base}/content-studio`
  return [
    ...STUDIO_TABS.map((tab): StudioTool => ({ id: tab, label: labels[tab], href: tab === STUDIO_TABS[0] ? studio : `${studio}?tool=${tab}`, tab })),
    { id: 'course-planner', label: WORDING.tabCoursePlanner, href: `${base}/course-planner`, tab: null },
    { id: 'course-factory', label: WORDING.tabCourseFactory, href: `${base}/course-factory`, tab: null },
    { id: 'news-desk', label: WORDING.tabNewsDesk, href: `${base}/news-desk`, tab: null },
  ]
}
