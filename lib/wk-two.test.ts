// WK2: a list of the admin is read whole or says that it is not, a failed read is never an empty list, an e-mail is asked
// for first, and a lost connection is told.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const reports = vi.hoisted(() => [] as unknown[][])
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { reports.push(a) } }))
import { ADMIN_LIST_LIMIT, NUMBERS_NOT_READ, adminListNote, adminReads, readAdminList } from './admin-list'
import { CONNECTION_LOST, adminCall } from './admin-fetch'

const table = (n: number, most = 1000) => {
  const asked: [number, number][] = []; let made = 0
  const query = () => { made += 1; return { range: async (from: number, to: number) => { asked.push([from, to]); return { data: Array.from({ length: Math.max(0, Math.min(n - from, to - from + 1, most)) }, (_, i) => from + i), error: null, count: n } } } }
  return { query, asked, made: () => made }
}
beforeEach(() => { reports.length = 0 })

describe('readAdminList', () => {
  it('reads every row in pages, each with a new query', async () => {
    const t = table(2345); const r = await readAdminList<number>(t.query)
    expect(r.rows).toEqual(Array.from({ length: 2345 }, (_, i) => i)); expect(r).toMatchObject({ total: 2345, failed: false })
    expect(t.asked).toEqual([[0, 999], [999, 1998], [1998, 2997]]); expect(t.made()).toBe(3)
  })
  it('a service that gives fewer rows than asked for leaves no gap', async () => {
    const r = await readAdminList<number>(table(900, 400).query); expect(r.rows).toEqual(Array.from({ length: 900 }, (_, i) => i))
  })
  it('stops at the limit and knows how many there are', async () => {
    const t = table(7000); const r = await readAdminList<number>(t.query); expect(t.made()).toBe(6); expect([r.rows.length, r.total, r.failed]).toEqual([ADMIN_LIST_LIMIT, 7000, false])
    const s = await readAdminList<number>(table(7000).query, 1500); expect(s.rows).toHaveLength(1500)
  })
  it('a row that comes or goes on the way: the list is read again, so none stands twice and none is missing', async () => {
    for (const change of [1, -1]) {
      let asked = 0
      const list = () => Array.from({ length: asked > 1 ? 1500 + change : 1500 }, (_, i) => (asked > 1 && change === 1 ? i - 1 : asked > 1 ? i + 1 : i))
      const r = await readAdminList<number>(() => ({ range: async (from: number, to: number) => { asked += 1; const all = list(); return { data: all.slice(from, to + 1), error: null, count: all.length } } }))
      expect(new Set(r.rows).size).toBe(r.rows.length); expect([r.rows.length, r.total, r.failed]).toEqual([1500 + change, 1500 + change, false])
    }
  })
  it('a list that never stands still is given after three readings, not for ever', async () => {
    let asked = 0
    const r = await readAdminList(() => ({ range: async (from: number) => { asked += 1; return { data: Array(from === 0 ? 1000 : 1).fill(1), error: null, count: 1500 + asked } } }), 1001)
    expect(r.failed).toBe(false); expect(asked).toBeLessThanOrEqual(6)
  })
  it('a full page without a number is a failure, a short one is whole', async () => {
    const give = (n: number) => () => ({ range: async () => ({ data: Array(n).fill(1), error: null, count: null }) })
    expect((await readAdminList(give(1000))).failed).toBe(true); expect(await readAdminList(give(3))).toMatchObject({ total: 3, failed: false })
  })
  it('ends when the service gives no more rows, whatever number it names', async () => {
    let asked = 0
    const r = await readAdminList(() => ({ range: async () => { if (++asked > 5) throw new Error('goes on for ever'); return { data: [], error: null, count: 9 } } }))
    expect([r.failed, asked]).toEqual([false, 1])
  })
  it('an empty list is empty, not failed', async () => { expect(await readAdminList(table(0).query)).toEqual({ rows: [], total: 0, failed: false }) })
  it('a failed read is told and reported once, and no half list is given', async () => {
    let n = 0
    const later = () => ({ range: async () => (n++ === 0 ? { data: Array(1000).fill(1), error: null, count: 1500 } : { data: null, error: { code: '57014' }, count: null }) })
    expect(await readAdminList(later)).toEqual({ rows: [], total: 0, failed: true })
    expect(reports).toEqual([['admin list read failed', { code: '57014' }, { area: 'admin' }]])
    expect((await readAdminList(() => ({ range: async () => { throw new Error('net') } }))).failed).toBe(true)
    expect((await readAdminList(() => ({ range: async () => ({ data: null, error: null, count: null }) }))).failed).toBe(true)
  })
  it('a list that became shorter while it was read keeps what was read', async () => {
    const r = await readAdminList(() => ({ range: async (from: number) => (from === 0 ? { data: Array(1000).fill(1), error: null, count: 1001 } : { data: null, error: { code: 'PGRST103' }, count: null }) }))
    expect([r.rows.length, r.total, r.failed]).toEqual([1000, 1000, false]); expect(reports).toEqual([])
  })
})

describe('adminListNote', () => {
  it('says nothing of a whole list, and says a cut or a failure', () => {
    expect(adminListNote({ rows: [1], total: 1, failed: false }, 'briefs')).toBeNull()
    expect(adminListNote({ rows: [], total: 0, failed: false }, 'briefs')).toBeNull()
    expect(adminListNote({ rows: Array(5000), total: 7000, failed: false }, 'briefs')).toContain('Only the newest 5,000 of 7,000 briefs')
    expect(adminListNote({ rows: [], total: 0, failed: true }, 'briefs')).toContain('could not be read')
  })
})

describe('adminReads', () => {
  it('gives the answers as they are, and says once that a read failed', async () => {
    const reads = adminReads(); const [a, { count }] = await reads.all([Promise.resolve(7), Promise.resolve({ count: 3, error: null })])
    expect([a, count, reads.note()]).toEqual([7, 3, null])
    await reads.all([Promise.resolve({ count: null, error: { code: 'x' } }), Promise.resolve({ count: null, error: { code: 'y' } })])
    expect(reads.note()).toBe(NUMBERS_NOT_READ); expect(reports).toEqual([['admin page number read failed', { code: 'x' }, { area: 'admin' }]])
  })
  it('a read that throws gives its stand-in and is said', async () => {
    const reads = adminReads(); expect(await reads.one(Promise.resolve([1]), [])).toEqual([1]); expect(reads.note()).toBeNull()
    expect(await reads.one(Promise.reject(new Error('no')), [] as number[])).toEqual([]); expect(reads.note()).toBe(NUMBERS_NOT_READ)
  })
})

describe('adminCall', () => {
  it('turns a lost connection into a failed answer with a sentence', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
    const r = await adminCall('/x'); vi.unstubAllGlobals()
    expect([r.ok, r.signedOut, (await r.json()).error]).toEqual([false, false, CONNECTION_LOST])
  })
  it('gives a good answer unchanged', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"a":1}', { headers: { 'content-type': 'application/json' } }))
    const r = await adminCall('/x'); vi.unstubAllGlobals(); expect([r.ok, await r.json()]).toEqual([true, { a: 1 }])
  })
})

const root = process.cwd()
const admin = readdirSync(join(root, 'app')).find((d) => { try { return readFileSync(join(root, 'app', d, 'layout.tsx'), 'utf8').includes('requireAdmin') } catch { return false } })!
const page = (n: string) => readFileSync(join(root, 'app', admin, n, 'page.tsx'), 'utf8')
const part = (n: string) => readFileSync(join(root, 'components', admin, n), 'utf8')
const block = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)))

describe('the lists', () => {
  it('six pages read through readAdminList and show its note; no read of theirs drops its error', () => {
    for (const n of ['candidates', 'employers', 'jobs-firms', 'subscribers', 'submissions', 'courses']) {
      const s = page(n); expect(s, n).toMatch(/readAdminList</)
      expect(s, n).toContain('<ListNote notes={[adminListNote('); expect(/const \{ data \} = await|\{ data: \w+ \}/.test(s), n).toBe(false)
    }
  })
  it('each paged query asks for the number and ends its order on the id', () => {
    for (const n of ['candidates', 'employers', 'jobs-firms', 'subscribers', 'submissions', 'courses']) {
      const s = page(n); expect((s.match(/\.order\('id'\)/g) ?? []).length, n).toBeGreaterThanOrEqual((s.match(/readAdminList</g) ?? []).length)
    }
  })
  it('the tile of the people who have not confirmed is counted, and no choice that can only give nothing is offered', () => {
    expect(page('candidates')).toContain("countStatuses(['pending_verification',"); expect(page('candidates')).not.toContain('<option value="pending_verification">')
  })
  it('the cells of the subscribers\' file are made safe like those of the others', () => { expect(page('subscribers')).toContain('].map(csvCell).join(') })
})

describe('the buttons', () => {
  it('a press that sends an e-mail or shows a job is asked for first', () => {
    const c = part('CandidateActions.tsx'); expect(c.indexOf('window.confirm(ask)')).toBeGreaterThan(0); expect(c.indexOf('window.confirm(ask)')).toBeLessThan(c.indexOf('setLoading(true)'))
    const j = block(part('JobAdminActions.tsx'), 'async function handleApprove()', '\n  }\n'); expect(j.indexOf('window.confirm(')).toBeGreaterThan(0); expect(j.indexOf('window.confirm(')).toBeLessThan(j.indexOf('postJobAction'))
    const a = block(part('AdminActions.tsx'), 'async function handleSelect(', '\n  }\n'); expect(a).toMatch(/newStatus === 'approved' \|\| newStatus === 'rejected'\)\n\s+&& !window\.confirm\(/); expect(a.indexOf('window.confirm(')).toBeLessThan(a.indexOf('adminFetch('))
  })
  it('the star, the notes and the close of a job tell a failure', () => {
    const s = part('JobAdminActions.tsx')
    expect(block(s, 'async function handleToggle()', '\n  }\n')).toContain('else setFailed(true)')
    expect(block(s, 'async function handleSave()', '\n  }\n')).toMatch(/setStored\(notes\)[\s\S]*else \{\n\s+setFailed\(true\)/)
    expect(block(s, 'async function handleSave()', '\n  }\n')).toContain('if (notes === stored) return')
    expect(block(s, 'async function handleDelete()', '\n  }\n')).toContain('setFailed(true)')
    expect(s.match(/role="alert"|role=\{failed \? 'alert'/g)).toHaveLength(6) /* PA4: the sixth shows a colleague's note */
  })
  it('the scholarship screens have no call that can leave their buttons switched off', () => {
    for (const f of ['ScholarshipsAdmin.tsx', 'ScholarshipsReview.tsx']) expect(readFileSync(join(root, 'components/scholarships', f), 'utf8')).not.toContain('adminFetch(')
  })
  it('the status menu stands at its button on a scrolled page, and closes when the page moves', () => {
    const s = block(part('AdminActions.tsx'), 'function openDropdown()', "'keydown', key) }")
    expect(s).not.toMatch(/window\.scroll[XY]/); expect(s).toContain('const below = rect.bottom + 4'); expect(s).toContain("window.addEventListener('scroll', close, true)")
  })
  it('the frame has no second main part inside that of the site', () => {
    expect(readFileSync(join(root, 'app', admin, 'AdminShell.tsx'), 'utf8')).not.toContain('<main')
  })
})

describe('the pages of WK4', () => {
  it('the command centre, jobs, notes, question sets, providers and courses say that a number was not read', () => {
    for (const n of ['.', 'jobs', 'articles', 'questions', 'providers', 'providers/[slug]', 'courses']) {
      const s = readFileSync(join(root, 'app', admin, n, 'page.tsx'), 'utf8')
      expect(s, n).toMatch(/adminReads\(\)/); expect(s, n).toMatch(/reads\.note\(\)/); expect(s, n).toContain('<ListNote notes={[')
      expect(s, n).not.toMatch(/\{ data: \w+ \} = await/)
    }
  })
  it('the notes with or without practice questions are found here, not by naming every address in one request', () => {
    const s = page('articles'); expect(s).not.toMatch(/\.(?:in|notIn)\('slug'/); expect(s).toContain("linkedSlugs.has(a.slug) === (pqFilter === 'with_pq')")
  })
  it('no provider list is made of a failed read, on the page or in its route', () => {
    const lib = readFileSync(join(root, 'lib/providers.ts'), 'utf8'); expect(lib).toContain("throw readProblem('getAllProviders: providers query failed', error)")
    expect(readFileSync(join(root, 'app/api', admin, 'providers/route.ts'), 'utf8')).toMatch(/Could not read the providers\.' \}, \{ status: 500 \}/)
  })
  it('a press that shows a course or a listing, or takes it away, is asked for first', () => {
    expect(readFileSync(join(root, 'app', admin, 'courses/[courseId]/page.tsx'), 'utf8')).toContain("if (s !== course.status) askAct(() => updateCourseField({ status: s }, 'status'), e.currentTarget, { text: STATUS_ASKS[s]")
    const r = readFileSync(join(root, 'components/scholarships/ScholarshipsReview.tsx'), 'utf8'); expect(r).toContain('if (!window.confirm(W.review.approveAllAsk(ready))) return'); expect(r).toContain("if (window.confirm(W.review.archiveAsk)) void act(c, 'archive')")
    expect(part('JobAdminActions.tsx')).toContain('and the employer is told by e-mail.'); expect(part('AdminActions.tsx')).toContain('or an address that is not confirmed, gets none')
  })
})

describe('the search of the site', () => {
  const client = readFileSync(join(root, 'app/search/SearchClient.tsx'), 'utf8'), route = readFileSync(join(root, 'app/api/search/route.ts'), 'utf8')
  it('a failed or refused search is told, with a way to try again, never as "No results"', () => {
    expect(client).toContain("if (!res.ok) { if (res.status === 429) why = 'busy'; throw new Error('search failed') }")
    expect(client).toContain('setProblem(why)'); expect(client).toContain("setProblem(data.failed === true ? 'failed' : null)")
    expect(client).toContain(": problem ? 'The search did not work just now' : <>{activeType === 'all' && jobs.length > 0 ? 'No study material' : NOTHING[none ? 'all' : activeType]} for"); expect(client).toContain('onClick={() => setAgain(n => n + 1)}')
    expect(route).toContain('...(partMissing || articleResults.error || pqResults.error || courseResults.error ? { failed: true } : {}),')
    // WK7: lessons and jobs that failed or came too late count too, and the page says it beside what was found.
    expect(route).toContain('findLessons(words, platform, missed),'); expect(route).toContain('fetchJobsForSearch(rawSearch, platform, missed),')
    expect(client).toContain('Part of the search did not work just now, so some results may be missing.')
    // A press on a kind of result searches nothing again.
    expect(client).toContain('}, [query, router, again])')
  })
  it('an answer to older words is left aside', () => {
    expect(client.match(/if \(!current\) return\n/g)).toHaveLength(2); expect(client).toContain('return () => { current = false; clearTimeout(debounceRef.current) }')
  })
})
