import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Release C1: the video of a note. The database is one small table of rows a test can read.
type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '' as string, tags: [] as string[], reports: [] as unknown[], n: 0, asked: 0 }))
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T): T => fn }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: (t: string) => { D.tags.push(t) } }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_: unknown, fn: unknown) => fn }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { D.reports.push(a) } }))
vi.mock('@/lib/supabase-server', () => {
  const from = (table: string) => {
    D.asked += 1
    const all = (D.tables[table] ??= []); let rows = [...all], change: Row | null = null
    const q = {
      select: () => q, limit: (n: number) => { rows = rows.slice(0, n); return q },
      order: (f: string) => { rows.sort((a, b) => String(b[f]).localeCompare(String(a[f]))); return q },
      eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q }, in: (f: string, v: unknown[]) => { rows = rows.filter(r => v.includes(r[f])); return q },
      maybeSingle: async () => (D.fail === `${table}.read` ? { data: null, error: { code: '57014' }, status: 500 } : { data: rows[0] ?? null, error: null, status: 200 }),
      insert: (r: Row) => { if (D.fail === `${table}.insert`) return Promise.resolve({ error: { code: '23514' } }); D.n += 1; all.push({ id: `00000000-0000-4000-8000-00000000000${D.n}`, created_at: `2026-12-28T0${D.n}:00:00Z`, ...r }); return Promise.resolve({ error: null }) },
      update: (r: Row) => { change = r; return q },
      then: (done: (r: unknown) => unknown) => {
        if (D.fail === `${table}.${change ? 'update' : 'read'}`) return Promise.resolve({ data: null, error: { code: '57014' }, status: 500 }).then(done)
        if (change) rows.forEach(r => Object.assign(r, change))
        return Promise.resolve({ data: rows, error: null, status: 200 }).then(done)
      },
    }
    return q
  }
  // The function of migration 0069 as it was proven on the real table's rules (ab-control, mc3/db/prove69.py): the earlier one off, the new one on, in one step.
  const rpc = async (fn: string, a: Row) => {
    if (fn !== 'media_video_record') throw new Error(`no such function: ${fn}`)
    if (D.fail === 'media_items.insert') return { data: null, error: { code: '23514' } }
    const note = (D.tables.articles ?? []).find(r => r.id === a.p_note && (r.status === 'published' || r.status === 'lesson'))
    if (!note || D.fail === 'note.gone') return { data: null, error: { code: 'MV001' } }
    const all = (D.tables.media_items ??= [])
    for (const m of all) if (m.made_from === a.p_note && m.kind === 'lesson-video' && m.state === 'published') m.state = 'withdrawn'
    D.n += 1
    all.push({ id: `00000000-0000-4000-8000-00000000000${D.n}`, created_at: `2026-12-28T0${D.n}:00:00Z`, kind: 'lesson-video', made_from: a.p_note, made_from_stamp: note.updated_at, state: 'published', public_address: a.p_address, seconds: a.p_seconds, transcript: a.p_transcript })
    return { data: all[all.length - 1].id, error: null }
  }
  return { getServerSupabase: () => ({ from, rpc }) }
})

import * as ReactModule from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import VideoPlayer from '@/components/course/VideoPlayer'
import { handleMedia } from './media-admin'
import { readVideoIndex, readVideoOf, videoOf } from './media-public'
import { clockOf, durationOf, paragraphsOf, playerAddress, secondsOf, youtubeIdOf } from './media-video'
import { MEDIA_WORDING as W, VIDEO_WORDING as V } from './media-wording'
import { videoSchema } from './structured-data'
;(globalThis as { React?: unknown }).React = ReactModule

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const SAID = 'Stock is what a trader holds.\n\nIt is counted once a month.'
const send = async (body?: Row, note = 'AB-ART-00042') => { const r = await handleMedia(body ? new NextRequest('https://x.test/m', { method: 'POST', body: JSON.stringify(body) }) : new NextRequest(`https://x.test/m?note=${note}`)); return { status: r.status, json: (await r.json()) as Row } }
const record = (more: Row = {}) => send({ action: 'record', note: 'AB-ART-00042', address: 'https://youtu.be/abcDEF123_-', length: '6:05', transcript: SAID, ...more })
const media = () => D.tables.media_items ?? []
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(D, { fail: '', tags: [], reports: [], n: 0, tables: { articles: [{ id: 'A1', content_id: 'AB-ART-00042', status: 'published', updated_at: '2026-12-01T00:00:00Z' }, { id: 'A2', content_id: 'AB-ART-00043', status: 'draft', updated_at: '2026-12-01T00:00:00Z' }], media_items: [] } }) })

describe('a video\'s address and length', () => {
  it('takes YouTube\'s own forms of an address and nothing else', () => {
    for (const a of ['https://youtu.be/abcDEF123_-', 'https://www.youtube.com/watch?v=abcDEF123_-&t=10', 'https://m.youtube.com/watch?v=abcDEF123_-', 'https://youtube.com/shorts/abcDEF123_-', ' https://youtu.be/abcDEF123_-?si=x ']) expect([a, youtubeIdOf(a)]).toEqual([a, 'abcDEF123_-'])
    for (const a of ['http://youtu.be/abcDEF123_-', 'https://youtu.be.example.org/abcDEF123_-', 'https://notyoutu.be/abcDEF123_-', 'https://youtube.com.example.org/watch?v=abcDEF123_-', 'https://user@youtu.be/abcDEF123_-', 'https://youtu.be/abcDEF123_-x', 'https://www.youtube.com/channel/abcDEF123_-', 'https://vimeo.com/12345678901', 'javascript:alert(1)', 'abcDEF123_-', '', null, 7]) expect([a, youtubeIdOf(a)]).toEqual([a, null])
  })
  it('reads and says a length', () => {
    expect(['6:05', '365', '1:02:30', ' 0:45 ', '4:00:00'].map(secondsOf)).toEqual([365, 365, 3750, 45, 14400])
    expect(['', '0', '6:65', '1:61:00', '4:00:01', '6.05', 'six', null].map(secondsOf)).toEqual(Array(8).fill(null))
    expect([clockOf(365), clockOf(45), clockOf(3750), durationOf(365), durationOf(60), durationOf(45)]).toEqual(['6:05', '0:45', '1:02:30', 'PT6M5S', 'PT1M', 'PT45S'])
  })
})

describe('the record', () => {
  it('puts a video on the note\'s page, with the moment of the note it was made from; the page is renewed', async () => {
    expect((await send()).json).toEqual({ video: null })
    expect(await record()).toEqual({ status: 201, json: { success: true } })
    expect(media()[0]).toMatchObject({ kind: 'lesson-video', made_from: 'A1', made_from_stamp: '2026-12-01T00:00:00Z', state: 'published', public_address: 'https://www.youtube.com/watch?v=abcDEF123_-', seconds: 365, transcript: SAID })
    expect(D.tags).toEqual(['media', 'media:A1'])
    expect((await send()).json.video).toMatchObject({ address: 'https://www.youtube.com/watch?v=abcDEF123_-', clock: '6:05', outOfDate: false })
    expect(await readVideoOf('A1')).toEqual({ id: 'abcDEF123_-', seconds: 365, transcript: SAID, since: '2026-12-28T01:00:00Z' })
  })
  it('a new video takes the place of the one before; the old record stays, marked', async () => {
    await record(); await record({ address: 'https://youtu.be/NEWNEWNEW00' })
    expect(media().map(m => m.state)).toEqual(['withdrawn', 'published'])
    expect((await readVideoOf('A1'))?.id).toBe('NEWNEWNEW00')
    // One step of the database: a new one that is refused leaves the one before it on the page, and "Nothing was saved" is true.
    D.fail = 'media_items.insert'
    expect((await record({ address: 'https://youtu.be/THIRDTHIRD0' })).json).toEqual({ error: W.somethingWrong })
    D.fail = ''; expect((await readVideoOf('A1'))?.id).toBe('NEWNEWNEW00')
    expect(D.reports.map(r => (r as unknown[])[0])).toEqual(['admin media record write failed'])
    // The note was taken back between the two looks at it.
    D.fail = 'note.gone'
    expect(await record({ address: 'https://youtu.be/THIRDTHIRD0' })).toEqual({ status: 404, json: { error: W.notFound } })
  })
  it('is asked about again when the note changed, until a person says it is still right', async () => {
    await record(); D.tables.articles[0].updated_at = '2026-12-20T00:00:00Z'
    const v = (await send()).json.video as Row
    expect(v.outOfDate).toBe(true)
    expect((await send({ action: 'confirm', note: 'AB-ART-00042', video: v.id as string })).status).toBe(200)
    expect(((await send()).json.video as Row).outOfDate).toBe(false)
  })
  it('is taken off by its own number only, and is then on no page', async () => {
    await record(); const id = media()[0].id as string
    expect((await send({ action: 'withdraw', note: 'AB-ART-00042', video: '00000000-0000-4000-8000-000000000009' })).json).toEqual({ error: W.gone })
    D.tags = []
    expect((await send({ action: 'withdraw', note: 'AB-ART-00042', video: id })).status).toBe(200)
    expect([media()[0].state, await readVideoOf('A1'), D.tags]).toEqual(['withdrawn', null, ['media', 'media:A1']])
    expect((await send({ action: 'withdraw', note: 'AB-ART-00042', video: id })).status).toBe(409)
  })
  it('refuses what is no video, no length, no words, no published note or no field of its own; nothing is written', async () => {
    for (const [more, status, error] of [[{ address: 'https://vimeo.com/1' }, 400, W.badAddress], [{ length: '6:99' }, 400, W.badSeconds], [{ transcript: 'short' }, 400, W.badTranscript], [{ note: 'AB-ART-00043' }, 404, W.notFound], [{ note: 'x' }, 404, W.notFound], [{ state: 'published' }, 400, W.somethingWrong]] as [Row, number, string][]) expect(await record(more)).toEqual({ status, json: { error } })
    expect((await send({ action: 'delete', note: 'AB-ART-00042', video: 'x' })).status).toBe(400)
    expect([media(), D.tags]).toEqual([[], []])
    for (const f of ['articles.read', 'media_items.insert']) { D.fail = f; expect((await record()).status).toBe(500) }
  })
})

describe('the public page', () => {
  const video = { id: 'abcDEF123_-', seconds: 365, transcript: 'First <b>words</b>.\n\nSecond part.', since: '2026-12-28T01:00:00Z' }
  it('loads nothing of YouTube before the press: a button, the notice, and the words for everyone', () => {
    const html = renderToStaticMarkup(createElement(VideoPlayer, { video, title: 'Counting stock' }))
    expect(playerAddress('abcDEF123_-')).toBe('https://www.youtube-nocookie.com/embed/abcDEF123_-?autoplay=1&rel=0')
    expect(html).not.toMatch(/<iframe|<img|<script|youtube\.com|ytimg|youtube-nocookie/i)
    expect(html).toContain(V.play); expect(html).toContain('Length 6:05'); expect(html).toContain('Nothing is loaded from there until you press play')
    expect(html).toContain('<p>First &lt;b&gt;words&lt;/b&gt;.</p><p>Second part.</p>')
    expect(read('components/course/VideoPlayer.tsx')).toContain('{playing ? (')
    expect(paragraphsOf(' a \n b\n\n\n c ')).toEqual(['a b', 'c'])
  })
  it('a page never fails for its video, and shows none without its words', async () => {
    D.tables.media_items = [{ id: 'm', made_from: 'A1', kind: 'lesson-video', state: 'published', public_address: 'https://youtu.be/abcDEF123_-', seconds: 10, transcript: ' ', created_at: '2026' }]
    expect(await videoOf('A1')).toBeNull(); expect(await videoOf(undefined)).toBeNull(); expect(D.reports).toEqual([])
    D.fail = 'media_items.read'; expect(await videoOf('A1')).toBeNull(); expect(D.reports).toHaveLength(1)
  })
  it('a note without a video asks for the site\'s one list only', async () => {
    await record()
    expect(await readVideoIndex()).toEqual(['A1'])
    D.asked = 0; expect(await videoOf('A9')).toBeNull(); expect(D.asked).toBe(1)
    expect((await videoOf('A1'))?.id).toBe('abcDEF123_-'); expect(D.asked).toBe(3)
  })
  it('its label for search engines repeats what the page shows', () => {
    expect(videoSchema({ name: 'Counting stock', video })).toMatchObject({ '@type': 'VideoObject', name: 'Counting stock', description: 'First <b>words</b>.', duration: 'PT6M5S', uploadDate: '2026-12-28T01:00:00Z', embedUrl: 'https://www.youtube-nocookie.com/embed/abcDEF123_-', thumbnailUrl: 'https://i.ytimg.com/vi/abcDEF123_-/hqdefault.jpg' })
  })
  it('the policies name it, the browser lets only that player in, and the old player that loaded by itself is gone', () => {
    expect(read('app/cookie-policy/page.tsx')).toContain('Until you press play, nothing is loaded from YouTube.')
    expect(read('app/privacy-policy/page.tsx')).toContain('YouTube (only if you press play on a video)')
    const csp = read('vercel.json')
    expect(csp).toContain("frame-src 'self' https://www.youtube-nocookie.com "); expect(csp).not.toMatch(/https:\/\/www\.youtube\.com|ytimg/)
    expect(read('components/course/VideoPlayer.tsx')).not.toMatch(/vimeo|youtube\.com/)
    for (const f of ['app/articles/[slug]/page.tsx', 'app/study/[category]/[slug]/page.tsx', 'app/free-courses/[slug]/learn/[lessonSlug]/page.tsx']) expect([f, read(f).includes('<VideoPlayer video=')]).toEqual([f, true])
  })
})

describe('the MC2 report, mended (MC3)', () => {
  it('migration 0069 is the file that was proven on the table\'s real rules', () => {
    const sql = read('migrations/0069_media_video_record.sql')
    expect(createHash('sha256').update(sql).digest('hex')).toBe('5d19eb44d94ed5067c5ff3983d5411987f55b6e6239fe3e6c63f155e24683290')
    expect(sql).toContain("OR (state = 'published' AND public_address IS NOT NULL)")
    expect(read('migrations/README.md')).toContain('| `0069_media_video_record.sql` |')
    // The route writes a new record by that function only.
    expect(read('lib/media-record.ts')).toContain(".rpc('media_video_record', { p_note: found.note.id, p_address: youtubeAddress(id), p_seconds: seconds, p_transcript: transcript })")
    expect(read('lib/media-admin.ts') + read('lib/media-record.ts')).not.toContain('.insert(')
  })
  it('"Take it off the site" asks as an act, whether anything is typed or not, and the focus stays on the card', () => {
    const card = read('components/content-studio/VideoRecord.tsx')
    expect(card).toContain("onClick={e => askAct(() => void send({ action: 'withdraw', video: video.id }, W.withdrawn), e.currentTarget, { text: W.withdrawAsk(noteId.startsWith('LESSON-') ? W.thisLesson : noteId), go: W.withdraw, stay: W.keep, after: 'cs-m-says' })}")
    expect(card).toContain('id="cs-m-says" tabIndex={-1}')
    expect(read('components/content-studio/ContentStudio.tsx')).toContain("<VideoTab ask={askOf('video')} askAct={askAct} ")
    expect(read('components/content-studio/VideoTab.tsx')).toContain('<VideoMaker ask={ask} askAct={askAct} ')
  })
  it('the notice and the cookie page say all that a press sends, and what "Cookie settings" does not reach', () => {
    expect(V.notice).toBe('The video is on YouTube. Nothing is loaded from there until you press play; then YouTube, a Google service, receives your IP address, details of your browser and the address of this site, and may keep data on this device.')
    expect(read('app/cookie-policy/page.tsx')).toContain('“Cookie settings” does not reach what YouTube keeps: remove that in your browser’s own settings.')
  })
})

describe('D1b: the two mends of the MC3 reading', () => {
  it('the question names the note it speaks of', () => {
    expect(W.withdrawAsk('AB-ART-00042')).toBe('Take the video of AB-ART-00042 off the site? The note stays, and the video stays on YouTube. You can record it again.')
  })
  it('"take off" and "still right" are written only to a video that is still on the site', () => {
    const route = readFileSync(join(process.cwd(), 'lib/media-admin.ts'), 'utf8')
    expect(route).toContain(".eq('id', body.video).eq('state', 'published').select('id')")
    expect(route).toContain('if (written.data?.length !== 1) throw new Refusal(409, W.gone)')
  })
  it('after a video is saved or confirmed the focus is on the line that says so', () => {
    expect(readFileSync(join(process.cwd(), 'components/content-studio/VideoRecord.tsx'), 'utf8')).toContain("useEffect(() => { if (message && document.activeElement === document.body) document.getElementById('cs-m-says')?.focus() }, [message])")
  })
})
