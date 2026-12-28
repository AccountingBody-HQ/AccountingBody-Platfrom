// A video of a study note or a lesson (release C1): its address, its length and its words. Pure.
// The site holds YouTube's number of a video only; the player's address is made from it here, never taken from anywhere.

/** YouTube's eleven-character number of a video, from any address YouTube itself gives; null for everything else. */
export function youtubeIdOf(address: unknown): string | null {
  if (typeof address !== 'string' || address.length > 300) return null
  let url: URL
  try { url = new URL(address.trim()) } catch { return null }
  if (url.protocol !== 'https:' || url.username !== '' || url.port !== '') return null
  const host = url.hostname.replace(/^(?:www|m)\./, ''), parts = url.pathname.split('/').filter(Boolean)
  const id = host === 'youtu.be' ? parts[0] : host === 'youtube.com' ? (parts[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(parts[0] ?? '') ? parts[1] : null) : null
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}
export const youtubeAddress = (id: string): string => `https://www.youtube.com/watch?v=${id}`
/** The player that YouTube says keeps no advertising cookies; it is asked for only after a press. */
export const playerAddress = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`

/** "6:05", "1:02:30" or "365" → seconds; null when it is no length of a video (one second to four hours). */
export function secondsOf(typed: unknown): number | null {
  const m = typeof typed === 'string' ? /^(?:(?:([0-9]{1,2}):)?([0-9]{1,3}):)?([0-9]{1,5})$/.exec(typed.trim()) : null
  if (!m || (m[2] !== undefined && Number(m[3]) > 59) || (m[1] !== undefined && Number(m[2]) > 59)) return null
  const all = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3])
  return all >= 1 && all <= 14400 ? all : null
}
/** 365 → "6:05". */
export function clockOf(seconds: number): string {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
/** 365 → "PT6M5S", as machines read it. */
export const durationOf = (seconds: number): string => `PT${Math.floor(seconds / 60) ? `${Math.floor(seconds / 60)}M` : ''}${seconds % 60 ? `${seconds % 60}S` : ''}`

/** A transcript as paragraphs: blank lines part them; nothing of it is ever read as HTML. */
export const paragraphsOf = (transcript: string): string[] => transcript.split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
