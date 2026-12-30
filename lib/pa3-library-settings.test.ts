import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chosenIn, isChosen, libraryChoices, libraryHref } from '@/lib/library-choices'
import { KEY_ENDS, NOT_SHOWN, SETTING_GROUPS, daysLeft, keysEnding } from '@/lib/site-settings'

const files = (...p: string[]) => execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...p], { encoding: 'utf8' }).split('\n').filter(Boolean)
const page = (end: string) => readFileSync(files(`:(glob)app/*/${end}`).find(f => !f.startsWith('app/api'))!, 'utf8')

describe('PA3: finding a note or a set', () => {
  it('cleans what stands in the address and keeps only known choices', () => {
    expect(libraryChoices({ search: ' a,b(c)%  "d" ', letter: 'qq', status: 'gone', site: 'xx', body: 'ACCA' })).toEqual({ search: 'a,b(c)% "d"', letter: 'Q', status: '', site: '', body: 'acca' })
    expect(libraryChoices({ status: ['draft', 'published'], site: 'et', body: 'a b', letter: '1' })).toEqual({ search: '', letter: '', status: 'draft', site: 'et', body: '' })
    expect(isChosen(libraryChoices({}))).toBe(false)
    expect(isChosen(libraryChoices({ site: 'ab' }))).toBe(true)
  })
  it('builds the address without empty choices and lets a change win', () => {
    const c = libraryChoices({ search: 'vat', letter: 'A', site: 'et' })
    expect(libraryHref('/x', c, { letter: '', page: '2' })).toBe('/x?search=vat&site=et&page=2')
    expect(libraryHref('/x', libraryChoices({}))).toBe('/x')
  })
  it('asks by title, number and address, and by state, site and qualification', () => {
    const asked: unknown[][] = []
    const q: Record<string, (...a: unknown[]) => unknown> = {}
    for (const n of ['or', 'ilike', 'eq', 'contains']) q[n] = (...a) => { asked.push([n, ...a]); return q }
    chosenIn(q, { search: 'AB-ART-02016', letter: 'B', status: 'draft', site: 'et', body: 'acca' })
    expect(asked).toEqual([
      ['or', 'title.ilike.%AB-ART-02016%,content_id.ilike.%AB-ART-02016%,slug.ilike.%AB-ART-02016%'], ['ilike', 'title', 'B%'],
      ['eq', 'status', 'draft'], ['contains', 'show_on_sites', ['et']], ['contains', 'exam_body', ['acca']],
    ])
    asked.length = 0
    chosenIn(q, libraryChoices({})); chosenIn(q, libraryChoices({ search: ' (,) ' }))
    expect(asked).toEqual([])
    // PA4: a title pasted whole is found; a sign of the filter's own language stands for any one sign.
    chosenIn(q, libraryChoices({ search: 'IFRS 16 (Leases), 100%: "a*"' })); expect(asked[0][1]).toContain('title.ilike.%IFRS 16 _Leases__ 100__ _a__%')
  })
  it('both lists stand in one firm order and open only what is published', () => {
    for (const end of ['articles/page.tsx', 'questions/page.tsx']) {
      const src = page(end)
      expect(src).toMatch(/order\('created_at', \{ ascending: false \}\)\.order\('id'\)[^\n]*\n\s*\.range/)
      expect(src).toContain("status === 'published' && (")
      expect(src).not.toContain('toLocaleDateString')
    }
  })
})

describe('PA3: the settings', () => {
  it('names every setting that the code reads', () => {
    const read = new Set<string>()
    for (const f of files('app', 'lib', 'components', 'next.config.*', 'middleware.ts', 'instrumentation*.ts', 'sentry.*.ts')) {
      if (/\.(test|spec)\./.test(f) || !/\.(ts|tsx|js|mjs)$/.test(f)) continue
      const src = readFileSync(f, 'utf8')
      for (const m of Array.from(src.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|(?:\benv|process\.env)[([]'([A-Z][A-Z0-9_]+)'/g))) read.add(m[1] ?? m[2])
    }
    const named = new Set([...SETTING_GROUPS.flatMap(g => g.settings.map(s => s.name)), ...NOT_SHOWN])
    expect(read.size).toBeGreaterThan(25)
    expect(Array.from(read).filter(n => !named.has(n)).sort()).toEqual([])
    // The one that no line of ours reads: the tool that builds the site takes it by itself.
    expect(Array.from(named).filter(n => !read.has(n)).sort()).toEqual(['SENTRY_AUTH_TOKEN'])
    const shown = SETTING_GROUPS.flatMap(g => g.settings.map(s => s.name))
    expect(new Set(shown).size).toBe(shown.length)
  })
  it('warns a month before a key ends, and after', () => {
    const at = (d: string) => Date.parse(`${d}T09:00:00Z`)
    expect([daysLeft('2027-03-29', at('2027-03-28')), daysLeft('2027-03-29', at('2027-03-29'))]).toEqual([1, 0]) // the last day is a day
    expect(daysLeft('2027-03-29', at('2027-03-30'))).toBeLessThan(0)
    expect(keysEnding(at('2026-12-30'))).toBe(0)
    expect(keysEnding(at('2027-03-01'))).toBe(KEY_ENDS.length)
    expect(keysEnding(at('2027-04-10'))).toBe(KEY_ENDS.length)
  })
  it('shows no value of a setting', () => {
    const src = page('settings/page.tsx')
    expect(Array.from(src.matchAll(/process\.env[^\s)]*/g)).map(m => m[0])).toEqual(['process.env[s.name]', 'process.env[s.name]', 'process.env.VERCEL_GIT_COMMIT_SHA'])
    expect(src).toContain('!process.env[s.name]')
    expect(src).toContain('const set = !!process.env[s.name]')
    expect(src).toContain('await requireAdmin()')
  })
})

const { maker, kept, db } = vi.hoisted(() => ({ maker: { handleVideoList: vi.fn() }, kept: { filesKept: vi.fn(), storeOn: vi.fn() }, db: { select: vi.fn() } }))
vi.mock('@/lib/content-studio/video-line', () => maker)
vi.mock('@/lib/podcast/store', () => kept)
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => db }) }))
describe('PA3: is everything connected?', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks() })
  const ask = async () => Object.fromEntries((await (await import('@/lib/service-check')).askServices()).map(s => [s.name, s]))
  it('says of each service what it answered', async () => {
    for (const n of ['RESEND_API_KEY', 'ANTHROPIC_API_KEY', 'AB_VIDEO_KEY']) vi.stubEnv(n, 'the-key')
    db.select.mockResolvedValue({ error: null }); maker.handleVideoList.mockResolvedValue({ ok: true }); kept.storeOn.mockReturnValue(true); kept.filesKept.mockResolvedValue(new Map([['a', 1]]))
    const web = vi.fn(async (url: string) => url.includes('resend') ? new Response('{"name":"restricted_api_key"}', { status: 401 }) : new Response('{}'))
    vi.stubGlobal('fetch', web)
    const s = await ask()
    expect(Object.values(s).map(x => x.state)).toEqual(['answers', 'answers', 'answers', 'answers', 'answers'])
    expect(s['Our own store'].words).toContain('One file is kept')
    expect(web.mock.calls.map(c => c[0]).sort()).toEqual(['https://api.anthropic.com/v1/models?limit=1', 'https://api.resend.com/domains'])
  })
  it('tells a refusal, a break and an unused service apart, and never repeats a key', async () => {
    vi.stubEnv('RESEND_API_KEY', 'the-key'); vi.stubEnv('ANTHROPIC_API_KEY', 'the-key'); vi.stubEnv('AB_VIDEO_KEY', '')
    db.select.mockResolvedValue({ error: { message: 'x' } }); kept.storeOn.mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { if (url.includes('resend')) return new Response('{"name":"validation_error"}', { status: 401 }); throw new Error('the-key') }))
    const s = await ask()
    expect(Object.values(s).map(x => x.state)).toEqual(['silent', 'silent', 'silent', 'off', 'off'])
    expect(s['E-mail'].words).toBe('It refused our key (401). No e-mail goes out.')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 400 }))); expect((await ask())['E-mail'].words).toContain('It refused our key (400).')
    for (const status of [429, 500, 529]) { vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status }))); const r = await ask(); expect([r['E-mail'].words, r['Paid AI way'].words]).toEqual(Array(2).fill(`It has trouble of its own just now (${status}). Our key is not the reason. Ask again later.`)) }
    expect(JSON.stringify(s)).not.toContain('the-key')
    expect(maker.handleVideoList).not.toHaveBeenCalled()
    vi.stubEnv('AB_VIDEO_KEY', 'k'); vi.stubEnv('ANTHROPIC_API_KEY', ''); maker.handleVideoList.mockResolvedValue({ ok: false }); kept.storeOn.mockReturnValue(true); kept.filesKept.mockResolvedValue(null)
    const t = await ask()
    expect([t['Paid AI way'].state, t['Video maker'].state, t['Our own store'].state]).toEqual(['off', 'silent', 'silent'])
  })
})

describe('PA3: a delete and a restore that the database did not answer', () => {
  it('says so, and says "nothing" only when it was refused', async () => {
    const { DELETE_FAILED, DELETE_UNSURE, RESTORE_FAILED, RESTORE_UNSURE, deleteAnswer, restoreMessage } = await import('@/lib/recycle-bin')
    expect(deleteAnswer({ code: '23503' })).toEqual({ body: { error: DELETE_FAILED }, status: 500 })
    for (const silent of [{ code: '' }, { message: 'fetch failed' }, null]) expect(deleteAnswer(silent)).toEqual({ body: { error: DELETE_UNSURE, unsure: true }, status: 504 })
    expect(restoreMessage('XX000')).toBe(RESTORE_FAILED)
    expect(restoreMessage('unknown')).toBe(RESTORE_UNSURE)
  })
  it('every delete route answers through it', () => {
    const routes = files(':(glob)app/api/*/**/route.ts').filter(f => /keepCopyBeforeDelete\(/.test(readFileSync(f, 'utf8')))
    expect(routes.length).toBeGreaterThanOrEqual(5)
    for (const f of routes) expect([f.replace(/^app\/api\/[^/]+\//, ''), /deleteAnswer\(error\)|DELETE_UNSURE/.test(readFileSync(f, 'utf8'))]).toEqual([expect.any(String), true])
  })
})
