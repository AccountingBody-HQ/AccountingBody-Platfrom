// The News pages' one reader (release D1b). Server only: PUBLISHED and withdrawn items through the server client (the table
// has no browser rights), kept for an hour behind the cache guard (tag 'news', to be refreshed by every save of the News
// desk). It asks only for the columns a visitor may see: never the brief, the passages, the check or the name of the person
// who signed. A failed read is never kept, and the caller is told that it failed. No device storage, no personal data.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { blueprintFor, renderBlocks, sectionBlocks, sectionsFor, validateBlocks } from '@/lib/content-engine'
import { escapeHtml } from '@/lib/content-engine/render'
import { plannedLessonHtml } from '@/lib/course-planned-html'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export const NEWS_CACHE_TAG = 'news'
export const NEWS_HUB = '/news', NEWS_CORRECTIONS = '/news/corrections'
export const newsPath = (slug: string): string => `${NEWS_HUB}/${slug}`
/** The columns of an item that may leave the server. */
export const NEWS_COLUMNS = 'slug, kind, status, title, summary, sections, sources, happened_on, show_on_sites, corrections, interest, published_at'

export interface NewsSource { mark: string; title: string; publisher: string; address: string; readOn: string; official: boolean }
export interface NewsCorrection { on: string; text: string }
export interface NewsItem {
  slug: string; kind: 'analysis' | 'brief'; withdrawn: boolean; title: string; summary: string; html: string; sources: NewsSource[]
  happenedOn: string; publishedOn: string; publishedAt: string; corrections: NewsCorrection[]; interest: string; sites: string[]
}
type Row = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const listOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => typeof x === 'object' && x !== null) : [])
/** The London day of a moment, as YYYY-MM-DD. */
export function londonDay(at: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** The item's text as safe HTML: its own blueprint's sections in order, checked blocks only, each mark a link to the list of sources. */
function htmlOf(kind: 'analysis' | 'brief', sections: Row[], sources: readonly NewsSource[]): string {
  const wanted = sectionsFor(blueprintFor(kind === 'analysis' ? 'news-analysis' : 'news-brief')).filter(s => s.id !== 'sources-used')
  const html = wanted.flatMap(s => {
    const blocks = sectionBlocks(s.title, validateBlocks(sections.find(x => x.id === s.id)?.blocks, 'news').blocks)
    return blocks.length > 0 ? [`<h2>${escapeHtml(s.title)}</h2>\n${renderBlocks(blocks)}`] : []
  }).join('\n')
  return plannedLessonHtml(html, sources)
}

/** One row as the pages show it; null when it is not a whole, readable item. A withdrawn item keeps its title and its reasons, never its text. */
export function newsFromRow(r: Row): NewsItem | null {
  const kind = r.kind === 'analysis' || r.kind === 'brief' ? r.kind : null
  const slug = str(r.slug), title = str(r.title), publishedAt = str(r.published_at)
  if (!kind || !slug || !title || !publishedAt || (r.status !== 'published' && r.status !== 'withdrawn')) return null
  const withdrawn = r.status === 'withdrawn'
  const sources = listOf(r.sources).map(s => ({ mark: str(s.mark), title: str(s.title), publisher: str(s.publisher), address: str(s.address), readOn: str(s.readOn), official: s.kind === 'official' })).filter(s => /^s[1-9][0-9]?$/.test(s.mark) && s.title !== '')
  const html = withdrawn ? '' : htmlOf(kind, listOf(r.sections), sources)
  if (!withdrawn && html === '') return null
  const interest = str(r.interest).trim()
  return {
    slug, kind, withdrawn, title, summary: withdrawn ? '' : str(r.summary), html, sources: withdrawn ? [] : sources,
    happenedOn: str(r.happened_on), publishedOn: londonDay(publishedAt), publishedAt,
    corrections: listOf(r.corrections).map(c => ({ on: str(c.on), text: str(c.text) })).filter(c => c.text !== ''),
    interest: withdrawn || interest.toLowerCase() === 'none' ? '' : interest,
    sites: Array.isArray(r.show_on_sites) ? r.show_on_sites.filter((x): x is string => typeof x === 'string') : [],
  }
}

/** Every published or withdrawn item, the newest first. Throws on a failed read (an empty list is a real answer). */
export async function fetchNews(): Promise<NewsItem[]> {
  const { data, error } = await getServerSupabase('publicRead').from('news_items').select(NEWS_COLUMNS).in('status', ['published', 'withdrawn']).order('published_at', { ascending: false }).limit(1000)
  if (error || !Array.isArray(data)) throw Object.assign(new Error('the news could not be read'), { code: errorCode(error) })
  return (data as unknown as Row[]).map(newsFromRow).filter((n): n is NewsItem => n !== null)
}
const KEY = ['public-news']
const guardedNews = guardCachedRead(KEY, () => unstable_cache(() => withOneRetry(fetchNews), KEY, { revalidate: 3600, tags: [NEWS_CACHE_TAG] })())

/** The items of one site and whether the read worked (`ok` false: the list is empty because it failed). Never throws. */
export const readNews = cache(async (site: 'ab' | 'et'): Promise<{ list: NewsItem[]; ok: boolean }> => {
  try {
    return { list: (await guardedNews()).filter(n => n.sites.includes(site)), ok: true }
  } catch (error) {
    console.error('[news] read failed:', errorCode(error))
    reportServerError('news read failed', error, { area: 'public' })
    return { list: [], ok: false }
  }
})
/** Whether a site has an item to read: every way in (footer, sitemap, the section itself) opens only then. Never throws. */
export async function newsShown(site: 'ab' | 'et'): Promise<boolean> {
  return (await readNews(site)).list.some(n => !n.withdrawn)
}
