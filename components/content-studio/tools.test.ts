import { describe, expect, it } from 'vitest'
import { WORDING } from '@/lib/content-studio/wording'
import { markOf, STUDIO_TABS, studioTabOf, studioTools, tabMarks, toolLabel } from './tools'

// The hub (D1048) in the owner's order (D1051): Plan, Make practice questions, Make notes and guides,
// Explain a question, Video and podcast, Social posting, Course Planner, Course Factory; then the News desk (D1c).
describe('the Content Studio\'s tools', () => {
  it('stand in the owner\'s order, the course tools and the News desk last, each with its label and its address', () => {
    expect(studioTools('/base').map(t => [t.id, t.label, t.href, t.tab])).toEqual([
      ['plan', 'Plan', '/base/content-studio', 'plan'],
      ['make', 'Make practice questions', '/base/content-studio?tool=make', 'make'],
      ['notes', 'Make notes and guides', '/base/content-studio?tool=notes', 'notes'],
      ['explain', 'Explain a question', '/base/content-studio?tool=explain', 'explain'],
      ['video', 'Video and podcast', '/base/content-studio?tool=video', 'video'],
      ['social', 'Social posting', '/base/content-studio?tool=social', 'social'],
      ['course-planner', 'Course Planner', '/base/course-planner', null],
      ['course-factory', 'Course Factory', '/base/course-factory', null],
      ['news-desk', 'News desk', '/base/news-desk', null],
    ])
    expect(studioTools('/base').map(t => t.label)).toEqual([WORDING.tabPlan, WORDING.tabMake, WORDING.tabNotes, WORDING.tabExplain, WORDING.tabVideo, WORDING.tabSocial, WORDING.tabCoursePlanner, WORDING.tabCourseFactory, WORDING.tabNewsDesk])
    expect(STUDIO_TABS).toEqual(['plan', 'make', 'notes', 'explain', 'video', 'social'])
  })

  it('reads the tab a page address names, and takes anything else as the first tab', () => {
    for (const tab of STUDIO_TABS) expect(studioTabOf(tab)).toBe(tab)
    for (const other of [undefined, null, '', 'Plan', 'course-planner', 'course-factory', 'news-desk', 'video ', ['video'], 3, { tool: 'video' }, '__proto__', 'constructor']) expect(studioTabOf(other)).toBe('plan')
  })

  it('every tab\'s address comes back to that tab', () => {
    for (const tool of studioTools('/base')) {
      if (!tool.tab) continue
      const query = new URL(tool.href, 'https://example.org').searchParams.get('tool')
      expect(studioTabOf(query ?? undefined)).toBe(tool.tab)
    }
  })
  it('MH4: a tab that is not open carries a mark for unsaved work, for a message nobody has seen, or for both; the open tab carries none', () => {
    expect(tabMarks('plan', {}, {})).toEqual({})
    expect(tabMarks('plan', { notes: true, video: false }, { video: true, social: true })).toEqual({ notes: 'work', video: 'message', social: 'message' })
    expect(tabMarks('notes', { notes: true, make: true }, { notes: true, make: true })).toEqual({ make: 'both' })
    // ML1 (the MH4 report, point 17): a call that FAILED over held work is not the same mark as work alone.
    expect([markOf(true, true), markOf(true, false), markOf(false, true), markOf(false, false), markOf(undefined, undefined)]).toEqual(['both', 'work', 'message', undefined, undefined])
    expect(STUDIO_TABS.map(toolLabel)).toEqual(studioTools('/x').slice(0, 6).map(t => t.label))
    expect(tabMarks('course-planner', { social: true }, {})).toEqual({ social: 'work' })
  })
})
