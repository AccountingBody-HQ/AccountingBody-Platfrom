// Pure helpers of the podcast's desk (release C4). Runs in the browser; nothing here asks the server or keeps anything on the device.
import type { MadeVideo } from '@/lib/content-studio/video-line'
import type { DeskEpisode, FeedState } from '@/lib/podcast/admin'
import { clockOf, notesOf, seasonOf, titleOf, transcriptOf } from '@/lib/podcast/episode'
import { PODCAST_WORDING } from '@/lib/podcast/wording'

export interface Texts { title: string; notes: string; transcript: string; season: string }
export interface Desk { on: boolean; episodes: DeskEpisode[]; /** Whether the feed apps read holds them (P1Z). */ feed: FeedState }

/** The three files of the maker that an episode is published from: an episode's own, or a film's, whose words are its captions (PG1). null for anything else: a lesson's video has an episode of its own. */
export function episodeFiles(video: MadeVideo): { sound: number; pack: number; transcript: number; captions: boolean } | null {
  const film = video.name.endsWith('-documentary') || (video.name.endsWith('-news') && video.from.length === 0)
  if (!video.good || !(film || video.name.endsWith('-episode'))) return null
  const sound = video.files.find(f => f.kind === 'sound'), pack = video.files.find(f => f.kind === 'texts'), transcript = video.files.find(f => (film ? f.kind === 'captions' : f.name.endsWith('-transcript.txt')))
  return sound && pack && transcript ? { sound: sound.id, pack: pack.id, transcript: transcript.id, captions: film } : null
}
/** The first text that cannot be kept as it stands, or null when all three can. */
export const lacking = (t: Texts): keyof Texts | null => (!titleOf(t.title) ? 'title' : !notesOf(t.notes) ? 'notes' : !transcriptOf(t.transcript) ? 'transcript' : seasonOf(t.season) === null ? 'season' : null)
export const changed = (a: Texts, b: Texts): boolean => a.title !== b.title || a.notes !== b.notes || a.transcript !== b.transcript || a.season !== b.season
export const factsOf = (e: Pick<DeskEpisode, 'seconds' | 'on' | 'season'>): string => {
  const d = new Date(e.on)
  return [Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }), clockOf(e.seconds), e.season ? PODCAST_WORDING.season(e.season) : ''].filter(Boolean).join(' · ')
}
