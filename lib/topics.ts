// TP-1 (D602, D607): the topic list for the Content Studio's writer. Server only.
//
// readTopicChoices() gives the shown topics (address and subject), cached for
// an hour behind the cache guard (tag 'topics', refreshed by every admin topic
// save). A failed read is never cached and never stops the Studio: the writer
// is then simply not asked for topics (the note is published untagged and
// counted on the admin Subjects screen).
import { cache } from 'react'
import { revalidateTag, unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import type { TopicChoice } from '@/lib/content-engine/types'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { TOPIC_COLUMNS, sortTopics, topicFromRow, type Topic } from '@/lib/topics-rules'

export const TOPICS_CACHE_TAG = 'topics'

/** The shown topics as the writer's choices. Throws on a failed read. */
export async function fetchTopicChoices(): Promise<TopicChoice[]> {
  const { data, error, status } = await getServerSupabase('admin')
    .from('study_topics')
    .select(TOPIC_COLUMNS)
    .eq('shown', true)
    .limit(5000)
  if (error) throw new Error(`fetchTopicChoices: study_topics query failed (status ${status})`)
  const topics = sortTopics(((data ?? []) as unknown[]).map(topicFromRow).filter((t): t is Topic => t !== null && t.shown))
  return topics.map(t => ({ slug: t.slug, subject: t.subjectSlug }))
}

const TOPICS_KEY = ['study-topic-choices']

const guardedTopics = guardCachedRead(TOPICS_KEY, () =>
  unstable_cache(() => withOneRetry(fetchTopicChoices), TOPICS_KEY, { revalidate: 3600, tags: [TOPICS_CACHE_TAG] })()
)

/** The writer's topic choices; [] when they cannot be read (no topics are asked for). */
export const readTopicChoices = cache(async (): Promise<TopicChoice[]> => {
  try {
    return await guardedTopics()
  } catch (error) {
    console.error('readTopicChoices error:', errorCode(error))
    reportServerError('admin topic choices read failed', error, { area: 'admin' })
    return []
  }
})

/** After an admin topic save: the Studio reads the new list at once. Never throws (the save is already done). */
export function refreshTopicsCache(): void {
  try {
    revalidateTag(TOPICS_CACHE_TAG, { expire: 0 })
  } catch (error) {
    console.error('topics cache refresh failed')
    reportServerError('admin topics cache refresh failed', error, { area: 'admin' })
  }
}
