// A film goes onto its own page by itself (FM1). A person watches a lesson's film on YouTube and makes it public THERE: that is
// the decision. Until now the same person then had to come back and press "Show it on …" here. The host's timetable looks once
// an hour instead and does that last press, with every rule of the press itself (video-publish.ts): the film is finished, no newer
// one stands, its page is public, its text was not changed since, and YouTube says that everybody can see it.
// It never acts where a person decided something: a page that shows a film keeps it, and a film that was taken off a page is
// not put back. Those, and a film of which YouTube does not say whether it is public or "Unlisted", wait for the press.
import { noteById } from '@/lib/media-record'
import { newerStands, noteOfMade, youtubeAddress } from '@/lib/media-video'
import { checkRead } from '@/lib/db-check'
import { getServerSupabase } from '@/lib/supabase-server'
import { handleVideoList, type MadeVideo, type VideoLine } from './video-line'
import { actOnVideo, type Done } from './video-publish'

export interface FilmPages { /** null: the maker's list could not be read, or there is no key for it. */ looked: number | null; placed: number; waiting: number }
/** At most this many films are looked up at YouTube in one run; the others have their turn in the next hours. */
export const FILMS_A_RUN = 8
/** The maker's list comes in pages of twenty of every kind; a lesson's film may stand far behind shorts and episodes. */
const PAGES = 6

/** The lesson films that stand on YouTube and have one page of their own; the newest of each name. */
export const filmsWithPage = (videos: readonly MadeVideo[]): MadeVideo[] => videos.filter(v => v.good && v.youtube !== null && v.clock !== null && noteOfMade(v) !== null && !newerStands(v, videos))

/** Whether the page waits for its first film: none stands there, and this one was never taken off. null when that is not known or the page is not public. */
export async function pageWaits(v: MadeVideo): Promise<boolean | null> {
  const found = await noteById(noteOfMade(v))
  if (!found.ok) return null
  const read = checkRead(await getServerSupabase('cron').from('media_items').select('state, public_address').eq('made_from', found.note.id).eq('kind', 'lesson-video').in('state', ['published', 'withdrawn']).limit(200), 'film pages: films of a page')
  if (!read.ok || !Array.isArray(read.data)) return null
  return !(read.data as { state: string; public_address: string | null }[]).some(m => m.state === 'published' || m.public_address === youtubeAddress(v.youtube as string))
}

/** Every film of the maker, as far back as PAGES go; null when one page could not be read: a part of the list could hide that a newer film stands. */
async function allFilms(): Promise<MadeVideo[] | null> {
  const all: MadeVideo[] = []
  for (let page = 1; page <= PAGES; page++) {
    const res = await handleVideoList(page), line = res.ok ? await res.json() as VideoLine : null
    if (!line?.on) return null
    all.push(...line.videos.filter(v => !all.some(x => x.tag === v.tag)))
    if (!line.more) break
  }
  return all
}
/** A few of the films that wait, another few each hour: films that cannot go on (still private, a changed text) never hold back the ones behind them. */
export const turnOf = <T>(waits: readonly T[], hour: number): T[] => {
  if (waits.length <= FILMS_A_RUN) return [...waits]
  const from = (hour * FILMS_A_RUN) % waits.length
  return [...waits.slice(from), ...waits.slice(0, from)].slice(0, FILMS_A_RUN)
}

export async function filmsOntoPages(act: (action: string, tag: unknown) => Promise<Done> = actOnVideo, now = Date.now()): Promise<FilmPages> {
  const all = await allFilms()
  if (!all) return { looked: null, placed: 0, waiting: 0 }
  const waits: MadeVideo[] = []
  for (const v of filmsWithPage(all)) if ((await pageWaits(v)) === true) waits.push(v)
  const look = turnOf(waits, Math.floor(now / 3_600_000))
  let placed = 0
  for (const v of look) if ((await act('on-note', v.tag)).status === 200) placed += 1
  return { looked: look.length, placed, waiting: waits.length - placed }
}
