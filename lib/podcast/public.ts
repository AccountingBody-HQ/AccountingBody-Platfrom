// The podcast's one public reader (release C4; Accounting Body only). Server only: published episodes through the server
// client, kept for an hour behind the cache guard (tag 'podcast', refreshed by every save of the desk). A failed read is never
// kept, and the caller is told that it failed. No device storage, nothing of a visitor is read.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import type { Season } from './episode'

export const PODCAST_CACHE_TAG = 'podcast'
/** An episode as a list and the feed show it: without its transcript, so that hundreds stay small. */
export interface Episode { id: string; slug: string; title: string; notes: string; sound: string; bytes: number; seconds: number; publishedAt: string; changedAt: string; season: Season | null }
type Row = Record<string, unknown>
const LIST = 'id, slug, title, notes, public_address, bytes, seconds, published_at, updated_at, season, season_name, season_place'

export function episodeFromRow(r: Row): Episode | null {
  const text = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : ''), bytes = Number(r.bytes), seconds = Number(r.seconds)
  const season = typeof r.season === 'number' && typeof r.season_place === 'number' && text('season_name') ? { no: r.season, name: text('season_name'), place: r.season_place } : null
  const e = { id: text('id'), slug: text('slug'), title: text('title'), notes: text('notes'), sound: text('public_address'), bytes, seconds, publishedAt: text('published_at'), changedAt: text('updated_at'), season }
  return e.id && e.slug && e.title && e.notes && e.sound.startsWith('https://') && bytes > 0 && seconds > 0 && !Number.isNaN(Date.parse(e.publishedAt)) ? e : null
}

const failed = (error: unknown) => Object.assign(new Error('the podcast could not be read'), { code: errorCode(error) })
const table = () => getServerSupabase('publicRead').from('media_items')
/** Every published episode, the newest first. Throws on a failed read (an empty list is a real answer). */
export async function fetchEpisodes(): Promise<Episode[]> {
  const { data, error } = await table().select(LIST).eq('kind', 'episode').eq('state', 'published').order('published_at', { ascending: false }).limit(1000)
  if (error || !Array.isArray(data)) throw failed(error)
  return (data as unknown as Row[]).map(episodeFromRow).filter((e): e is Episode => e !== null)
}
/** Whether an episode ever stood: a show that apps follow keeps its feed, also when its only episode is taken off (P1Z). */
export async function fetchEver(): Promise<boolean> {
  const { data, error } = await table().select('id').eq('kind', 'episode').limit(1)
  if (error || !Array.isArray(data)) throw failed(error)
  return data.length > 0
}
/** The transcript of one episode that stands in the list; one that cannot be read is a failure. */
export async function fetchTranscript(id: string): Promise<string> {
  const { data, error } = await table().select('transcript').eq('id', id).eq('state', 'published').limit(1).maybeSingle()
  const text = (data as Row | null)?.transcript
  if (error || typeof text !== 'string' || text === '') throw failed(error)
  return text
}
const KEY = ['public-podcast-list-seasons'], OF_KEY = ['public-podcast-of'], TEXT_KEY = ['public-podcast-transcript'], KEPT = { revalidate: 3600, tags: [PODCAST_CACHE_TAG] }
const guardedList = guardCachedRead(KEY, () => unstable_cache(() => withOneRetry(fetchEpisodes), KEY, KEPT)())
const guardedText = guardCachedRead(TEXT_KEY, (id: string) => unstable_cache((i: string) => withOneRetry(() => fetchTranscript(i)), TEXT_KEY, KEPT)(id))

function told(error: unknown): void {
  console.error('[podcast] read failed:', errorCode(error))
  reportServerError('podcast read failed', error, { area: 'public' })
}
/** The episodes and whether the read worked (`ok` false: the list is empty because it failed). Never throws. */
export const readEpisodes = cache(async (): Promise<{ list: Episode[]; ok: boolean }> => {
  try { return { list: await guardedList(), ok: true } } catch (error) { told(error); return { list: [], ok: false } }
})
/** One episode with its transcript: null when none stands at that address. The list is asked first, so an invented address reads nothing. Never throws. */
export const readEpisode = cache(async (slug: string): Promise<{ episode: (Episode & { transcript: string }) | null; ok: boolean }> => {
  const { list, ok } = await readEpisodes(), found = list.find(e => e.slug === slug)
  if (!ok || !found) return { episode: null, ok }
  try { return { episode: { ...found, transcript: await guardedText(found.id) }, ok: true } } catch (error) { told(error); return { episode: null, ok: false } }
})
/** An episode as the page of its text names it (PG1). */
export interface EpisodeLink { of: string; slug: string; title: string; seconds: number }
/** Which notes and lessons have an episode: ONE small read an hour for the whole site, the newest first. */
export async function fetchEpisodeLinks(): Promise<EpisodeLink[]> {
  const { data, error } = await table().select('made_from, slug, title, seconds').eq('kind', 'episode').eq('state', 'published').not('made_from', 'is', null).order('published_at', { ascending: false }).limit(1000)
  if (error || !Array.isArray(data)) throw failed(error)
  return (data as unknown as Row[]).flatMap(r => (typeof r.made_from === 'string' && typeof r.slug === 'string' && typeof r.title === 'string' && Number(r.seconds) > 0 ? [{ of: r.made_from, slug: r.slug, title: r.title, seconds: Number(r.seconds) }] : []))
}
const guardedLinks = guardCachedRead(OF_KEY, () => unstable_cache(() => withOneRetry(fetchEpisodeLinks), OF_KEY, KEPT)())
/** The newest episode made from this note or lesson, or none. A page never fails for it: a failed read is reported and the page stands without the link. */
export const episodeOf = cache(async (articleId: string | undefined, isEthioTax: boolean): Promise<EpisodeLink | null> => {
  if (!articleId || isEthioTax) return null
  try { return (await guardedLinks()).find(e => e.of === articleId) ?? null } catch (error) { told(error); return null }
})
/** Whether there is an episode to hear: every way in (footer, sitemap) opens only then. Never throws. */
export const podcastShown = async (): Promise<boolean> => (await readEpisodes()).list.length > 0
