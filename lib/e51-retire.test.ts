// D414 + D415 (E5-1): the old content tools are removed — the old Studio page,
// the Content Factory and Questions → Generate, with the server routes only they
// used. Social posting is a Content Studio tab on the same route; the routes other
// screens still use stay. Since the hub (D1048) the two course tools are reached
// from the Content Studio, which is lit on their pages; Courses keeps its own page.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getAdminPath } from './middleware-logic'

const A = getAdminPath()
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8')
const there = (...p: string[]) => existsSync(join(process.cwd(), ...p))

const REMOVED_PAGES = ['studio', 'content-factory', 'questions/generate']
const REMOVED_ROUTES = ['content-factory/generate', 'content-factory/publish', 'questions/generate',
  'studio/session', 'studio/references', 'studio/daily-articles', 'studio/article-content']
const KEPT_ROUTES = ['studio/post-social', 'articles/lookup', 'articles/import', 'questions/import',
  'course-factory/load-course', 'course-factory/save', 'course-factory/fetch-article', 'course-factory/delete-course']

function navBlock(): string {
  const shell = read('app', A, 'AdminShell.tsx')
  const start = shell.indexOf('const NAV = [')
  const end = shell.indexOf(']\n', start)
  expect(start).toBeGreaterThan(-1)
  return shell.slice(start, end)
}

describe('E5-1: the old content tools are removed (D414, D415)', () => {
  it('the three old tool pages are gone', () => {
    for (const p of REMOVED_PAGES) expect([p, there('app', A, ...p.split('/'), 'page.tsx')]).toEqual([p, false])
  })

  it('the server routes only they used are gone, and the routes other screens use stay', () => {
    for (const r of REMOVED_ROUTES) expect([r, there('app', 'api', A, ...r.split('/'), 'route.ts')]).toEqual([r, false])
    for (const r of KEPT_ROUTES) expect([r, there('app', 'api', A, ...r.split('/'), 'route.ts')]).toEqual([r, true])
  })

  it('the menu no longer lists the old Studio, the Content Factory or the Course Factory', () => {
    const nav = navBlock()
    for (const t of ['studio', 'content-factory', 'course-factory']) expect(nav).not.toContain(`href: '/${A}/${t}'`)
    expect(nav).toContain(`href: '/${A}/content-studio'`)
  })

  it('the Content Studio holds the two course tools in the menu; Courses keeps its own page and links to both', () => {
    // D1048 (the hub, 25 Dec 2026): the two course tools are reached from the Content Studio, which is lit on their pages; Courses keeps its own page only.
    expect(navBlock()).toContain(`label: 'Courses',         sub: 'Assemble, manage and publish courses' }`)
    expect(navBlock()).toContain(`label: 'Content Studio',  sub: 'Plan, make and check content and courses', alsoActive: ['/${A}/course-planner', '/${A}/course-factory', '/${A}/news-desk'] }`)
    const courses = read('app', A, 'courses', 'page.tsx')
    expect([courses.includes(`href="/${A}/course-planner"`), courses.includes(`href="/${A}/course-factory"`)]).toEqual([true, true])
    // The same line stands on the Command Centre's card.
    expect(read('app', A, 'page.tsx')).toContain('sub: "Plan, make and check content and courses"')
    expect(navBlock()).not.toContain(`label: 'Course Planner'`)
  })

  it('the header bar names the page of every menu entry', () => {
    const shell = read('app', A, 'AdminShell.tsx')
    const names = shell.slice(shell.indexOf('const map: Record<string, string> = {'), shell.indexOf('if (map[pathname])'))
    const entries = Array.from(navBlock().matchAll(/href: '([^']+)',.*? label: '([^']+)'/g), m => [m[1], m[2]])
    expect(entries.length).toBe(navBlock().split('href: ').length - 1)
    expect(entries.length).toBeGreaterThan(15)
    for (const [href, label] of entries) expect([href, new RegExp(`'${href}': +'${label}',`).test(names)]).toEqual([href, true])
  })

  it('the Course Factory page tells the tool row when its form differs from the form as opened, loaded or last saved', () => {
    const page = read('app', A, 'course-factory', 'page.tsx')
    expect(page).toContain(`<StudioTools base="/${A}" current="course-factory" unsaved={unsaved} ask={askLeave} />\n      {question}\n`)
    // MH3: unsaved = the form differs from the form as opened, loaded or last saved. The two in-page controls that
    // replace the form (start a new course, load another) ask on the page; the delete still asks in the browser's dialog.
    for (const part of ['const formNow = JSON.stringify([title, description, level, status, isFeatured, showOnSites, canonical, chapters])', 'const unsaved = formNow !== formSaved', 'useEffect(() => { setFormSaved(formNowRef.current) }, [snapshot])', 'onClick={e => orAsk(handleStartNewCourse, e.currentTarget)}', 'onClick={e => orAsk(() => void handleLoadCourse(c.slug), e.currentTarget)}', 'const { orAsk, askLeave, question } = useAsk(unsaved)\n']) expect([part, page.includes(part)]).toEqual([part, true])
    expect(page.split('setSnapshot(n => n + 1)').length - 1).toBe(2)
    expect(page).not.toContain('Start a new course? The form will be cleared.')
  })

  it('no admin screen links to a removed tool', () => {
    for (const page of [['AdminShell.tsx'], ['page.tsx'], ['questions', 'page.tsx'], ['articles', 'page.tsx'], ['courses', 'page.tsx']]) {
      const text = read('app', A, ...page)
      for (const t of REMOVED_PAGES) {
        for (const q of ['"', "'"]) expect([page.join('/'), t, text.includes(`/${A}/${t}${q}`)]).toEqual([page.join('/'), t, false])
      }
    }
    expect(read('app', A, 'page.tsx')).toContain(`href: "/${A}/content-studio"`)
    expect(read('app', A, 'questions', 'page.tsx')).toContain(`href="/${A}/content-studio"`)
    expect(read('app', A, 'articles', 'page.tsx')).toContain(`href="/${A}/content-studio"`)
  })

  it('the Content Studio page passes the existing social posting route to its new tab', () => {
    expect(read('app', A, 'content-studio', 'page.tsx')).toContain(`socialUrl="/api/${A}/studio/post-social"`)
  })

  it('the locked AB Press still reads the course list through the Course Factory route', () => {
    expect(read('app', A, 'ab-press', 'page.tsx')).toContain(`/api/${A}/course-factory/load-course?action=list`)
  })
})
