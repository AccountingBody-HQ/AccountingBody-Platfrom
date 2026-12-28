// The News pages' one reader (releases D1b, D1c). Server only: PUBLISHED and withdrawn items through the server client (the table
// has no browser rights), kept for an hour behind the cache guard (tag 'news', refreshed by every save of the News
// desk that a visitor sees). Three reads: whether there is an item (every page of the site asks), the list without its texts,
// and one item whole. It asks only for the columns a visitor may see: never the brief, the passages, the check or the name of the person
// who signed. A failed read is never kept, and the caller is told that it failed. No device storage, nothing of a visitor is read;
// an item may name persons of public life, with their role.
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

/** The list's columns: no text, no source, so that a list of hundreds stays small. */
export const NEWS_LIST_COLUMNS = 'slug, kind, status, title, summary, happened_on, show_on_sites, corrections, published_at'

export interface NewsSource { mark: string; title: string; publisher: string; address: string; readOn: string; official: boolean }
export interface NewsCorrection { on: string; text: string }
export interface NewsEntry {
  slug: string; kind: 'analysis' | 'brief'; withdrawn: boolean; title: string; summary: string
  happenedOn: string; publishedOn: string; publishedAt: string; corrections: NewsCorrection[]; sites: string[]
}
export interface NewsItem extends NewsEntry { html: string; sources: NewsSource[]; interest: string }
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

/** One row as a list shows it; null when it is no item a visitor may see. A withdrawn item keeps its title and its reasons, never its summary. */
export function entryFromRow(r: Row): NewsEntry | null {
  const kind = r.kind === 'analysis' || r.kind === 'brief' ? r.kind : null
  const slug = str(r.slug), title = str(r.title), publishedAt = str(r.published_at)
  if (!kind || !slug || !title || !publishedAt || (r.status !== 'published' && r.status !== 'withdrawn')) return null
  const withdrawn = r.status === 'withdrawn'
  return {
    slug, kind, withdrawn, title, summary: withdrawn ? '' : str(r.summary),
    happenedOn: str(r.happened_on), publishedOn: londonDay(publishedAt), publishedAt,
    corrections: listOf(r.corrections).map(c => ({ on: str(c.on), text: str(c.text) })).filter(c => c.text !== ''),
    sites: Array.isArray(r.show_on_sites) ? r.show_on_sites.filter((x): x is string => typeof x === 'string') : [],
  }
}
/** One row as its page shows it; null when it is not a whole, readable item. A withdrawn item has no text and no sources. */
export function newsFromRow(r: Row): NewsItem | null {
  const entry = entryFromRow(r)
  if (!entry) return null
  if (entry.withdrawn) return { ...entry, html: '', sources: [], interest: '' }
  const sources = listOf(r.sources).map(s => ({ mark: str(s.mark), title: str(s.title), publisher: str(s.publisher), address: str(s.address), readOn: str(s.readOn), official: s.kind === 'official' })).filter(s => /^s[1-9][0-9]?$/.test(s.mark) && s.title !== '')
  const html = htmlOf(entry.kind, listOf(r.sections), sources), interest = str(r.interest).trim()
  return html === '' ? null : { ...entry, html, sources, interest: /^none\.?$/i.test(interest) ? '' : interest }
}

const failed = (error: unknown) => Object.assign(new Error('the news could not be read'), { code: errorCode(error) })
const table = () => getServerSupabase('publicRead').from('news_items')
const SEEN = ['published', 'withdrawn']
/** Every published or withdrawn item without its text, the newest first. Throws on a failed read (an empty list is a real answer). */
export async function fetchNews(): Promise<NewsEntry[]> {
  const { data, error } = await table().select(NEWS_LIST_COLUMNS).in('status', SEEN).order('published_at', { ascending: false }).limit(1000)
  if (error || !Array.isArray(data)) throw failed(error)
  return (data as unknown as Row[]).map(entryFromRow).filter((n): n is NewsEntry => n !== null)
}
/** One item whole. An item that stands in the list and cannot be shown is a failure, never "not found". */
export async function fetchNewsItem(slug: string): Promise<NewsItem> {
  const { data, error } = await table().select(NEWS_COLUMNS).in('status', SEEN).eq('slug', slug).limit(1).maybeSingle()
  const item = error || !data ? null : newsFromRow(data as unknown as Row)
  if (!item) throw failed(error)
  return item
}
/** Whether a site has a published item. */
export async function fetchNewsShown(site: string): Promise<boolean> {
  const { data, error } = await table().select('slug').eq('status', 'published').contains('show_on_sites', [site]).limit(1)
  if (error || !Array.isArray(data)) throw failed(error)
  return data.length > 0
}
const KEY = ['public-news-list'], ITEM_KEY = ['public-news-item'], SHOWN_KEY = ['public-news-shown']
const KEPT = { revalidate: 3600, tags: [NEWS_CACHE_TAG] }
const guardedNews = guardCachedRead(KEY, () => unstable_cache(() => withOneRetry(fetchNews), KEY, KEPT)())
const guardedItem = guardCachedRead(ITEM_KEY, (slug: string) => unstable_cache((s: string) => withOneRetry(() => fetchNewsItem(s)), ITEM_KEY, KEPT)(slug))
const guardedShown = guardCachedRead(SHOWN_KEY, (site: string) => unstable_cache((s: string) => withOneRetry(() => fetchNewsShown(s)), SHOWN_KEY, KEPT)(site))

function told(error: unknown): void {
  console.error('[news] read failed:', errorCode(error))
  reportServerError('news read failed', error, { area: 'public' })
}
/** The items of one site and whether the read worked (`ok` false: the list is empty because it failed). Never throws. */
export const readNews = cache(async (site: 'ab' | 'et'): Promise<{ list: NewsEntry[]; ok: boolean }> => {
  try {
    return { list: (await guardedNews()).filter(n => n.sites.includes(site)), ok: true }
  } catch (error) {
    told(error)
    return { list: [], ok: false }
  }
})
/** One item of one site: null when the site has none at that address. The list is asked first, so an invented address reads nothing. Never throws. */
export const readNewsItem = cache(async (site: 'ab' | 'et', slug: string): Promise<{ item: NewsItem | null; ok: boolean }> => {
  const { list, ok } = await readNews(site)
  if (!ok || !list.some(n => n.slug === slug)) return { item: null, ok }
  try {
    return { item: await guardedItem(slug), ok: true }
  } catch (error) {
    told(error)
    return { item: null, ok: false }
  }
})
/** Whether a site has an item to read: every way in (footer, sitemap) opens only then. Never throws. */
export async function newsShown(site: 'ab' | 'et'): Promise<boolean> {
  try {
    return await guardedShown(site)
  } catch (error) {
    told(error)
    return false
  }
}
