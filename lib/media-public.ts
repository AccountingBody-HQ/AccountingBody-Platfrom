// The video a visitor finds on a note's or a lesson's page (release C1): the newest published record of that very item.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { youtubeIdOf } from '@/lib/media-video'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export interface PublicVideo { id: string; seconds: number; transcript: string; since: string }

export async function readVideoOf(articleId: string): Promise<PublicVideo | null> {
  const { data, error } = await getServerSupabase('publicRead').from('media_items').select('public_address, seconds, transcript, created_at')
    .eq('made_from', articleId).eq('kind', 'lesson-video').eq('state', 'published').order('created_at', { ascending: false }).limit(1)
  if (error) throw new Error(`video could not be read (${errorCode(error)})`)
  const row = (data ?? [])[0] as { public_address: unknown; seconds: unknown; transcript: unknown; created_at: unknown } | undefined
  const id = youtubeIdOf(row?.public_address)
  // A record without its words or its length is not shown: neither is ever guessed.
  if (!row || !id || typeof row.seconds !== 'number' || typeof row.transcript !== 'string' || row.transcript.trim() === '') return null
  return { id, seconds: row.seconds, transcript: row.transcript, since: String(row.created_at) }
}

/** Which items have a video at all: ONE small read an hour for the whole site, so the thousands of notes without one ask nothing more. */
export async function readVideoIndex(): Promise<string[]> {
  const { data, error } = await getServerSupabase('publicRead').from('media_items').select('made_from').eq('kind', 'lesson-video').eq('state', 'published').order('created_at', { ascending: false }).limit(1000)
  if (error) throw new Error(`videos could not be listed (${errorCode(error)})`)
  return Array.from(new Set(((data ?? []) as { made_from: unknown }[]).map(r => String(r.made_from))))
}

const INDEX_KEY = ['public-video-index'], VIDEO_KEY = ['public-video-of']
const guardedIndex = guardCachedRead(INDEX_KEY, () => unstable_cache(readVideoIndex, INDEX_KEY, { revalidate: 3600, tags: ['media'] })())
const guarded = guardCachedRead(VIDEO_KEY, (articleId: string) => unstable_cache(readVideoOf, VIDEO_KEY, { revalidate: 3600, tags: ['media', `media:${articleId}`] })(articleId))

/** The video of a page, or none. A page never fails for its video: a failed read is reported and the page stands without it. */
export const videoOf = cache(async (articleId: string | undefined): Promise<PublicVideo | null> => {
  if (!articleId) return null
  try {
    return (await guardedIndex()).includes(articleId) ? await guarded(articleId) : null
  } catch (error) {
    console.error('video read failed:', errorCode(error))
    reportServerError('video read failed', error, { area: 'public' })
    return null
  }
})
