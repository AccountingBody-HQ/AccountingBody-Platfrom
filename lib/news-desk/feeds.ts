// What the official sources published lately (release D1E): the public news feeds of fixed official bodies, read when the desk
// asks for them, each at most twice an hour. Only a title, its address and its day are taken, to lead a person to the source's
// own page; no text of a feed is published or kept beyond the half hour. No AI, no cost, no personal data sent: the request
// says who asks. A feed that does not answer is named, and the others stand.
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { decodeEntities } from '@/lib/content-engine/source'
import { londonDay } from '@/lib/news-public'

export interface Feed { key: string; publisher: string; url: string; /** The host its pages stand on; an address elsewhere is left out. */ host: string }
export interface Lead { publisher: string; title: string; address: string; on: string }
const gov = (key: string, publisher: string): Feed => ({ key, publisher, url: `https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=${key}`, host: 'www.gov.uk' })
export const FEEDS: readonly Feed[] = [
  gov('hm-revenue-customs', 'HM Revenue & Customs'),
  gov('hm-treasury', 'HM Treasury'),
  gov('companies-house', 'Companies House'),
  gov('insolvency-service', 'The Insolvency Service'),
  gov('competition-and-markets-authority', 'Competition and Markets Authority'),
  { key: 'fca', publisher: 'Financial Conduct Authority', url: 'https://www.fca.org.uk/news/rss.xml?category=All', host: 'www.fca.org.uk' },
  { key: 'boe', publisher: 'Bank of England', url: 'https://www.bankofengland.co.uk/rss/news', host: 'www.bankofengland.co.uk' },
  { key: 'sec', publisher: 'US Securities and Exchange Commission', url: 'https://www.sec.gov/news/pressreleases.rss', host: 'www.sec.gov' },
]
export const FEED_WAIT_MS = 8000, FEED_MOST_CHARS = 3000000, LEADS_PER_FEED = 12, LEAD_DAYS = 14

/** The text of the first element of that name, without its marks. */
function field(xml: string, name: string): string {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml)
  if (!m) return ''
  const whole = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(m[1])
  return decodeEntities((whole ? whole[1] : decodeEntities(m[1])).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}
/** An entry's own page: RSS writes it as text, Atom as an attribute ("alternate", or no kind at all). */
function linkOf(xml: string): string {
  const atom = (xml.match(/<link\s[^>]*>/gi) ?? []).find(l => /\bhref=/i.test(l) && (!/\brel=/i.test(l) || /\brel=["']alternate["']/i.test(l)))
  return atom ? decodeEntities(/\bhref=["']([^"']+)["']/i.exec(atom)?.[1] ?? '') : field(xml, 'link')
}
/** A feed's entries as leads, in its own order; an entry without a title, a day or an https page on the feed's host is left out. */
export function leadsIn(xml: string, feed: Feed): Lead[] {
  return xml.split(/<(?:item|entry)(?:\s[^>]*)?>/i).slice(1).flatMap(part => {
    const piece = part.split(/<\/(?:item|entry)>/i)[0], title = field(piece, 'title').slice(0, 300)
    const on = londonDay(['pubDate', 'published', 'updated', 'dc:date'].map(n => field(piece, n)).find(Boolean)?.replace(/ Z$/, ' GMT') ?? '')
    let address = ''
    try { const u = new URL(linkOf(piece)); if (u.protocol === 'https:' && u.hostname === feed.host) address = u.href } catch { /* no address */ }
    return title && on && address ? [{ publisher: feed.publisher, title, address, on }] : []
  }).slice(0, LEADS_PER_FEED)
}
async function readFeed(key: string): Promise<Lead[]> {
  const feed = FEEDS.find(f => f.key === key)!
  const res = await fetch(feed.url, { signal: AbortSignal.timeout(FEED_WAIT_MS), cache: 'no-store', headers: { Accept: 'application/atom+xml, application/rss+xml, application/xml;q=0.9', 'User-Agent': 'AccountingBody news desk (info@accountingbody.com)' } })
  if (!res.ok) throw new Error(`the feed answered ${res.status}`)
  const xml = await res.text(), leads = xml.length > FEED_MOST_CHARS ? [] : leadsIn(xml, feed)
  if (leads.length === 0) throw new Error('the feed could not be read')
  return leads
}
const KEY = ['news-desk-feed']
const kept = guardCachedRead(KEY, (key: string) => unstable_cache(readFeed, KEY, { revalidate: 1800 })(key))

/** What the official sources published in the last days, the newest first, and the names of those that did not answer. */
export async function readLeads(now = new Date()): Promise<{ leads: Lead[]; silent: string[] }> {
  const read = await Promise.all(FEEDS.map(f => kept(f.key).catch(() => null)))
  const since = londonDay(new Date(now.getTime() - LEAD_DAYS * 86400000).toISOString()), seen = new Set<string>()
  const leads = read.flatMap(l => l ?? []).filter(l => l.on >= since && !seen.has(l.address) && seen.add(l.address)).sort((a, b) => b.on.localeCompare(a.on))
  return { leads, silent: FEEDS.filter((_, i) => read[i] === null).map(f => f.publisher) }
}
