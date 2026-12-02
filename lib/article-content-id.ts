// The next study note ID, AB-ART-<five digits>: one more than the highest
// AB-ART ID in the articles table. Used by the article publish route and the
// Content Studio's note publish (E3), so both number notes the same way.
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkRead } from '@/lib/db-check'

export type NextContentId = { ok: true; contentId: string } | { ok: false }

/** The ID after `last` (null or an unexpected value → AB-ART-00001). */
export function contentIdAfter(last: unknown): string {
  let nextNum = 1
  if (typeof last === 'string') {
    const match = last.match(/AB-ART-(\d+)$/)
    if (match) nextNum = parseInt(match[1], 10) + 1
  }
  return 'AB-ART-' + String(nextNum).padStart(5, '0')
}

export async function nextArticleContentId(supabase: SupabaseClient, label: string): Promise<NextContentId> {
  const lastRead = checkRead(
    await supabase
      .from('articles')
      .select('content_id')
      .like('content_id', 'AB-ART-%')
      .order('content_id', { ascending: false })
      .limit(1)
      .maybeSingle(),
    label,
  )
  if (!lastRead.ok) return { ok: false }
  return { ok: true, contentId: contentIdAfter(lastRead.data?.content_id) }
}
