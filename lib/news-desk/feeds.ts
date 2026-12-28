// What the official sources published lately (releases D1E, ND3): the public news feeds of fixed official bodies, read when the desk
// asks for them. An answer is kept for half an hour; a later press may be given it once more while a new one is read. Only a
// title, its address and its day are taken, to lead a person to the source's own page. No AI, no cost, nothing of the person is
// sent: the request says which company asks. A source that does not answer is named, one whose answer cannot be read is named
// and reported to us, and the others stand.
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { decodeEntities } from '@/lib/content-engine/source'
import { londonDay } from '@/lib/news-public'
import { reportServerError } from '@/lib/report-error'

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
export const FEED_WAIT_MS = 8000, FEED_MOST_CHARS = 3000000, LEADS_PER_FEED = 30, LEAD_DAYS = 14
/** An entry is read up to here: a title that never closes costs little. */
const ENTRY_CHARS = 20000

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
    const piece = part.slice(0, ENTRY_CHARS).split(/<\/(?:item|entry)>/i)[0], title = field(piece, 'title').slice(0, 300)
    const on = londonDay(['pubDate', 'published', 'updated', 'dc:date'].map(n => field(piece, n)).find(Boolean)?.replace(/ Z$/, ' GMT') ?? '')
    let address = ''
    try { const u = new URL(linkOf(piece)); if (u.protocol === 'https:' && u.host === feed.host && u.username === '' && u.password === '') address = u.href } catch { /* no address */ }
    return title && on && address ? [{ publisher: feed.publisher, title, address, on }] : []
  })
}
const sinceDay = (now: Date): string => londonDay(new Date(now.getTime() - LEAD_DAYS * 86400000).toISOString())
const UNREAD = 'the feed could not be read'
/** The text of an answer, given up as soon as it is longer than a feed may be. */
async function textOf(res: Response): Promise<string> {
  const reader = res.body?.getReader(), decoder = new TextDecoder()
  let text = ''
  if (!reader) return text
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
    if (text.length > FEED_MOST_CHARS) { await reader.cancel(); throw new Error(UNREAD) }
  }
}
/** "unread" is an answer like any other and is kept like one: an error would make the framework give the last good list again, and a source that changed its form would look quiet. */
async function readFeed(key: string): Promise<Lead[] | 'unread'> {
  const feed = FEEDS.find(f => f.key === key)!
  const res = await fetch(feed.url, { signal: AbortSignal.timeout(FEED_WAIT_MS), cache: 'no-store', headers: { Accept: 'application/atom+xml, application/rss+xml, application/xml;q=0.9', 'User-Agent': 'AccountingBody news desk (info@accountingbody.com)' } })
  if (!res.ok) throw new Error(`the feed answered ${res.status}`)
  if (res.url !== '' && new URL(res.url).host !== feed.host) return 'unread'
  let text = ''
  try { text = await textOf(res) } catch (error) { if (error instanceof Error && error.message === UNREAD) return 'unread'; throw error }
  const all = leadsIn(text, feed)
  // A feed with nothing in it is a quiet body; entries that give no title, day or page, or no feed at all, are a form we cannot read.
  if (all.length === 0) return /<(?:rss|feed|rdf:RDF)[\s>]/i.test(text) && !/<(?:item|entry)[\s>]/i.test(text) ? [] : 'unread'
  // The days first, then the cut: a busy body keeps its newest.
  return all.filter(l => l.on >= sinceDay(new Date())).sort((a, b) => b.on.localeCompare(a.on)).slice(0, LEADS_PER_FEED)
}
const KEY = ['news-desk-feed']
const kept = guardCachedRead(KEY, (key: string) => unstable_cache(readFeed, KEY, { revalidate: 1800 })(key))

export interface Leads { leads: Lead[]; /** Did not answer. */ silent: string[]; /** Answered with something that is no feed we can read. */ unread: string[] }
/** What the official sources published in the last days, the newest first, and the names of those that gave nothing. */
export async function readLeads(now = new Date()): Promise<Leads> {
  const read = await Promise.all(FEEDS.map(f => kept(f.key).catch(() => 'silent' as const)))
  const seen = new Set<string>(), named = (what: 'unread' | 'silent') => FEEDS.filter((_, i) => read[i] === what).map(f => f.publisher)
  const leads = read.flatMap(l => (typeof l === 'string' ? [] : l)).filter(l => l.on >= sinceDay(now) && !seen.has(l.address) && seen.add(l.address)).sort((a, b) => b.on.localeCompare(a.on))
  // A feed that changed its form would otherwise look like a quiet week for ever.
  for (const f of FEEDS.filter((_, i) => read[i] === 'unread')) reportServerError(`news desk feed could not be read: ${f.key}`, new Error(UNREAD), { area: 'admin', code: f.key })
  return { leads, silent: named('silent'), unread: named('unread') }
}
