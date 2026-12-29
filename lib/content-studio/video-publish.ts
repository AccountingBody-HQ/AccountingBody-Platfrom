// From the maker to the world (release YL1): a finished video goes to YouTube (private: a person makes it public there), comes back
// onto the page of its study note, and gets its second copy in our own store. Every step is one press of a signed-in person;
// nothing here makes anything public on YouTube. Two steps of the post box and the database do the work: publish.yml and
// migrations/0069_media_video_record.sql.
import { noteById, recordVideo, type Recorded } from '@/lib/media-record'
import { noteOfMade, youtubeAddress } from '@/lib/media-video'
import { filesKept, putCopy, storeOn } from '@/lib/podcast/store'
import { fileOfMaker, handleVideoList, orderUpload, saidOf, videoOfMaker, type MadeVideo, type VideoLine } from './video-line'
import { WORDING } from './wording'

export type Done = { status: number; body: Record<string, unknown> }
const no = (status: number, error: string): Done => ({ status, body: { error } })
/** The largest file that passes through our server on its way to the store. */
const MOST = 400_000_000

/** Whether anybody can open the video on YouTube: its own public address for other sites answers only then. null when YouTube did not answer. */
async function isPublic(id: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(youtubeAddress(id))}`, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10_000) })
    return res.ok ? true : res.status >= 400 && res.status < 500 && res.status !== 429 ? false : null
  } catch { return null }
}
/** The words of the captions, without their numbers and times, as paragraphs of about five sentences. */
export function wordsOf(srt: string): string {
  const all = srt.replace(/\r/g, '').split(/\n\s*\n/).map(b => b.split('\n').filter(l => !/^\d+$/.test(l.trim()) && !l.includes('-->')).join(' ')).join(' ').replace(/\s+/g, ' ').trim()
  const sentences = all.match(/[^.!?]+[.!?]+(?:["\u201d\u2019)]+)?\s*|[^.!?]+$/g) ?? [], out: string[] = []
  for (let i = 0; i < sentences.length; i += 5) out.push(sentences.slice(i, i + 5).join('').trim())
  return out.join('\n\n')
}
const copyKey = (v: Pick<MadeVideo, 'tag'>, name: string): string => `video/${v.tag}/${name}`
/** The files whose second copy is kept: the film, its captions, its picture and its texts. */
const copied = (v: MadeVideo) => v.files.filter(f => ['video', 'captions', 'cover', 'texts'].includes(f.kind))

/** Which videos have their whole second copy, and the room used in the store; null when that is not known. */
export async function storeState(videos: readonly MadeVideo[]): Promise<{ used: number; whole: string[] } | null> {
  const kept = storeOn() ? await filesKept() : null
  if (!kept) return null
  return { used: Array.from(kept.values()).reduce((a, b) => a + b, 0), whole: videos.filter(v => copied(v).length > 0 && copied(v).every(f => kept.has(copyKey(v, f.name)))).map(v => v.tag) }
}

/** The maker's list as the desk shows it, with what stands in our own store. */
export async function madeList(rawPage: string | null): Promise<Response> {
  const page = /^[1-9][0-9]?$/.test(rawPage ?? '') ? Number(rawPage) : 1, res = await handleVideoList(page)
  if (!res.ok) return res
  const line = await res.json() as VideoLine
  return Response.json({ ...line, store: line.on ? await storeState(line.videos) : null }, { headers: { 'Cache-Control': 'no-store' } })
}

async function toYoutube(v: MadeVideo): Promise<Done> {
  if (v.youtube) return no(409, WORDING.uploadThere)
  if (!v.files.some(f => f.kind === 'video')) return no(409, WORDING.uploadNoVideo)
  return (await orderUpload(v)) ? { status: 200, body: { success: true } } : no(502, WORDING.uploadNotOrdered)
}
/** Only a video that everybody can open is put on a page or copied into the store that everybody can read. */
async function open(v: MadeVideo): Promise<Done | null> {
  if (!v.youtube) return no(409, WORDING.uploadFirst)
  const is = await isPublic(v.youtube)
  return is === null ? no(502, WORDING.youtubeSilent) : is ? null : no(409, WORDING.stillPrivate)
}
async function onNote(v: MadeVideo, seen = false): Promise<Done> {
  const note = noteOfMade(v), captions = v.files.find(f => f.kind === 'captions')
  if (!note || !captions || !v.clock) return no(409, WORDING.noNote)
  const text = await noteById(note)
  if (!text.ok) return no(text.status, text.error)
  // A note that changed after the film was made: a person says first whether the film still says what the note says.
  if (!seen && Date.parse(text.note.updatedAt) > Date.parse(v.on)) return { status: 409, body: { error: WORDING.noteChanged, changed: true } }
  const shut = await open(v)
  if (shut) return shut
  const srt = await fileOfMaker(captions.id, 2_000_000)
  if (!srt) return no(502, WORDING.lineNoFile)
  const done: Recorded = await recordVideo({ note, address: youtubeAddress(v.youtube as string), length: v.clock, transcript: wordsOf(new TextDecoder().decode(srt.bytes)) })
  return done.ok ? { status: 200, body: { success: true, note } } : no(done.status, done.error)
}
async function secondCopy(v: MadeVideo): Promise<Done> {
  if (!storeOn()) return no(409, WORDING.storeOff)
  const shut = await open(v)
  if (shut) return shut
  const kept = await filesKept()
  if (!kept) return no(502, WORDING.storeUnread)
  for (const f of copied(v)) {
    if (kept.has(copyKey(v, f.name))) continue
    const file = await fileOfMaker(f.id, MOST)
    if (!file) return no(502, WORDING.copyNoFile)
    if (!(await putCopy(copyKey(v, f.name), file.bytes, file.type))) return no(502, WORDING.copyNotKept)
  }
  return { status: 200, body: { success: true } }
}
const ACTS: Readonly<Record<string, (v: MadeVideo) => Promise<Done>>> = { 'to-youtube': toYoutube, 'on-note': v => onNote(v), 'on-note-still-right': v => onNote(v, true), 'second-copy': secondCopy }
export const isAct = (action: unknown): action is string => typeof action === 'string' && Object.hasOwn(ACTS, action)
/** One press on a finished video. */
export async function actOnVideo(action: string, tag: unknown): Promise<Done> {
  try {
    const v = await videoOfMaker(tag)
    return v ? await ACTS[action](v) : no(404, WORDING.noVideo)
  } catch (error) {
    const said = saidOf(error)
    if (said === null) throw error
    return no(502, said)
  }
}
