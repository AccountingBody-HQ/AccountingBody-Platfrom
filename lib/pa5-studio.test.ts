// PA5: what the reading of the whole Content Studio found. No answer is never told as "not done"; only what visitors can open is
// posted; nothing the database says reaches the screen; what could not be read can be asked for again.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminPath } from './middleware-logic'
import { WORDING } from './content-studio/wording'

type Row = Record<string, unknown>
const w = vi.hoisted(() => ({ signedIn: true, tables: {} as Record<string, Row[]>, broken: '' as string, inserts: [] as Row[], insertFails: false, updateFails: false, twin: false, reports: [] as string[], asked: [] as string[], line: { ok: true, body: {} as Row } }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => w.signedIn, signedOutResponse: () => new Response(null, { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { w.reports.push(label) } }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => [] }))
vi.mock('@/lib/content-studio/ai', () => ({ askAi: async (prompt: string) => { w.asked.push(prompt); return { ok: true, text: 'A post.', stopReason: 'end_turn', inputTokens: 1, outputTokens: 1 } } }))
vi.mock('@/lib/content-studio/video-line', () => ({ handleVideoList: async () => Response.json(w.line.body, { status: w.line.ok ? 200 : 502 }) }))
vi.mock('@/lib/podcast/store', () => ({ storeOn: () => false, filesKept: async () => null }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  let rows = w.tables[table] ?? []
  const answer = () => (w.broken === table ? { data: null, error: { code: 'X', message: 'relation articles_secret' } } : { data: rows, error: null })
  const q: Record<string, unknown> = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c: string, v: unknown) => { rows = rows.filter(r => r[c] === v); return q },
    gte: (c: string, v: string) => { rows = rows.filter(r => String(r[c]) >= v); return q },
    maybeSingle: async () => { const a = answer(); return { data: a.data?.[0] ?? null, error: a.error } },
    insert: (row: Row) => ({ select: () => ({ single: async () => {
      if (w.insertFails) return { data: null, error: { code: 'X' } }
      w.inserts.push({ ...row }); const id = `new-${w.inserts.length}`; w.tables[table] = [...(w.tables[table] ?? []), { ...row, id }, ...(w.twin ? [{ ...row, id: 'twin' }] : [])]
      return { data: { id }, error: null }
    } }) }),
    update: (values: Row) => ({ eq: async (_c: string, id: unknown) => { if (w.updateFails) return { error: { code: 'X' } }; for (const x of w.tables[table]) if (x.id === id) Object.assign(x, values); return { error: null } } }),
    delete: () => ({ eq: async (_c: string, id: unknown) => { w.tables[table] = w.tables[table].filter(x => x.id !== id); return { error: null } } }),
    then: (done: (a: unknown) => unknown) => Promise.resolve(answer()).then(done),
  }
  return q
} }) }))
vi.mock('@/lib/db-check', () => ({ checkRead: (r: { data: unknown; error: unknown }) => (r.error ? { ok: false } : { ok: true, data: r.data }) }))

const file = execFileSync('git', ['ls-files', 'app/api/*/studio/post-social/route.ts'], { encoding: 'utf8' }).trim()
const call = async (body: unknown) => {
  const { POST } = await import(/* @vite-ignore */ `../${file}`) as { POST: (r: NextRequest) => Promise<Response> }
  const res = await POST(new NextRequest('https://x.test/p', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: res.status, body: res.status === 401 ? null : await res.json() as Row }
}
const NOTE = { content_id: 'AB-ART-00001', status: 'published', title: 'Leases', slug: 'leases', excerpt: 'E', category: 'Financial-Accounting', category_title: 'FA', exam_body: null }
const answers = (status: number, body: unknown) => vi.fn(async () => (typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status })))

beforeEach(() => {
  Object.assign(w, { signedIn: true, tables: { articles: [NOTE, { ...NOTE, content_id: 'AB-ART-00002', status: 'draft' }], question_sets: [], social_posts: [] }, broken: '', inserts: [], insertFails: false, updateFails: false, twin: false, reports: [], asked: [] })
  vi.stubEnv('FB_PAGE_ID', '1'); vi.stubEnv('FB_PAGE_ACCESS_TOKEN', 'token-secret'); vi.stubGlobal('fetch', answers(200, { id: '1_2' }))
})

describe('a social post', () => {
  it('is written of a published note only, with the address its page really has', async () => {
    expect(await call({ action: 'generate', contentId: ' ab-art-00001 ', includeLink: true })).toEqual({ status: 200, body: { caption: 'A post.', title: 'Leases', includeLink: true } })
    expect(w.asked[0]).toContain('https://accountingbody.com/study/financial-accounting/leases\n')
    expect(await call({ action: 'generate', contentId: 'AB-ART-00002' })).toEqual({ status: 404, body: { error: WORDING.socialNotFound } })
    expect((await call({ action: 'generate', contentId: 'AB-ART-1; x' })).body).toEqual({ error: WORDING.socialIdInvalid })
    w.broken = 'articles'
    expect(await call({ action: 'generate', contentId: 'AB-ART-00001' })).toEqual({ status: 503, body: { error: WORDING.socialNotRead } })
    expect(w.asked).toHaveLength(1)
  })
  it('its line stands before it goes out, and has its number after; a number that is not kept is no failure of the post', async () => {
    const seen: unknown[] = []; vi.stubGlobal('fetch', vi.fn(async () => { seen.push(w.tables.social_posts.map(p => [p.caption, p.post_id])); return Response.json({ id: '1_2' }) }))
    expect(await call({ action: 'post', caption: 'Hello', includeLink: false })).toEqual({ status: 200, body: { success: true, postId: '1_2' } })
    expect(seen).toEqual([[['Hello', null]]]); expect(w.tables.social_posts).toEqual([expect.objectContaining({ caption: 'Hello', post_id: '1_2', link_included: false, platform: 'facebook' })])
    w.updateFails = true; expect((await call({ action: 'post', caption: 'Other' })).status).toBe(200); expect(w.reports).toEqual(['admin social post record not kept'])
  })
  it('nothing goes out while our record cannot be read or written, or when the same text is sent at the same moment', async () => {
    w.broken = 'social_posts'; expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 503, body: { error: WORDING.socialRecordDown } })
    w.broken = ''; w.insertFails = true; expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 503, body: { error: WORDING.socialRecordDown } })
    w.insertFails = false; w.twin = true; expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 409, body: { error: WORDING.socialPostedPerhaps } })
    expect(w.tables.social_posts.map(p => p.id)).toEqual(['twin']); expect(fetch).not.toHaveBeenCalled()
  })
  it('the same text is not posted twice within a day', async () => {
    w.tables.social_posts = [{ platform: 'facebook', caption: 'Hello ', post_id: '9', posted_at: new Date(Date.now() - 3600_000).toISOString() }, { platform: 'facebook', caption: 'Old', posted_at: new Date(Date.now() - 48 * 3600_000).toISOString() }]
    expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 409, body: { error: WORDING.socialPostedAlready } })
    expect(fetch).not.toHaveBeenCalled()
    expect(w.inserts).toEqual([])   // seen before a line is written
    expect((await call({ action: 'post', caption: 'Old' })).status).toBe(200)
  })
  it('without an answer nobody says that it was not posted', async () => {
    for (const f of [vi.fn(async () => { throw new Error('lost') }), answers(500, { error: { message: 'x' } }), answers(200, 'no json'), answers(200, {})]) {
      vi.stubGlobal('fetch', f)
      w.tables.social_posts = []; expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 504, body: { error: WORDING.socialPostUnsure } })
      // The line stays, so a second press does not send the same text again.
      const asked = vi.mocked(fetch).mock.calls.length; expect(w.tables.social_posts).toHaveLength(1)
      expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 409, body: { error: WORDING.socialPostedPerhaps } }); expect(fetch).toHaveBeenCalledTimes(asked)
    }
  })
  it('a refusal of Facebook\'s is told in its words, never with the key', async () => {
    vi.stubGlobal('fetch', answers(400, { error: { message: 'The token token-secret has\n expired.' } }))
    expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 502, body: { error: WORDING.socialPostRefused('The token  has expired'.replace('  ', ' ')) } })
    vi.stubGlobal('fetch', answers(403, 'x')); expect((await call({ action: 'post', caption: 'Hello' })).body?.error).toBe('Facebook did not take the post. Nothing was posted.')
    expect(w.tables.social_posts).toEqual([])   // refused: no line stays, and the text can be sent again
    vi.stubEnv('FB_PAGE_ID', ''); expect(await call({ action: 'post', caption: 'Hello' })).toEqual({ status: 409, body: { error: WORDING.socialNoKey } })
  })
  it('no text, no session, a broken request', async () => {
    expect(await call({ action: 'post', caption: ' ' })).toEqual({ status: 400, body: { error: WORDING.socialNoText } })
    expect(await call('{')).toEqual({ status: 500, body: { error: WORDING.somethingWrong } })
    w.signedIn = false; expect((await call({ action: 'post', caption: 'Hello' })).status).toBe(401); expect(fetch).not.toHaveBeenCalled()
  })
})

describe('a change the database did not take', () => {
  it('is told in our words; without a code nobody says that nothing was saved, and the pages are read anew', async () => {
    const { writeRefused, WRITE_REFUSED, WRITE_UNSURE } = await import('./write-refused'), after = vi.fn()
    expect(writeRefused({ code: '23505' }, after)).toEqual({ body: { error: WRITE_REFUSED }, status: 500 }); expect(after).not.toHaveBeenCalled()
    for (const none of [{ code: '' }, {}, null]) expect(writeRefused(none, after)).toEqual({ body: { error: WRITE_UNSURE }, status: 504 })
    expect(after).toHaveBeenCalledTimes(3)
  })
  it('no route of the articles, the questions or the jobs hands on the database\'s own words', () => {
    const A = getAdminPath()
    for (const f of execFileSync('git', ['ls-files', `app/api/${A}/articles`, `app/api/${A}/questions`, `app/api/${A}/jobs`, `app/api/${A}/studio`], { encoding: 'utf8' }).split('\n').filter(x => x.endsWith('.ts') && !/import\/route/.test(x))) {
      expect([f.replace(A, 'admin'), /error: \w*[eE]rror\??\.message(?!\s*\}, 502)/.test(readFileSync(f, 'utf8'))]).toEqual([f.replace(A, 'admin'), false])
    }
  })
})

describe('"Is everything connected?" does not blame a good key', () => {
  const ask = async () => { const { askServices } = await import('./service-check'); return Object.fromEntries((await askServices()).map(s => [s.name, s.words])) }
  it('only 400, 401 and 403 speak of the key; the video maker says which of the two it was', async () => {
    vi.stubEnv('RESEND_API_KEY', 'k'); vi.stubEnv('ANTHROPIC_API_KEY', 'k'); vi.stubEnv('AB_VIDEO_KEY', 'k')
    vi.stubGlobal('fetch', answers(404, {})); expect((await ask())['Paid AI way']).toBe('It did not know our question (404). Our key is not the reason: tell the adviser.')
    vi.stubGlobal('fetch', answers(403, {})); expect((await ask())['Paid AI way']).toBe('It refused our key (403).')
    vi.stubGlobal('fetch', answers(429, {})); expect((await ask())['Paid AI way']).toContain('trouble of its own')
    w.line = { ok: false, body: { error: WORDING.lineKeyRefused } }; expect((await ask())['Video maker']).toContain('It refused our key')
    w.line = { ok: false, body: { error: WORDING.lineNotReached } }; expect((await ask())['Video maker']).toContain('Our key is not the reason')
  })
})

describe('the makers of the Studio', () => {
  const read = (f: string) => readFileSync(`components/content-studio/${f}`, 'utf8')
  it('words in the source box are no note, and an emptied date is no date', async () => {
    const { sourceReady } = await import('@/components/content-studio/notes-view'), { isDay } = await import('@/components/content-studio/view')
    expect(['', '  ', 'AB-ART-00001', ' ab-art-1 ', 'leases', 'AB-ART-', '/study/x/leases'].map(sourceReady)).toEqual([true, true, true, true, false, false, false])
    expect(['2026-12-30', '', '30/12/2026'].map(isDay)).toEqual([true, false, false])
  })
  it('each prompt that could not be made can be asked for again, and each message has a box that a screen reader hears', () => {
    for (const f of ['ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx']) expect([f, /<NotRead error=\{promptError\} again=\{again\}/.test(read(f)), read(f).includes('<Say text={message}') || read(f).includes('<Say text={makeOpen ? null : message}'), read(f).includes('<Heard text={')]).toEqual([f, true, true, true])
    expect(read('FilmMaker.tsx')).toContain('<NotRead error={choices ? promptError : null}'); expect(read('VideoRecord.tsx')).toContain('<NotRead error={unread}')
  })
  it('an order or an upload without an answer is told as that', () => {
    for (const f of ['VideoMaker.tsx', 'FilmMaker.tsx']) expect(read(f)).toContain('setOrderError(res.said ? await failure(res) : WORDING.lineMaybeOrdered)')
    expect(read('VideoLine.tsx')).toContain("action === 'to-youtube' ? WORDING.uploadMaybe : WORDING.lineNotReached"); expect(read('SocialPoster.tsx')).toContain('setError(res.said ? data.error ?? WORDING.socialPostUnsure : WORDING.socialPostUnsure)')
  })
  it('"Show 10 more" is off while it works, and a note that has its set now is put away', () => {
    const studio = read('ContentStudio.tsx')
    expect((studio.match(/disabled=\{paging\} onClick=\{\(\) => void showMore\(/g) ?? []).length).toBe(2)
    expect(studio.indexOf("      setNote(null)\n      setNoteInput('')\n      void loadPlan()")).toBeGreaterThan(studio.indexOf('setPublished([WORDING.published('))
  })
})

describe('a list that moves while it is read', () => {
  it('one row comes while another goes: the number is the same, and still the list is read again', async () => {
    const { readAdminList } = await import('./admin-list')
    let asked = 0
    const first = Array.from({ length: 1500 }, (_, i) => ({ id: i })), later = [{ id: -1 }, ...first.slice(0, 1499)]
    const r = await readAdminList<{ id: number }>(() => ({ range: async (from: number, to: number) => { asked += 1; return { data: (asked > 1 ? later : first).slice(from, to + 1), error: null, count: 1500 } } }))
    expect(new Set(r.rows.map(x => x.id)).size).toBe(1500); expect(r.rows[0]).toEqual({ id: -1 }); expect(r.moved).toBeUndefined(); expect(asked).toBe(4)
  })
  it('one that never stands still says so; a part beside a list never frightens', async () => {
    const { adminListNote, adminPartNote, readAdminList } = await import('./admin-list')
    let asked = 0
    const r = await readAdminList(() => ({ range: async (from: number, to: number) => { asked += 1; return { data: Array.from({ length: Math.min(1500, to + 1) - from }, () => asked), error: null, count: 1500 } } }))
    expect(r.moved).toBe(true); expect(adminListNote(r, 'briefs')).toBe('The briefs were changing while they were read: one may be missing or stand twice. Load the page again.')
    expect(adminPartNote({ rows: [], total: 0, failed: true }, 'choices of source')).toBe('The choices of source could not be read just now. The list itself is right. Load the page again to see them.')
    expect(adminPartNote({ rows: Array(5000), total: 7000, failed: false }, 'lessons')).toBe('Only 5,000 of 7,000 lessons are read here. The list itself is right.'); expect(adminPartNote({ rows: [1], total: 1, failed: false }, 'lessons')).toBeNull()
    const A = getAdminPath(), page = (n: string) => readFileSync(`app/${A}/${n}/page.tsx`, 'utf8')
    for (const n of ['submissions', 'subscribers', 'jobs-firms', 'courses', 'articles', 'questions']) expect([n, page(n).includes('adminPartNote(')]).toEqual([n, true])
  })
})

describe('an employer\'s pay and place', () => {
  it('"$" is the dollar of the place, and is not read where it has none', async () => {
    const { employerSalary } = await import('./employer-job-details'), said = '$90,000 per annum', of = (c: string, t = said) => employerSalary(t, c)?.salary_currency ?? null
    expect(['United States', 'Worldwide', 'Australia', 'Canada', 'New Zealand', 'Singapore', 'United Kingdom', 'Ethiopia', ''].map(c => of(c))).toEqual(['USD', 'USD', 'AUD', 'CAD', 'NZD', 'SGD', null, null, null])
    // Not a sum without a currency: nothing at all.
    expect(['United Kingdom', 'Ethiopia', ''].map(c => employerSalary(said, c))).toEqual([null, null, null])
    expect([of('Australia', 'US$90,000 per annum'), of('Ethiopia', 'USD 90,000 per annum'), of('Ethiopia', '£45,000')]).toEqual(['USD', 'USD', 'GBP'])
  })
  it('a point for thousands is no sum, and a small sum without its period is no year', async () => {
    const { employerSalary } = await import('./employer-job-details')
    expect(['ETB 45.000 per year', '€45.000', '£6,000', '£14,999', '$9k'].map(t => employerSalary(t))).toEqual([null, null, null, null, null])
    expect(['£6,000 per annum', '£15,000', '€45,000.00', 'ETB 45,000 per year'].map(t => employerSalary(t)?.salary_min)).toEqual([6000, 15000, 45000, 45000])
  })
  it('a remote job for one country names it, and the team reads which filters do not find a listing', async () => {
    const { countriesNamed, employerCountry, remotePlace } = await import('./employer-job-details'), { listingWarnings } = await import('./job-reading')
    expect(['', 'UK', 'Remote', 'remote - Kenya', 'Remotely UK'].map(remotePlace)).toEqual(['Remote', 'Remote, UK', 'Remote', 'Remote, Kenya', 'Remote, Remotely UK']); expect([employerCountry(remotePlace('UK'), true), employerCountry(remotePlace(''), true)]).toEqual(['United Kingdom', 'Worldwide'])
    expect(countriesNamed('London, UK / Dublin, Ireland or Kenya')).toEqual(['United Kingdom', 'Ireland', 'Kenya']); expect(countriesNamed('Kenya or Ireland')).toEqual(['Kenya', 'Ireland']); expect(countriesNamed('Leeds')).toEqual([])
    const job = { description: 'x'.repeat(300), application_url: 'https://holt.example/1', application_email: null, employer_email: 'a@holt.example', salary_text: '£20 per hour', salary_min: null, salary_max: null, location_text: 'London, UK / Dublin, Ireland', location_country: 'Ireland' }
    expect(listingWarnings(job)).toEqual([expect.stringContaining('the pay filter does not find'), 'The place names 2 countries; the country filter finds this listing under Ireland only.'])
    expect(listingWarnings({ ...job, salary_min: 1, location_country: null })).toEqual([expect.stringContaining('No country could be read')])
  })
})
it('a scholarship card that changes a listing asks first, and a move that visitors never see does not say that they do', async () => {
  const { SCHOLARSHIPS_WORDING: S } = await import('./scholarships-wording').then(m => m as unknown as Record<string, { moveAsk: (s: string, seen: boolean) => string }>)
  expect([S.moveAsk('Draft', false), S.moveAsk('Published', true)]).toEqual(['Move this listing to "Draft"? Its changes are saved too. Visitors see nothing of it, before or after.', 'Move this listing to "Published"? Its changes are saved too, and visitors see the result at once.'])
  expect(readFileSync('components/scholarships/ScholarshipsReview.tsx', 'utf8')).toContain("if (c.verdict !== 'changed' || window.confirm(W.review.approveAsk(c.title || c.slug))) void act(c, 'approve')")
})

describe('from an employer\'s brief to the people who do that work', () => {
  it('the words that name the work, never how senior it is; an address can put no other question', async () => {
    const { roleQuestion, roleWords, wordsOfAddress } = await import('./role-words')
    expect([roleWords('Senior Tax Accountant'), roleWords('Finance Manager (interim)'), roleWords('Head of Audit & Assurance'), roleWords('Director'), roleWords(null)]).toEqual([['tax', 'accountant'], ['finance'], ['audit', 'assurance'], ['director'], []])
    expect(wordsOfAddress('tax accountant')).toEqual(['tax', 'accountant']); expect(wordsOfAddress('tax),email.eq.x,(a')).toEqual(['tax', 'email']); expect(wordsOfAddress(undefined)).toEqual([])
    expect(roleQuestion(['tax'])).toBe('professional_role.ilike.%tax%,qualification.ilike.%tax%')
    const A = getAdminPath(), people = readFileSync(`app/${A}/candidates/page.tsx`, 'utf8'), briefs = readFileSync(`app/${A}/employers/page.tsx`, 'utf8')
    expect((people.match(/if \(filters\.role\.length > 0\) query = query\.or\(roleQuestion\(filters\.role\)\)/g) ?? []).length).toBe(2)
    expect(briefs).toContain('/candidates?status=active&role=${encodeURIComponent(roleWords(b.role_title).join(\' \'))}'); expect(briefs).toContain("'No brief fits this choice.'")
  })
})
it('a scholarship that somebody else saved meanwhile is not written over: neither before the write nor in it', () => {
  const http = readFileSync('lib/scholarships-http.ts', 'utf8')
  expect(http.indexOf('if (body.seen !== undefined && body.seen !== current.updatedAt) return refuse(W.changedMeanwhile, 409)')).toBeGreaterThan(0)
  expect(http).toContain("write.eq('updated_at', current.updatedAt)"); expect(http).toContain('if (!error && !data) return refuse(W.changedMeanwhile, 409)')
  expect(readFileSync('components/scholarships/ScholarshipsAdmin.tsx', 'utf8')).toContain('seen: editing.row?.updatedAt ?? null')
})
it('the team\'s area has one clock: London\'s', () => {
  const A = getAdminPath()
  for (const f of execFileSync('git', ['ls-files', `app/${A}`, `components/${A}`], { encoding: 'utf8' }).split('\n').filter(x => x.endsWith('.tsx') && !x.includes('/ab-press/'))) expect([f.replace(A, 'admin'), /timeZone: 'UTC'|getUTC(?:Hours|Date)|\} UTC`/.test(readFileSync(f, 'utf8'))]).toEqual([f.replace(A, 'admin'), false])
})
it('a choice shown by its colour is told to a screen reader too: every such button of the notes and the questions says whether it is chosen', () => {
  const A = getAdminPath(), files = execFileSync('git', ['ls-files', `app/${A}/articles`, `app/${A}/questions`, 'components/scholarships', 'components/subjects'], { encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.tsx'))
  const silent = files.flatMap(f => readFileSync(f, 'utf8').split('<button').slice(1).filter(t => /style=\{[^?{}]+\? *(?:C\.active|\(|\{ background)/.test(t.split('</button')[0]) && !/aria-(?:pressed|expanded|selected|current)/.test(t.split('</button')[0])).map(t => [f.replace(A, 'admin'), t.slice(0, 80)]))
  expect(silent).toEqual([])
  expect(readFileSync(`app/${A}/articles/[articleId]/page.tsx`, 'utf8')).toContain('<div role="group" aria-label="Category"')
})
