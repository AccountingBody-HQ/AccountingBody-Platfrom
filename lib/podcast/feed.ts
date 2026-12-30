// The podcast's feed (release C4): what Spotify, YouTube and every podcast app read. RSS 2.0 with the additions of Apple
// (itunes) and of the open podcast standard (podcast). Pure: an episode list in, one text out.
import { ownerUrl } from '@/lib/canonical'
import { COVER_FILE, FEED_URL, MEDIA_URL, PODCAST_HUB, clockOf, episodePath, paragraphsOf } from './episode'
import type { Episode } from './public'
import { PODCAST_WORDING as W } from './wording'

/** Beside the feed in the store; its original is public/podcast-cover.jpg. */
export const COVER = `${MEDIA_URL}/${COVER_FILE}`
/** The address of the show in the open podcast standard: made once from the feed's address (UUID v5), never changed. */
export const SHOW_ID = 'dbbb6482-b927-5e10-9fa5-240e37f54a4f'
const url = (path: string) => ownerUrl('accountingbody', path)
/** Signs that XML keeps for itself, and those it cannot hold at all. */
const xml = (s: string): string => s.replace(new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]', 'g'), '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** The show notes as the few signs that every app shows: paragraphs, line breaks and links. */
export const notesHtml = (notes: string): string => paragraphsOf(notes).map(p => `<p>${p.map(line => line.map(x => (x.href ? `<a href="${xml(x.href)}">${xml(x.text)}</a>` : xml(x.text))).join('')).join('<br>')}</p>`).join('')
const day = (at: string): string => new Date(at).toUTCString()

export function feedOf(episodes: readonly Episode[]): string {
  const items = episodes.map(e => `
    <item>
      <title>${xml(e.title)}</title>
      <link>${url(episodePath(e.slug))}</link>
      <guid isPermaLink="false">${e.id}</guid>
      <pubDate>${day(e.publishedAt)}</pubDate>
      <description>${xml(notesHtml(e.notes))}</description>
      <enclosure url="${xml(e.sound)}" length="${e.bytes}" type="audio/mpeg"/>
      <itunes:title>${xml(e.title)}</itunes:title>
      <itunes:duration>${clockOf(e.seconds)}</itunes:duration>${e.season ? `
      <itunes:season>${e.season.no}</itunes:season>
      <itunes:episode>${e.season.place}</itunes:episode>
      <podcast:season name="${xml(e.season.name)}">${e.season.no}</podcast:season>
      <podcast:episode>${e.season.place}</podcast:episode>` : ''}
      <itunes:episodeType>full</itunes:episodeType>
      <itunes:explicit>false</itunes:explicit>
    </item>`).join('')
  // The day of the newest change: a feed that did not change says so.
  const last = episodes.reduce((a, e) => Math.max(a, Date.parse(e.publishedAt), Date.parse(e.changedAt) || 0), 0)
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>${xml(W.show)}</title>
    <link>${url(PODCAST_HUB)}</link>
    <atom:link href="${FEED_URL}" rel="self" type="application/rss+xml"/>
    <description>${xml(W.intro)}</description>
    <language>en-GB</language>
    <copyright>${xml(`© ${new Date(last || Date.now()).getUTCFullYear()} Accounting Body Ltd`)}</copyright>
    ${last ? `<lastBuildDate>${new Date(last).toUTCString()}</lastBuildDate>` : ''}
    <image><url>${COVER}</url><title>${xml(W.show)}</title><link>${url(PODCAST_HUB)}</link></image>
    <itunes:author>Accounting Body</itunes:author>
    <itunes:owner><itunes:name>Accounting Body</itunes:name><itunes:email>info@accountingbody.com</itunes:email></itunes:owner>
    <itunes:image href="${COVER}"/>
    <itunes:category text="Education"><itunes:category text="Courses"/></itunes:category>
    <itunes:category text="Business"><itunes:category text="Careers"/></itunes:category>
    <itunes:explicit>false</itunes:explicit>
    <itunes:type>episodic</itunes:type>
    <podcast:guid>${SHOW_ID}</podcast:guid>
    <podcast:locked>yes</podcast:locked>${items}
  </channel>
</rss>
`
}
