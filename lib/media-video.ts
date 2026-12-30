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

/** The words of the captions, without their numbers and times, as paragraphs of about five sentences. A stop inside a figure ("4.2") ends no sentence. */
export function wordsOf(srt: string): string {
  const all = srt.replace(/\r/g, '').split(/\n\s*\n/).map(b => { const l = b.trim().split('\n'), at = l.findIndex(x => x.includes('-->')); return l.slice(at + 1).join(' ') }).join(' ').replace(/\s+/g, ' ').trim()
  const sentences = all.match(/.+?[.!?]+["\u201d\u2019)]*(?=\s|$)\s*|.+$/g) ?? [], out: string[] = []
  for (let i = 0; i < sentences.length; i += 5) out.push(sentences.slice(i, i + 5).join('').trim())
  return out.join('\n\n')
}

// ── YL1: what stands beside a finished video ──
/** The study note a finished lesson belongs to: the ONE it is made from; a short, an episode and a film belong to none. */
export const noteOfMade = (v: { name: string; from: readonly string[] }): string | null => (v.from.length === 1 && !/-(?:short|episode|documentary|news)$/.test(v.name) ? v.from[0] : null)
/** 1234567890 → "1.2"; a little is never told as nothing. */
export const gigabytes = (bytes: number): string => { const gb = bytes / 1e9; return gb > 0 && gb < 0.1 ? 'less than 0.1' : gb.toFixed(1) }
/** Whether the free room of our store is running out: the warning comes at eight of the ten free gigabytes (D1251). */
export const roomOf = (used: number): 'fine' | 'near' => (used >= 8e9 ? 'near' : 'fine')
interface Listed { name: string; on: string; good: boolean; youtube: string | null }
/** E1: a film that was made again under the same name. The older one is offered no way out, or the mended film's mistake would go to YouTube; one that is there already keeps its ways. */
export const replacedBy = (video: Listed, all: readonly Listed[]): boolean => video.youtube === null && newerStands(video, all)
/** Whether a newer finished film of the same name stands in the list, wherever the older one is. */
export function newerStands(video: Listed, all: readonly Listed[]): boolean { return all.some(v => v.good && v.name === video.name && v.on > video.on) }
