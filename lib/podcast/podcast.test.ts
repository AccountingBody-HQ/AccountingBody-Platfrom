// The podcast (release C4): the rules of an episode's texts, the length of a sound, the signed requests to the store, the feed.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTES_AT_MOST, clockOf, noteSlugOf, notesOf, packOf, paragraphsOf, slugOf, spanOf, titleOf, transcriptOf } from './episode'
import { feedOf, notesHtml } from './feed'
import { secondsOfMp3 } from './mp3'
import { episodeFromRow, type Episode } from './public'
import { deleteSound, feedNow, putCover, putFeed, putSound, signed, standsPublic, storeOn } from './store'

const NOTES = 'Two sellers talk about accruals & deferrals.\n\nChapters:\n0:00 The question\n1:20 An example\n\nRead the free study note: https://accountingbody.com/study/financial-accounting/accruals-concept?utm_source=podcast&utm_medium=audio.'

describe('the texts of an episode', () => {
  it('a title has 3 to 120 characters, no markup, and gives an address', () => {
    expect([titleOf('  Accruals,\n explained '), titleOf('Hi'), titleOf('x'.repeat(121)), titleOf('A <b> title'), titleOf('???!'), titleOf(7)]).toEqual(['Accruals, explained', null, null, null, null, null])
    expect([slugOf('Profit & cash: why don’t they match?'), slugOf('Café costs'), slugOf('x'.repeat(200)).length, slugOf(`${'a'.repeat(79)} b`)]).toEqual(['profit-and-cash-why-dont-they-match', 'cafe-costs', 80, 'a'.repeat(79)])
  })
  it('show notes and a transcript keep their lines and refuse markup, too little and too much', () => {
    expect(notesOf(`${NOTES}\r\n \r\n\r\n\r\nEnd. `)).toBe(`${NOTES}\n\nEnd.`)
    // P1Z: counted as Apple counts, in bytes.
    expect([notesOf('é'.repeat(NOTES_AT_MOST / 2 + 1)), notesOf('é'.repeat(NOTES_AT_MOST / 2)) === null]).toEqual([null, false])
    expect([notesOf('Short.'), notesOf('x'.repeat(NOTES_AT_MOST + 1)), notesOf(`${NOTES} <script>`), transcriptOf('Host: Hello.'), transcriptOf(`${'word '.repeat(60)}<i>`)]).toEqual([null, null, null, null, null])
    expect(transcriptOf('Host: Hello there. '.repeat(20))).toHaveLength(379)
  })
  it('reads the maker’s own file of texts, and finds the study note it links to', () => {
    expect(packOf(`PODCAST EPISODE TITLE\nAccruals\n\nPODCAST SHOW NOTES\n${NOTES}\n`)).toEqual({ title: 'Accruals', notes: NOTES })
    expect(packOf('YOUTUBE TITLE\nx')).toBeNull()
    expect([noteSlugOf(NOTES), noteSlugOf('Read https://example.org/study/a/b')]).toEqual(['accruals-concept', null])
  })
  it('makes paragraphs, lines and links to our own site only; the words of a link do not show what counts visits', () => {
    const p = paragraphsOf(NOTES)
    expect(p.map(x => x.length)).toEqual([1, 3, 1])
    expect(p[2][0]).toEqual([{ text: 'Read the free study note: ' }, { text: 'accountingbody.com/study/financial-accounting/accruals-concept', href: 'https://accountingbody.com/study/financial-accounting/accruals-concept?utm_source=podcast&utm_medium=audio' }, { text: '.' }])
    expect(paragraphsOf('No: https://accountingbody.com.example.org/x, https://accountingbody.comx, https://accountingbody.com-x.org')[0][0].map(x => x.href)).toEqual([undefined])
    expect(paragraphsOf('See https://example.org/x and https://accountingbody.com.')[0][0].map(x => x.href)).toEqual([undefined, 'https://accountingbody.com', undefined])
  })
  it('says a length as a clock and as structured data', () => {
    expect([clockOf(425), clockOf(3729), clockOf(59.6), spanOf(425), spanOf(3600), spanOf(3729)]).toEqual(['7:05', '1:02:09', '1:00', 'PT7M5S', 'PT1H', 'PT1H2M9S'])
  })
})

/** An MP3 of silent frames: MPEG 1 Layer III, 96 kbit/s, 44.1 kHz: 313 or 314 bytes for 1152 samples each. */
const mp3 = (frames: number): Uint8Array => new Uint8Array(Array.from({ length: frames }, () => { const f = new Uint8Array(313); f.set([0xff, 0xfb, 0x70, 0xc0]); return Array.from(f) }).flat())
const joined = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(parts.flatMap(p => Array.from(p)))

describe('the length of a sound', () => {
  it('is counted frame by frame, with the tags before and behind it left out', () => {
    expect(secondsOfMp3(mp3(100))).toBeCloseTo((100 * 1152) / 44100, 6)
    const id3 = new Uint8Array(10 + 200); id3.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 72]); const tag = new Uint8Array(128); tag.set([0x54, 0x41, 0x47])
    expect(secondsOfMp3(joined(id3, mp3(50), tag))).toBeCloseTo((50 * 1152) / 44100, 6)
  })
  it('a file that was cut off, holds something else, or is no sound has none', () => {
    const whole = mp3(40), broken = joined(whole); broken[313 * 20] = 0
    expect([secondsOfMp3(whole.slice(0, -5)), secondsOfMp3(broken), secondsOfMp3(new TextEncoder().encode('<html>'.repeat(99))), secondsOfMp3(new Uint8Array(0)), secondsOfMp3(mp3(3))]).toEqual([null, null, null, null, null])
    // The same frames named as Layer II are no MP3.
    expect(secondsOfMp3(mp3(40).map((v, i) => (i % 313 === 1 ? 0xfd : v)))).toBeNull()
  })
})

const KEYS = { account: 'a'.repeat(32), id: 'b'.repeat(32), secret: 'c'.repeat(64) }
describe('the store of sound files', () => {
  beforeEach(() => { vi.stubEnv('AB_R2_ACCOUNT', KEYS.account); vi.stubEnv('AB_R2_KEY_ID', KEYS.id); vi.stubEnv('AB_R2_SECRET', KEYS.secret); vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('signs a request as AWS Signature Version 4 asks (the same request signed by another hand)', () => {
    const body = new TextEncoder().encode('sound'), mine = signed(KEYS, 'PUT', 'podcast/a-1.mp3', body, 'audio/mpeg', '20261229T180000Z')
    const other = execFileSync('python3', ['-I', '-c', `
import hashlib,hmac
sec='${KEYS.secret}';h=hashlib.sha256(b'sound').hexdigest();host='${KEYS.account}.r2.cloudflarestorage.com';n='cache-control;content-type;host;x-amz-content-sha256;x-amz-date'
c='PUT\\n/accountingbody-media/podcast/a-1.mp3\\n\\ncache-control:public, max-age=31536000, immutable\\ncontent-type:audio/mpeg\\nhost:'+host+'\\nx-amz-content-sha256:'+h+'\\nx-amz-date:20261229T180000Z\\n\\n'+n+'\\n'+h
s='AWS4-HMAC-SHA256\\n20261229T180000Z\\n20261229/auto/s3/aws4_request\\n'+hashlib.sha256(c.encode()).hexdigest()
k=('AWS4'+sec).encode()
for p in ('20261229','auto','s3','aws4_request'): k=hmac.new(k,p.encode(),hashlib.sha256).digest()
print(hmac.new(k,s.encode(),hashlib.sha256).hexdigest())`]).toString().trim()
    expect(mine.Authorization).toBe(`AWS4-HMAC-SHA256 Credential=${KEYS.id}/20261229/auto/s3/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=${other}`)
    expect(mine['x-amz-content-sha256']).toBe(createHash('sha256').update('sound').digest('hex'))
    expect(JSON.stringify(mine)).not.toContain(KEYS.secret)
  })
  it('asks nothing of anyone without the three values, or with one that has not their form, or for another kind of name', async () => {
    const asked = vi.fn(); vi.stubGlobal('fetch', asked)
    expect(storeOn()).toBe(true)
    for (const name of ['../x.mp3', 'podcast/a b.mp3', 'podcast/a.png', 'other/a.mp3', 'podcast/A.mp3']) expect(await putSound(name, new Uint8Array(1))).toBe(false)
    for (const [k, v] of [['AB_R2_SECRET', ''], ['AB_R2_KEY_ID', 'short'], ['AB_R2_ACCOUNT', 'x\r\nHost: evil']] as const) { vi.stubEnv(k, v); expect([storeOn(), await putSound('podcast/a.mp3', new Uint8Array(1)), await deleteSound('podcast/a.mp3')]).toEqual([false, false, false]); vi.stubEnv(k, KEYS[k === 'AB_R2_SECRET' ? 'secret' : k === 'AB_R2_KEY_ID' ? 'id' : 'account']) }
    expect(asked).not.toHaveBeenCalled()
  })
  it('P1Z: the feed and its cover go under their own two names, may change, and are never deleted; our own requests say who asks', async () => {
    const asked = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('<rss/>', { status: 200 })); vi.stubGlobal('fetch', asked)
    expect([await putFeed('<rss/>'), await putCover(new Uint8Array([1])), await deleteSound('podcast/feed.xml'), await putSound('podcast/feed.xml/x.mp3', new Uint8Array(1))]).toEqual([true, true, false, false])
    expect(asked.mock.calls.map(([u, i]) => [u.split('accountingbody-media/')[1], (i.headers as Record<string, string>)['content-type'], (i.headers as Record<string, string>)['cache-control']])).toEqual([['podcast/feed.xml', 'application/rss+xml; charset=utf-8', 'public, max-age=300'], ['podcast/cover.jpg', 'image/jpeg', 'public, max-age=300']])
    asked.mockClear(); expect(await feedNow()).toBe('<rss/>'); await standsPublic('podcast/a.mp3', 1); for (const [, i] of asked.mock.calls) expect((i.headers as Record<string, string>)['User-Agent']).toContain('AccountingBody-Podcast')
    for (const [status, is] of [[404, ''], [403, null]] as const) { vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status }))); expect(await feedNow()).toBe(is) }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') })); expect(await feedNow()).toBeNull()
  })
  it('puts and deletes at the bucket’s own address, and a refusal or no answer is a no', async () => {
    const asked = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 200 })); vi.stubGlobal('fetch', asked)
    expect([await putSound('podcast/a.mp3', new Uint8Array([1])), await deleteSound('podcast/a.mp3')]).toEqual([true, true])
    expect(asked.mock.calls.map(([u, i]) => [u, i.method])).toEqual([['PUT'], ['DELETE']].map(([m]) => [`https://${KEYS.account}.r2.cloudflarestorage.com/accountingbody-media/podcast/a.mp3`, m]))
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<Error>secret words</Error>', { status: 403 }))); expect(await putSound('podcast/a.mp3', new Uint8Array([1]))).toBe(false)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') })); expect(await deleteSound('podcast/a.mp3')).toBe(false)
  })
  it('an episode stands publicly only when the address gives the whole file as sound', async () => {
    const head = (status: number, length: string, type: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status, headers: { 'content-length': length, 'content-type': type } })))
    const answers: boolean[] = []
    for (const [s, l, t] of [[200, '5', 'audio/mpeg'], [404, '5', 'audio/mpeg'], [200, '4', 'audio/mpeg'], [200, '5', 'text/html']] as const) { head(s, l, t); answers.push(await standsPublic('podcast/a.mp3', 5)) }
    expect(answers).toEqual([true, false, false, false])
  })
})

const EPISODE: Episode = { id: '00000000-0000-4000-8000-000000000001', slug: 'accruals', title: 'Accruals & deferrals: "why"', notes: NOTES, sound: 'https://media.accountingbody.com/podcast/accruals-1a2b3c4d.mp3', bytes: 5_000_000, seconds: 425, publishedAt: '2026-12-29T18:00:00.000Z', changedAt: '2026-12-30T09:00:00.000Z' }
describe('the feed', () => {
  const xml = feedOf([EPISODE, { ...EPISODE, id: '00000000-0000-4000-8000-000000000002', slug: 'b', title: 'B\u0007\uFFFE', publishedAt: '2026-12-01T00:00:00.000Z', changedAt: '' }])
  it('is well-formed, and an XML reader finds in it what an app asks for', () => {
    const read = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys,json,xml.etree.ElementTree as E
r=E.fromstring(sys.stdin.buffer.read()); c=r.find('channel'); I='{http://www.itunes.com/dtds/podcast-1.0.dtd}'; P='{https://podcastindex.org/namespace/1.0}'
print(json.dumps(dict(title=c.findtext('title'),email=c.find(I+'owner').findtext(I+'email'),image=c.find(I+'image').get('href'),cat=[x.get('text') for x in c.findall(I+'category')],self=c.find('{http://www.w3.org/2005/Atom}link').get('href'),built=c.findtext('lastBuildDate'),explicit=c.findtext(I+'explicit'),items=[dict(title=i.findtext('title'),guid=i.findtext('guid'),date=i.findtext('pubDate'),url=i.find('enclosure').get('url'),length=i.find('enclosure').get('length'),type=i.find('enclosure').get('type'),duration=i.findtext(I+'duration'),text=i.findtext('description')) for i in c.findall('item')])))`], { input: xml }).toString())
    expect(read).toMatchObject({ title: 'Accounting Body', email: 'info@accountingbody.com', image: 'https://media.accountingbody.com/podcast/cover.jpg', cat: ['Education', 'Business'], self: 'https://media.accountingbody.com/podcast/feed.xml', built: 'Wed, 30 Dec 2026 09:00:00 GMT', explicit: 'false' })
    expect(read.items[0]).toEqual({ title: EPISODE.title, guid: EPISODE.id, date: 'Tue, 29 Dec 2026 18:00:00 GMT', url: EPISODE.sound, length: '5000000', type: 'audio/mpeg', duration: '7:05', text: notesHtml(NOTES) })
    expect(read.items[1].title).toBe('B')
  })
  it('shows the notes in the few signs every app knows, with nothing of them read as markup', () => {
    expect(notesHtml(NOTES)).toBe('<p>Two sellers talk about accruals &amp; deferrals.</p><p>Chapters:<br>0:00 The question<br>1:20 An example</p><p>Read the free study note: <a href="https://accountingbody.com/study/financial-accounting/accruals-concept?utm_source=podcast&amp;utm_medium=audio">accountingbody.com/study/financial-accounting/accruals-concept</a>.</p>')
  })
  it('says nothing of how the voices were made', () => { expect(xml).not.toMatch(/\bAI\b|artificial|synthetic/i) })
  it('its cover is square, of a size every directory takes, and light', () => {
    const jpg = readFileSync('public/podcast-cover.jpg'); let at = 2
    while (!(jpg[at] === 0xff && jpg[at + 1] >= 0xc0 && jpg[at + 1] <= 0xc2)) at += 2 + jpg.readUInt16BE(at + 2)
    expect([jpg.readUInt16BE(at + 5), jpg.readUInt16BE(at + 7), jpg.length < 500_000]).toEqual([1400, 1400, true])
  })
})

describe('an episode as the database keeps it', () => {
  const ROW = { id: EPISODE.id, slug: 'a', title: 'T', notes: 'N', public_address: EPISODE.sound, bytes: 5, seconds: 6, published_at: EPISODE.publishedAt, updated_at: EPISODE.changedAt }
  it('is shown only when it is whole', () => {
    expect(episodeFromRow(ROW)).toMatchObject({ slug: 'a', bytes: 5, seconds: 6, sound: EPISODE.sound })
    for (const gone of [{ title: null }, { public_address: 'http://x' }, { bytes: 0 }, { seconds: null }, { published_at: 'x' }, { notes: '' }]) expect(episodeFromRow({ ...ROW, ...gone })).toBeNull()
  })
})
