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
/** At most this many films are looked up at YouTube in one run; the others have their turn an hour later. */
export const FILMS_A_RUN = 8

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

export async function filmsOntoPages(act: (action: string, tag: unknown) => Promise<Done> = actOnVideo): Promise<FilmPages> {
  const res = await handleVideoList()
  const line = res.ok ? await res.json() as VideoLine : null
  if (!line?.on) return { looked: null, placed: 0, waiting: 0 }
  let looked = 0, placed = 0, waiting = 0
  for (const v of filmsWithPage(line.videos)) {
    if (looked >= FILMS_A_RUN) break
    if ((await pageWaits(v)) !== true) continue
    looked += 1
    if ((await act('on-note', v.tag)).status === 200) placed += 1; else waiting += 1
  }
  return { looked, placed, waiting }
}
