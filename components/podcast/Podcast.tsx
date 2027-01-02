// The podcast's pieces (release C4): the list, one episode with its player, its notes and its transcript, and the address for
// other apps. No state and no script: everything is made on the server, and the sound is asked for only when somebody plays it.
import Link from '@/components/QuietLink'
import { plannedDay } from '@/lib/course-planned-html'
import { londonDay } from '@/lib/news-public'
import { FEED_URL, clockOf, episodePath, paragraphsOf } from '@/lib/podcast/episode'
import type { Episode, EpisodeLink } from '@/lib/podcast/public'
import { PLACES, PODCAST_WORDING as W } from '@/lib/podcast/wording'

const CARD = 'bg-white border border-slate-200 rounded-2xl shadow-sm', LINK = 'font-medium text-navy-950 underline underline-offset-2 break-words'
export const dayOf = (at: string): string => plannedDay(londonDay(at)) || ''

/** The first paragraph of the show notes: what the episode is about. */
export const aboutOf = (notes: string): string => paragraphsOf(notes)[0]?.map(line => line.map(p => p.text).join('')).join(' ') ?? ''

export function Player({ episode }: { episode: Pick<Episode, 'title' | 'sound'> }) {
  return <audio className="w-full" controls preload="none" aria-label={W.player(episode.title)} src={episode.sound} />
}

/** `under`: the list stands under a heading of its own, so its titles are one level lower. */
export function EpisodeList({ episodes, under = false }: { episodes: readonly Episode[]; under?: boolean }) {
  const Title = under ? 'h3' : 'h2'
  return (
    <ul className="space-y-5">
      {episodes.map(e => (
        <li key={e.id} className={`${CARD} p-6`}>
          <p className="text-xs font-semibold text-gold-700"><time dateTime={londonDay(e.publishedAt)}>{dayOf(e.publishedAt)}</time> · {clockOf(e.seconds)}</p>
          {e.season && <p className="text-xs text-slate-600 mt-1">{W.season(e.season)}</p>}
          <Title className="font-display text-xl text-navy-950 leading-snug mt-2"><Link href={episodePath(e.slug)} className="hover:underline underline-offset-4">{e.title}</Link></Title>
          <p className="text-sm text-slate-700 leading-relaxed mt-2 mb-4">{aboutOf(e.notes)}</p>
          <Player episode={e} />
        </li>
      ))}
    </ul>
  )
}

/** On the page of a note or a lesson: the way to its episode (PG1). A link only; nothing is loaded and nothing is kept. */
export function ListenLink({ episode }: { episode: EpisodeLink | null }) {
  return episode && (
    <p className="mb-8 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700">
      <span className="font-semibold text-navy-950">{W.listen}</span>{' '}<Link href={episodePath(episode.slug)} className={LINK}>{episode.title}</Link>{' '}· {clockOf(episode.seconds)}
    </p>
  )
}

export function Notes({ notes }: { notes: string }) {
  return (
    <div className="space-y-4 text-slate-700 leading-relaxed">
      {paragraphsOf(notes).map((p, i) => (
        <p key={i} className="break-words">{p.map((line, j) => <span key={j}>{j > 0 && <br />}{line.map((x, k) => (x.href ? <a key={k} href={x.href} className={LINK}>{x.text}</a> : <span key={k}>{x.text}</span>))}</span>)}</p>
      ))}
    </div>
  )
}

export function OwnApp() {
  return (
    <section aria-labelledby="own-app" className={`${CARD} p-6`}>
      <h2 id="own-app" className="font-display text-lg text-navy-950 mb-2">{W.ownApp}</h2>
      {PLACES.length > 0 && <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm mb-3">{PLACES.map(p => <li key={p.address}><a href={p.address} target="_blank" rel="noopener noreferrer" className={LINK}>{p.name}<span className="sr-only"> (opens in a new tab)</span></a></li>)}</ul>}
      <p className="text-sm text-slate-700">{W.ownAppHelp}</p>
      <p className="text-sm mt-2 font-mono text-navy-950 break-all select-all">{FEED_URL}</p>
    </section>
  )
}

export function EpisodeBody({ episode }: { episode: Episode & { transcript: string } }) {
  return (
    <div className="space-y-6 min-w-0">
      <div className={`${CARD} p-6`}>
        <Player episode={episode} />
        <p className="text-xs text-slate-600 mt-3">{W.playerNote}</p>
        <p className="text-sm mt-2"><a href={episode.sound} className={LINK}>{W.file((episode.bytes / 1_000_000).toFixed(1))}</a></p>
      </div>
      <section aria-labelledby="about" className={`${CARD} px-5 py-6 sm:px-8 sm:py-8`}>
        <h2 id="about" className="font-display text-xl text-navy-950 mb-4">{W.about}</h2>
        <Notes notes={episode.notes} />
      </section>
      <section aria-labelledby="transcript" className={`${CARD} px-5 py-6 sm:px-8 sm:py-8`}>
        <h2 id="transcript" className="font-display text-xl text-navy-950 mb-4">{W.transcript}</h2>
        <div className="space-y-3 text-slate-700 leading-relaxed">{episode.transcript.split(/\n+/).filter(Boolean).map((line, i) => <p key={i} className="break-words">{line}</p>)}</div>
      </section>
    </div>
  )
}
