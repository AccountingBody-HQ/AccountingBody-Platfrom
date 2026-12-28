// The News pages' items beside the site's other content (release D1D; Accounting Body only): in the site search and in the
// home page's "Latest from …". Both read the one kept list of lib/news-public (its texts are not in it), show no withdrawn
// item, and show nothing at all until an item is published. Never throws: a failed read is reported by the reader itself.
import type { FeaturedArticle } from '@/lib/featured-articles'
import { newsPath, readNews, type NewsEntry } from '@/lib/news-public'
import { NEWS_WORDING as W } from '@/lib/news-wording'

/** The most news one search shows, and how long a search or the home page waits for it. */
export const NEWS_FOUND_MOST = 20, NEWS_WAIT_MS = 1500
/** News stands on the home page for this many days, and takes at most this many of its places. */
export const NEWS_FRONT_DAYS = 30, NEWS_FRONT_MOST = 4

/** The list of the News pages, or an empty one when it does not come in time: no page and no search waits for it longer. */
export async function newsInTime(): Promise<NewsEntry[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<NewsEntry[]>(done => { timer = setTimeout(() => done([]), NEWS_WAIT_MS) })
  const list = await Promise.race([readNews('ab').then(r => r.list), late])
  clearTimeout(timer)
  return list
}
/** The published items whose title or summary holds every word, the newest first. `words`: as the search makes them. */
export async function findNews(words: readonly string[]): Promise<NewsEntry[]> {
  return (await newsInTime()).filter(n => { const text = `${n.title} ${n.summary}`.toLowerCase(); return !n.withdrawn && words.every(w => text.includes(w)) }).slice(0, NEWS_FOUND_MOST)
}

export interface HomeFront { items: FeaturedArticle[]; news: boolean; /** How many of the first items lead the section: those with the "Latest" label, and the news once it is among them. */ labelled: number }
/** The home page's items with the news of the last days: news and labelled items lead together, the newest first; the others follow, and the last of them make room, so that the number of places stays. */
export function withNews(front: HomeFront, list: readonly NewsEntry[], now: Date): HomeFront & { newsPages: boolean } {
  const since = now.getTime() - NEWS_FRONT_DAYS * 86400000, time = (a: { published_at?: string }) => Date.parse(a.published_at ?? '') || 0
  const fresh = list.filter(n => !n.withdrawn && Date.parse(n.publishedAt) >= since).slice(0, NEWS_FRONT_MOST)
    .map((n): FeaturedArticle => ({ id: `news-${n.slug}`, title: n.title, slug: n.slug, excerpt: n.summary, category_title: n.kind === 'analysis' ? W.kind.analysis : W.eyebrow, published_at: n.publishedAt, href: newsPath(n.slug) }))
  if (fresh.length === 0) return { ...front, newsPages: false }
  const lead = [...fresh, ...front.items.slice(0, front.labelled)].sort((a, b) => time(b) - time(a))
  return { items: [...lead, ...front.items.slice(front.labelled)].slice(0, Math.max(front.items.length, lead.length)), news: true, labelled: lead.length, newsPages: true }
}
