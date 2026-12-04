// Question explainers (D401): one public teaching page per practice question,
// at /practice-questions/<set slug>/explained/<explainer slug>. The page's home
// site is never stored: an explainer follows its practice set, which follows
// its study note (D396), so lib/canonical.ts questionSetOwner decides it.
//
// The public read is cached like the practice set page's reads (lib/db.ts):
// unstable_cache for an hour behind the cache guard, react's cache() outside
// so the metadata and the page share one read. A failure is thrown, never
// stored; a genuine "no such published explainer" (null) is.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

/** The address of an explainer page. */
export function explainerPath(setSlug: string, explainerSlug: string): string {
  return `/practice-questions/${setSlug}/explained/${explainerSlug}`
}

/** An explainer slug as stored (lowercase words joined by hyphens, at most 100 characters), or null. */
export function normaliseExplainerSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  return raw.length <= 100 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw) ? raw : null
}

export interface PublicExplainer {
  id:           string
  question_id:  string
  set_id:       string
  slug:         string
  title:        string
  summary:      string
  content:      string
  published_at: string | null
  updated_at:   string | null
}

const PUBLIC_EXPLAINER_COLUMNS = 'id, question_id, set_id, slug, title, summary, content, published_at, updated_at'

function readFailed(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

/** The published explainer of a set at a slug, or null. Throws on a failed read. */
export async function getPublishedExplainer(setId: string, slug: string): Promise<PublicExplainer | null> {
  const { data, error, status } = await getServerSupabase('publicRead')
    .from('question_explainers')
    .select(PUBLIC_EXPLAINER_COLUMNS)
    .eq('set_id', setId)
    .eq('slug', slug)
    .eq('status', 'published')
    .limit(1)
    .maybeSingle()
  if (error) throw readFailed(`getPublishedExplainer: question_explainers query failed (status ${status})`, error)
  return (data as PublicExplainer | null) ?? null
}

const PUBLIC_EXPLAINER_KEY = ['public-explainer-by-set-and-slug']

const guardedPublicExplainer = guardCachedRead(PUBLIC_EXPLAINER_KEY, (setId: string, slug: string) =>
  unstable_cache(getPublishedExplainer, PUBLIC_EXPLAINER_KEY, {
    revalidate: 3600,
    tags: ['question-explainers', `question-explainers-set:${setId}`],
  })(setId, slug)
)

export const getPublicExplainer = cache(async (setId: string, slug: string): Promise<PublicExplainer | null> =>
  guardedPublicExplainer(setId, slug)
)

export interface SitemapExplainer {
  set_id:     string
  slug:       string
  updated_at: string | null
}

// ── Links from the practice set page (E4b-3, D401) ───────────────────────────

/** One published explainer of a set: its question and its address part. */
export interface ExplainerLink {
  question_id: string
  slug:        string
}

/** The published explainers of a set (question id and slug only), or []. Throws on a failed read. */
export async function getPublishedExplainerLinks(setId: string): Promise<ExplainerLink[]> {
  const { data, error, status } = await getServerSupabase('publicRead')
    .from('question_explainers')
    .select('question_id, slug')
    .eq('set_id', setId)
    .eq('status', 'published')
  if (error) throw readFailed(`getPublishedExplainerLinks: question_explainers query failed (status ${status})`, error)
  return ((data ?? []) as Record<string, unknown>[])
    .filter((r): r is Record<string, unknown> & ExplainerLink => typeof r.question_id === 'string' && normaliseExplainerSlug(r.slug) !== null)
    .map(r => ({ question_id: r.question_id, slug: r.slug }))
}

const PUBLIC_EXPLAINER_LINKS_KEY = ['public-explainer-links-by-set']

const guardedPublicExplainerLinks = guardCachedRead(PUBLIC_EXPLAINER_LINKS_KEY, (setId: string) =>
  unstable_cache(getPublishedExplainerLinks, PUBLIC_EXPLAINER_LINKS_KEY, {
    revalidate: 3600,
    tags: ['question-explainers', `question-explainers-set:${setId}`],
  })(setId)
)

/**
 * The links are secondary on the practice set page: a failed read is logged
 * and reported, and the quiz shows without them (the failure is never cached).
 */
export const getPublicExplainerLinks = cache(async (setId: string): Promise<ExplainerLink[]> => {
  try {
    return await guardedPublicExplainerLinks(setId)
  } catch (error) {
    console.error('getPublicExplainerLinks error:', errorCode(error))
    reportServerError('explainer links read failed', error, { area: 'public' })
    return []
  }
})

/** Each explained question's page address, by question id. */
export function explainerHrefs(setSlug: string, links: readonly ExplainerLink[]): Record<string, string> {
  const hrefs: Record<string, string> = {}
  for (const link of links) hrefs[link.question_id] = explainerPath(setSlug, link.slug)
  return hrefs
}
