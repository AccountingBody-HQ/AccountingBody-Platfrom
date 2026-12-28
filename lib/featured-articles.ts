import { unstable_cache } from 'next/cache'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { guardCachedRead } from '@/lib/cache-guard'
import { getLatestForSite } from '@/lib/articles-list'

export interface FeaturedArticle {
  id:              string
  title:           string
  slug:            string
  excerpt?:        string
  category?:       string
  category_title?: string
  exam_body?:      string[]
  read_time?:      number
  published_at?:   string
  /** The item's own address when it is no article (a news item, D1D). */
  href?:           string
}

// The home "Latest from …" section shows eight items (LF-3, D513: a lead,
// four in "Most recent" and three more).
export const HOME_LATEST_COUNT = 8

// Same small rule as readProblem in lib/db.ts (private there): a real Error
// with fixed text and the database's short code only.
function readProblem(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

// The query itself. A failure throws, so unstable_cache stores nothing; a
// genuine empty result is an empty list and is stored like any other answer.
async function fetchFeaturedArticles(siteCode: 'ab' | 'et'): Promise<FeaturedArticle[]> {
  const supabase = getServerSupabase('publicRead')
  const { data, error, status } = await supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at')
    .eq('status', 'published')
    .contains('show_on_sites', [siteCode])
    .order('published_at', { ascending: false })
    .limit(HOME_LATEST_COUNT)
  if (error) throw readProblem(`getFeaturedArticlesForSite: articles query failed (status ${status})`, error)
  if (!data) return []
  return data as FeaturedArticle[]
}

// Cached for an hour per site, as the other public article reads are, so the
// home page does not wait on the database for every visit. A new article can
// take up to an hour to appear here (FINDINGS DU).
const FEATURED_KEY = ['featured-articles', 'published']
const cachedFeaturedArticles = guardCachedRead(FEATURED_KEY, (siteCode: 'ab' | 'et') =>
  unstable_cache(fetchFeaturedArticles, FEATURED_KEY, {
    revalidate: 3600,
    tags: ['articles', `featured-articles:${siteCode}`],
  })(siteCode)
)

// The newest published articles (HOME_LATEST_COUNT) for the home page of one site.
// The home page must keep rendering, so a failed read is reported with a
// fixed label and answers an empty list; it is never thrown. A genuine empty
// result is not a failure and is not reported.
export async function getFeaturedArticlesForSite(siteCode: 'ab' | 'et'): Promise<FeaturedArticle[]> {
  try {
    return await cachedFeaturedArticles(siteCode)
  } catch (error) {
    reportServerError('home featured articles read failed', error, { area: 'public' })
    return []
  }
}


// LF-1 (D499): the items labelled "Latest" lead, newest first (at most four);
// the rest of the places are filled with the newest articles, each item once,
// so the section is never short while few items are labelled.
export function topUpLatest<T extends { id: string }>(latest: T[], newest: T[], count = HOME_LATEST_COUNT): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of [...latest.slice(0, count), ...newest]) {
    if (out.length >= count) break
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

// The home page's "Latest from ..." section of one site (LF-1, D499; LF-3,
// D513): the items labelled "Latest" first, topped up with the newest
// published articles (HOME_LATEST_COUNT in all). `news` is true when at least
// one labelled item is shown; while it is false the section shows its honest
// "New study notes" state (D508). The home page must keep rendering, so a
// failed read of the labelled items is reported with its own fixed label and
// the section shows the newest articles as study notes; it is never thrown.
export async function getHomeLatestFront(siteCode: 'ab' | 'et'): Promise<{ items: FeaturedArticle[]; news: boolean; labelled: number }> {
  const newest = await getFeaturedArticlesForSite(siteCode)
  let latest: FeaturedArticle[] = []
  try {
    latest = await getLatestForSite(siteCode)
  } catch (error) {
    reportServerError('home latest articles read failed', error, { area: 'public' })
  }
  const items = topUpLatest(latest, newest)
  const marked = new Set(latest.map(a => a.id)), labelled = items.filter(a => marked.has(a.id)).length
  return { items, news: labelled > 0, labelled }
}

export async function getHomeLatestForSite(siteCode: 'ab' | 'et'): Promise<FeaturedArticle[]> {
  return (await getHomeLatestFront(siteCode)).items
}
