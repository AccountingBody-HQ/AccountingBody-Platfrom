// The rules of an episode's texts (release C4). Pure: used by the desk in the browser and by the server.
/** Show notes: Apple takes 4,000 bytes of a description, and the feed adds the signs of its paragraphs and links. */
export const NOTES_AT_MOST = 3000, TRANSCRIPT_LEAST = 200, TRANSCRIPT_MOST = 200_000, TITLE_MOST = 120
/** The largest sound file: more than an hour at the maker's own setting. */
export const SOUND_MOST_MB = 60
export const PODCAST_HUB = '/podcast', PODCAST_FEED = '/podcast/feed.xml'
/** The store's public address (Cloudflare). The feed and its cover are read THERE (P1Z): programs, as podcast apps are, are turned away at the site's own address by its protection against bots. */
export const MEDIA_URL = 'https://media.accountingbody.com', FEED_FILE = 'podcast/feed.xml', COVER_FILE = 'podcast/cover.jpg', FEED_URL = `${MEDIA_URL}/${FEED_FILE}`
/** The podcast's season of the news; the playlist on YouTube has the same name (PG1). */
export const NEWS_SEASON = 'News and analysis', SEASON_LEAST = 3, SEASON_MOST = 100
export interface Season { no: number; name: string; place: number }
export const episodePath = (slug: string): string => `${PODCAST_HUB}/${slug}`

const MARKUP = /[<>]/
const lines = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : '')
export function titleOf(raw: unknown): string | null {
  const title = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  return title.length >= 3 && title.length <= TITLE_MOST && !MARKUP.test(title) && slugOf(title) !== '' ? title : null
}
/** The name of a season as it is kept; '' for an episode that stands in none; null when it cannot be kept. */
export function seasonOf(raw: unknown): string | null {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : null
  return name === '' || (name !== null && name.length >= SEASON_LEAST && name.length <= SEASON_MOST && !MARKUP.test(name)) ? name : null
}
export function notesOf(raw: unknown): string | null {
  const notes = lines(raw)
  return notes.length >= 40 && new TextEncoder().encode(notes).length <= NOTES_AT_MOST && !MARKUP.test(notes) ? notes : null
}
export function transcriptOf(raw: unknown): string | null {
  const text = lines(raw)
  return text.length >= TRANSCRIPT_LEAST && text.length <= TRANSCRIPT_MOST && !MARKUP.test(text) ? text : null
}
/** The address of an episode, made once from its first title. */
export const slugOf = (title: string): string => title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')

/** The title and the show notes in the maker's file of texts ("PODCAST EPISODE TITLE", then "PODCAST SHOW NOTES"): alone for an episode, behind YouTube's for a film. null when it is another file. */
export function packOf(text: string): { title: string; notes: string } | null {
  const m = /(?:^|\n)PODCAST EPISODE TITLE\n(.+)\n\nPODCAST SHOW NOTES\n([\s\S]+)$/.exec(text.replace(/\r\n?/g, '\n').trim())
  return m ? { title: m[1].trim(), notes: m[2].trim() } : null
}
/** The study note that the show notes link to, by its address. */
export const noteSlugOf = (notes: string): string | null => (/https:\/\/accountingbody\.com\/study\/[a-z0-9-]+\/([a-z0-9-]+)/.exec(notes) ?? [])[1] ?? null

/** Show notes as paragraphs of lines, each line in pieces: words, and links to our own site only. Another address stays words. */
export type Piece = { text: string; href?: string }
export function paragraphsOf(notes: string): Piece[][][] {
  return notes.split('\n\n').map(p => p.split('\n').map(line => {
    const pieces: Piece[] = []
    let rest = 0
    for (const m of Array.from(line.matchAll(/https:\/\/accountingbody\.com(?![\w-]|\.\w)(?:\/(?:[^\s"'()]*[^\s"'().,;:!?])?)?/g))) {
      if (m.index > rest) pieces.push({ text: line.slice(rest, m.index) })
      // The words of a link are its address without what only counts visits.
      pieces.push({ text: m[0].replace(/^https:\/\//, '').replace(/\?.*$/, ''), href: m[0] })
      rest = m.index + m[0].length
    }
    if (rest < line.length || pieces.length === 0) pieces.push({ text: line.slice(rest) })
    return pieces
  }))
}

/** "7:05", "1:02:09" */
export function clockOf(seconds: number): string {
  const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
/** "PT7M5S": a length as structured data writes it. */
export function spanOf(seconds: number): string {
  const s = Math.max(1, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${r || (!h && !m) ? `${r}S` : ''}`
}
