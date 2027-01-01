// What of courses, news and videos waits for the next step (PG1; the blueprint's section 4): the Plan tab of the Content Studio
// names each with its step, and the Command Centre counts the ones that wait for a person. Reads only.
import { filmsWithPage, pageWaits } from '@/lib/content-studio/film-pages'
import { handleVideoList, type VideoLine } from '@/lib/content-studio/video-line'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
import { checkRead } from '@/lib/db-check'
import { chaptersWords } from '@/lib/lesson-numbers'
import { replacedBy } from '@/lib/media-video'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

/** `person`: which of the Command Centre's lines counts it; null for work that waits for nobody's signature. */
export interface NextStep { title: string; step: string; href: string; person: 'courseSign' | 'coursePublish' | 'newsSign' | 'newsPublish' | 'filmWatch' | 'shelfRead' | null }
/** Each group on its own: null when it could not be read. */
export interface ContentWaiting { courses: NextStep[] | null; news: NextStep[] | null; films: NextStep[] | null; /** CW1: what the adviser laid on the Studio's shelf; the Plan tab shows the shelf itself (ShelfDesk). */ shelf: NextStep[] | null }
type Row = Record<string, unknown>
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : [])
const db = () => getServerSupabase('admin')
/** The video maker answers for another company's server: the page does not wait longer than this for it. */
const MAKER_WAIT_MS = 6000
const COURSES_MOST = 40

/** The next step of a course in the making, from the state of each of its parts (course_quality_state). */
export function courseStep(parts: readonly { kind: string; state: string }[], signed: boolean): { step: string; person: NextStep['person'] } {
  const lessons = parts.filter(p => p.kind === 'claims'), items = parts.filter(p => p.kind === 'item'), missing = (list: typeof lessons) => list.filter(p => p.state === 'missing').length
  if (missing(lessons) > 0) return { step: `Write its lessons: ${lessons.length - missing(lessons)} of ${lessons.length} are written`, person: null }
  if (missing(items) > 0) return { step: `Make its tests: ${items.length - missing(items)} of ${items.length} are made`, person: null }
  const open = parts.filter(p => !['fresh', 'uncited', 'made'].includes(p.state)).length
  if (open > 0) return { step: open === 1 ? 'Run its last check' : `Run its checks: ${open} are open`, person: null }
  return signed ? { step: 'Signed: publish it', person: 'coursePublish' } : { step: 'Read it and sign it', person: 'courseSign' }
}
async function courses(base: string): Promise<NextStep[]> {
  const read = checkRead(await db().from('courses').select('id, title, live_chapters, release_chapters').eq('kind', COURSE_KIND_PLANNED).or('status.eq.draft,live_chapters.not.is.null').order('updated_at', { ascending: false }).limit(COURSES_MOST), 'content waiting: courses')
  if (!read.ok) throw new Error('courses not read')
  const found = rowsOf(read.data)
  if (found.length === 0) return []
  const designs = checkRead(await db().from('course_designs').select('course_id, state').in('course_id', found.map(c => c.id)).limit(1000), 'content waiting: designs')
  if (!designs.ok) throw new Error('designs not read')
  return Promise.all(found.map(async (c): Promise<NextStep> => {
    const to = { title: String(c.title), href: `${base}/course-planner?course=${String(c.id)}` }, mine = rowsOf(designs.data).filter(d => d.course_id === c.id)
    if (!mine.some(d => d.state === 'approved')) return { ...to, step: mine.length > 0 ? 'Read its design and approve it' : 'Make its design', person: null }
    // PG2: some chapters are published and no more were chosen yet: the next ones are written.
    if (typeof c.live_chapters === 'number' && c.release_chapters === c.live_chapters) return { ...to, step: `${chaptersWords(c.live_chapters)} ${c.live_chapters === 1 ? 'is' : 'are'} published: go on with the next`, person: null }
    const [parts, stamp, signs] = await Promise.all([db().rpc('course_quality_state', { p_course: c.id }), db().rpc('course_state_stamp', { p_course: c.id }), db().from('course_signoffs').select('state_stamp').eq('course_id', c.id).is('withdrawn_at', null).is('went_live_at', null).limit(1)])
    if (parts.error || stamp.error || signs.error) throw parts.error ?? stamp.error ?? signs.error
    return { ...to, ...courseStep(rowsOf(parts.data) as { kind: string; state: string }[], typeof stamp.data === 'string' && rowsOf(signs.data)[0]?.state_stamp === stamp.data) }
  }))
}
/** A news item's next step: its facts are checked, then a person signs it, then it is published; a mark that is not the text's own is of an earlier text. */
export function newsStep(n: Row): { step: string; person: NextStep['person'] } {
  const mark = String(n.text_mark ?? '')
  if (mark !== '' && n.signed_mark === mark) return { step: 'Signed: publish it', person: 'newsPublish' }
  return mark !== '' && n.checked_mark === mark ? { step: 'Read it and sign it', person: 'newsSign' } : { step: 'Have its facts checked', person: null }
}
async function news(base: string): Promise<NextStep[]> {
  const read = checkRead(await db().from('news_items').select('title, text_mark, checked_mark, signed_mark').eq('status', 'draft').order('updated_at', { ascending: false }).limit(100), 'content waiting: news')
  if (!read.ok) throw new Error('news not read')
  return rowsOf(read.data).map(n => ({ title: String(n.title), href: `${base}/news-desk`, ...newsStep(n) }))
}
/** Finished films that no newer one replaces and that are not on YouTube: a person watches each before it goes out. */
export const filmsToWatch = (line: Pick<VideoLine, 'videos'>): string[] => line.videos.filter(v => v.good && v.youtube === null && v.files.some(f => f.kind === 'video') && !replacedBy(v, line.videos)).map(v => v.title)
async function films(base: string): Promise<NextStep[]> {
  const res = await Promise.race([handleVideoList(), new Promise<never>((_, no) => { setTimeout(() => no(new Error('the maker did not answer in time')), MAKER_WAIT_MS).unref?.() })])
  if (!res.ok) throw new Error('films not read')
  const line = await res.json() as VideoLine
  // FM1: a lesson's film that stands on YouTube and not on its page yet waits for the same person, to be made public there.
  const up = filmsWithPage(line.videos), waits = await Promise.all(up.map(pageWaits))
  const step = (title: string, what: string): NextStep => ({ title, step: what, href: `${base}/content-studio?tool=video`, person: 'filmWatch' })
  return [...up.filter((_, i) => waits[i] === true).map(v => step(v.title, 'Watch it on YouTube and make it public there. If it is public already, show it on its page here')), ...filmsToWatch(line).map(title => step(title, 'Watch it, then upload it to YouTube'))]
}
/** CW1: finished texts on the Studio's shelf (TD5), the longest waiting first. */
async function shelf(base: string): Promise<NextStep[]> {
  const read = checkRead(await db().from('studio_shelf').select('title').eq('state', 'waiting').order('created_at', { ascending: true }).limit(100), 'content waiting: shelf')
  if (!read.ok) throw new Error('shelf not read')
  return rowsOf(read.data).map(r => ({ title: String(r.title), step: 'Read it, then publish it or send it back', href: `${base}/content-studio`, person: 'shelfRead' as const }))
}
const orNull = async (what: string, run: Promise<NextStep[]>): Promise<NextStep[] | null> => {
  try { return await run } catch (error) {
    console.error(`content waiting: ${what} not read`, errorCode(error)); reportServerError('admin content waiting not read', error, { area: 'admin' })
    return null
  }
}
export async function contentWaiting(base: string): Promise<ContentWaiting> {
  const [c, n, f, s] = await Promise.all([orNull('courses', courses(base)), orNull('news', news(base)), orNull('films', films(base)), orNull('shelf', shelf(base))])
  return { courses: c, news: n, films: f, shelf: s }
}
/** How many wait for a person, by line; null when it is not known. */
export function countsOf(w: ContentWaiting): Record<NonNullable<NextStep['person']>, number | null> {
  const count = (list: NextStep[] | null, person: NextStep['person']) => (list === null ? null : list.filter(s => s.person === person).length)
  return { courseSign: count(w.courses, 'courseSign'), coursePublish: count(w.courses, 'coursePublish'), newsSign: count(w.news, 'newsSign'), newsPublish: count(w.news, 'newsPublish'), filmWatch: count(w.films, 'filmWatch'), shelfRead: count(w.shelf, 'shelfRead') }
}
