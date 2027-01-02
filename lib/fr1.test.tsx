// @vitest-environment node
// FR1: the team's area in a frame of its own; the Content Studio buttons; a course's files where a learner looks; for good out of the bin.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAdminSession, getAdminPath, isTeamPage } from './middleware-logic'
import { TEAM_FRAME_HEADER } from './team-frame'

vi.mock('@/components/RouteProgressBar', () => ({ default: () => null }))
vi.mock('@/components/NavigationWatch', () => ({ default: () => null }))
const S = vi.hoisted(() => ({ signedIn: true, calls: [] as string[], count: 1 as number | null, error: null as unknown, reports: [] as string[] }))
vi.mock('./report-error', () => ({ reportServerError: (label: string) => { S.reports.push(label) } }))
vi.mock('./admin-auth', () => ({ isAuthenticated: async () => S.signedIn, signedOutResponse: () => new Response('{}', { status: 401 }) }))
vi.mock('./supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => ({ delete: () => { const end = (how: string) => (column: string, value: string) => { S.calls.push(`${table} ${how} ${column} ${value}`); return Promise.resolve({ error: S.error, count: S.error ? null : S.count }) }; return { eq: end('eq'), lte: end('lte'), lt: end('lt') } } }) }) }))

const TEAM = getAdminPath(), read = (path: string) => readFileSync(path, 'utf8')

describe('FR1: which pages stand in the team\'s frame', () => {
  it('the area and its sign-in page, however the address is written, and no public page', () => {
    for (const path of [`/${TEAM}`, `/${TEAM}/`, `/${TEAM}/submissions`, `/${TEAM}/articles/x`, `/${TEAM}-login`, `/${TEAM}-login/`, `//${TEAM}/jobs`, `/${TEAM}%2Dlogin`, `/${TEAM.slice(0, 1)}%${TEAM.charCodeAt(1).toString(16)}${TEAM.slice(2)}-login`]) expect([path, isTeamPage(path, TEAM)]).toEqual([path, true])
    for (const path of ['/', '/jobs', '/free-courses', `/articles/${TEAM}`]) expect([path, isTeamPage(path, TEAM)]).toEqual([path, false])
  })
  const SECRET = 'x'.repeat(40), PASS = 'invented'
  const ask = async (path: string, headers: Record<string, string> = {}, signedIn = true) => {
    vi.stubEnv('ADMIN_SESSION_SECRET', SECRET); vi.stubEnv('ADMIN_SECRET', PASS)
    const { default: proxy } = await import('../proxy')
    const cookie = signedIn ? { cookie: `admin_token=${await createAdminSession(SECRET, PASS)}` } : {}
    return proxy(new NextRequest(`https://accountingbody.com${path}`, { headers: { ...headers, ...cookie } as Record<string, string> }))
  }
  afterEach(() => vi.unstubAllEnvs())
  const passed = (res: Response) => res.headers.get(`x-middleware-request-${TEAM_FRAME_HEADER}`)
  it('the door writes the header for them alone, and throws away what a caller sends under its name', async () => {
    expect(passed(await ask(`/${TEAM}/submissions?search=ada`))).toBe('1'); expect(passed(await ask(`/${TEAM}-login`, {}, false))).toBe('1')
    expect(passed(await ask('/jobs'))).toBeNull(); expect(passed(await ask('/jobs', { [TEAM_FRAME_HEADER]: '1' }))).toBeNull()
  })
  it('the header\'s name and the frame hold no address of the area', () => {
    for (const file of ['lib/team-frame.ts', 'components/layout/TeamFrame.tsx', 'proxy.ts', 'app/layout.tsx']) expect(read(file)).not.toContain(TEAM)
  })
})

describe('FR1: what the team\'s frame holds', () => {
  it('the page and the way past the menu; no script, no public menu or footer, no cookie question, nothing of another company', async () => {
    const { default: TeamFrame } = await import('../components/layout/TeamFrame')
    const html = renderToStaticMarkup(<TeamFrame><p>An invented page</p></TeamFrame>)
    expect(html).toContain('<html lang="en-GB">'); expect(html).toContain('href="#main-content"'); expect(html).toContain('<main id="main-content" tabindex="-1" class="flex-1 focus:outline-none"><p>An invented page</p></main>')
    expect(html).not.toMatch(/<script|<iframe|<footer|<nav|https?:\/\/|padding-top/i)
    const imports = read('components/layout/TeamFrame.tsx').split('\n').filter(l => /^import .* from /.test(l)).map(l => l.split(' from ')[1])
    expect(imports).toEqual(["'next'", "'react'", "'@/components/NavigationWatch'", "'@/components/RouteProgressBar'", "'@/components/ScrollToTop'", "'./TeamFrameWatch'"])
  })
  it('in no search result', async () => {
    const { teamMetadata } = await import('../components/layout/TeamFrame')
    expect(teamMetadata('https://accountingbody.com', '/icon.svg?v=3')).toMatchObject({ robots: { index: false, follow: false }, title: { default: 'Admin Console' } })
  })
  it('the layout chooses it before anything public is read or drawn', () => {
    const layout = read('app/layout.tsx'), at = layout.indexOf("if (headersList.get(TEAM_FRAME_HEADER) === '1') return <TeamFrame>{children}</TeamFrame>")
    expect(at).toBeGreaterThan(layout.indexOf('export default async function RootLayout')); expect(at).toBeLessThan(layout.indexOf('await Promise.all([\n    getCachedBrowsableJobsCount'))
    expect(at).toBeLessThan(layout.indexOf('<CookieConsent')); expect(at).toBeLessThan(layout.indexOf('<VercelStatistics')); expect(layout).not.toContain('turnstile/v0/api.js') // SP1: it comes with a form
    expect(layout.indexOf("=== '1') {\n    return teamMetadata(")).toBeGreaterThan(0)
  })
  it('the sign-in page: each box has its label, an error is read out, and a lost answer frees the button', () => {
    const page = read(`app/${TEAM}-login/page.tsx`)
    // SP2: a code pasted with its gap ("123 456") keeps all six figures: the box takes the figures and leaves the rest, and no limit of the browser cuts the text before that.
    expect(page).not.toContain('maxLength'); expect(page).toContain("replace(/\\D/g, '').slice(0, 6)")
    for (const id of ['team-password', 'team-code']) { expect(page).toContain(`htmlFor="${id}"`); expect(page).toContain(`id="${id}"`) }
    expect(page).toContain('autoComplete="current-password"'); expect(page).toContain('role="alert"'); expect(page).toContain('    }).catch(() => null)\n'); expect(page).not.toContain('outline: "none"'); expect(page).toMatch(/<h1 /)
  })
})

describe('FR2: a move out of the team\'s area loads the page anew', () => {
  it('the area and its sign-in page are one place; any other first part is another', async () => {
    const { areaOf } = await import('../components/layout/TeamFrameWatch')
    expect([areaOf('/x-area'), areaOf('/x-area/jobs/1'), areaOf('/x-area-login'), areaOf('/'), areaOf('/jobs'), areaOf('/x-area-login-x')]).toEqual(['x-area', 'x-area', 'x-area', '', 'jobs', 'x-area-login-x'])
  })
  it('the watch reloads only when the area changes, and holds no address', () => {
    const watch = read('components/layout/TeamFrameWatch.tsx')
    expect(watch).toContain('if (home.current === null) { home.current = areaOf(pathname); return }'); expect(watch).toContain('if (areaOf(pathname) !== home.current) window.location.reload()'); expect(watch).not.toContain(TEAM)
    expect(read('components/layout/TeamFrame.tsx')).toContain('        <TeamFrameWatch />\n        <main ')
  })
  it('the keys of the release line stand among the keys that end, in the order of their days', async () => {
    const { KEY_ENDS, keysEnding } = await import('./site-settings')
    expect(KEY_ENDS.map(k => [k.name, k.ends])).toEqual([['AB_POST_TOKEN', '2027-03-27'], ['AB_BACKUP_KEY', '2027-03-27'], ['AB_CODESPACE_KEY', '2027-03-28'], ['AB_VIDEO_KEY', '2027-03-29']])
    expect([keysEnding(Date.parse('2027-02-24T12:00:00Z')), keysEnding(Date.parse('2027-02-26T12:00:00Z')), keysEnding(Date.parse('2027-02-28T12:00:00Z'))]).toEqual([0, 3, 4])
  })
  it('the papers name the framework that the site is built with', () => {
    const major = (JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies.next.replace(/^\D*/, '').split('.').slice(0, 2).join('.')
    for (const paper of ['CLAUDE.md', 'README.md']) expect([paper, read(paper).match(/Next\.js (\d+\.\d+)/)?.[1]]).toEqual([paper, major])
  })
  it('every box of the book maker that has a label is tied to it', () => {
    const page = read(`app/${TEAM}/ab-press/page.tsx`); expect(page.match(/<label className=/g)).toBeNull(); expect(page).toContain('<label htmlFor="abp-title"')
  })
  it('for good says what the backups keep', () => {
    const page = read(`app/${TEAM}/recycle-bin/page.tsx`); expect(page.match(/\$\{BACKUPS\}/g)).toHaveLength(2); expect(page).toContain("const BACKUPS = 'The backups of the database keep what they hold until they run out.'")
  })
})

describe('FR3: a team page reached inside the site from a public page loads anew, once', () => {
  it('only when the frame is not the team\'s and the page was not itself just loaded', async () => {
    const { wrongFrame, FRAME_MARK } = await import('../components/layout/OwnFrame')
    expect(FRAME_MARK).toBe('team')
    expect([wrongFrame(undefined, 'https://x/', 'https://x/t/jobs'), wrongFrame('public', 'https://x/', 'https://x/t'), wrongFrame('team', 'https://x/', 'https://x/t'), wrongFrame(undefined, 'https://x/t', 'https://x/t'), wrongFrame(undefined, '', 'https://x/t')]).toEqual([true, true, false, false, true])
  })
  it('the team\'s frame carries the mark, and the shell and the sign-in page draw the check; no public file does', () => {
    expect(read('components/layout/TeamFrame.tsx')).toContain('<body data-frame="team" '); expect(read('app/layout.tsx')).not.toContain('data-frame')
    expect(read(`app/${TEAM}/AdminShell.tsx`)).toContain('      <OwnFrame />\n'); expect(read(`app/${TEAM}-login/page.tsx`)).toContain('        <OwnFrame />\n')
    const users = execFileSync('git', ['grep', '-l', 'layout/OwnFrame', '--', 'app', 'components'], { encoding: 'utf8' }).trim().split('\n').sort()
    expect(users).toEqual([`app/${TEAM}-login/page.tsx`, `app/${TEAM}/AdminShell.tsx`].sort()); expect(read('components/layout/OwnFrame.tsx')).not.toContain(TEAM)
  })
})

describe('FR1: the Content Studio button of a section opens that section\'s tool', () => {
  it('Questions: the maker of practice questions, both buttons; Articles: the study notes', async () => {
    const { studioTools } = await import('../components/content-studio/tools'), at = (id: string) => studioTools(`/${TEAM}`).find(t => t.id === id)!.href
    const links = (file: string) => (read(file).match(/href="[^"]*content-studio[^"]*"/g) ?? []).map(l => l.slice(6, -1))
    expect(links(`app/${TEAM}/questions/page.tsx`)).toEqual([at('make'), at('make')]); expect(links(`app/${TEAM}/articles/page.tsx`)).toEqual([at('notes')])
  })
})

describe('FR1: a course\'s files where a learner looks', () => {
  const course = read('app/free-courses/[slug]/page.tsx'), lesson = read('app/free-courses/[slug]/learn/[lessonSlug]/page.tsx')
  it('a line at the top of the course\'s page counts them and leads to them', async () => {
    const { FILES_PUBLIC } = await import('./course-files-wording')
    expect([FILES_PUBLIC.jump(1), FILES_PUBLIC.jump(3)]).toEqual(['1 file to download', '3 files to download'])
    expect(course).toContain('given = planned ? planned.files.length : files.length'); expect(course).toContain('{given > 0 && <p'); expect(course).toContain('<a href="#course-files"')
    expect(course.indexOf('<a href="#course-files"')).toBeLessThan(course.indexOf('{/* Curriculum */}')); expect(course.match(/id="course-files"/g)).toHaveLength(2)
  })
  it('a file of the whole course stands in every lesson of either kind of course; a file of one lesson only in its own', () => {
    expect(lesson).toContain('const wholeFiles = plannedCourse ? plannedCourse.files.filter(f => f.lesson === null) : siteTexts(await filesOfCourse(course.id), isEthioTax)')
    expect(lesson).toContain('<PlannedFiles files={wholeFiles} title={FILES_PUBLIC.title} />'); expect(lesson).toContain('files={plannedCourse.files.filter(f => f.lesson?.slug === lessonSlug)}')
    expect(lesson.indexOf('files={wholeFiles}')).toBeLessThan(lesson.indexOf('Ready to continue?'))
  })
  it('the desk says where the file will be found', async () => {
    const { FILES_WORDING: W } = await import('./course-files-wording')
    expect(W.addedWhole).toContain('at the end of every lesson'); expect(W.added).toContain('in the lesson you named.'); expect(W.added).not.toContain('every lesson')
    // FR2: the sentence follows the choice made, not the kind of course.
    const stage = read('components/course-planner/FilesStage.tsx'); expect(stage).toContain("const forAll = whole || lesson === ''"); expect(stage).toContain('setGood(forAll ? W.addedWhole : W.added)')
  })
})

describe('FR1: out of the recycle bin for good', () => {
  const ID = '11111111-1111-4111-8111-111111111111', NOW = '2026-12-31T20:40:01.123456+00:00'
  const post = async (body: unknown) => { const { POST } = await import(`../app/api/${TEAM}/recycle-bin/route`); const res = await POST(new NextRequest('https://accountingbody.com/x', { method: 'POST', body: JSON.stringify(body) })) as Response; return [res.status, await res.json()] }
  beforeEach(() => { Object.assign(S, { signedIn: true, calls: [], count: 1, error: null, reports: [] }) })
  it('one item, by its id alone', async () => {
    expect(await post({ action: 'delete', id: ID })).toEqual([200, { success: true, removed: 1 }]); expect(S.calls).toEqual([`admin_recycle_bin eq id ${ID}`])
    S.count = 0; expect((await post({ action: 'delete', id: ID }))[0]).toBe(404)
  })
  it('all of them, up to the newest that the screen showed: what is deleted meanwhile stays', async () => {
    S.count = 7; expect(await post({ action: 'empty', until: NOW })).toEqual([200, { success: true, removed: 7 }]); expect(S.calls).toEqual([`admin_recycle_bin lte deleted_at ${NOW}`])
    S.count = 0; expect(await post({ action: 'empty', until: NOW })).toEqual([200, { success: true, removed: 0 }])
  })
  it('nothing goes without a sign-in, an id or a moment', async () => {
    for (const body of [{ action: 'delete' }, { action: 'delete', id: 'x' }, { action: 'empty' }, { action: 'empty', until: 'now' }, { action: 'empty', until: '2026-12-31' }, { action: 'empty', until: 5 }, { action: 'all' }]) expect([body, (await post(body))[0]]).toEqual([body, 400])
    S.signedIn = false; expect((await post({ action: 'empty', until: NOW }))[0]).toBe(401); expect(S.calls).toEqual([])
  })
  it('a refusal says that nothing changed; without an answer it is not known; both are reported', async () => {
    S.error = { code: '42501' }; expect(await post({ action: 'delete', id: ID })).toEqual([500, { error: 'Could not delete it. Nothing was changed.' }])
    S.error = {}; expect(await post({ action: 'empty', until: NOW })).toEqual([500, { error: 'It is not known whether this was done. Load the page again and look before you repeat it.' }]); expect(S.reports).toHaveLength(2)
  })
})
