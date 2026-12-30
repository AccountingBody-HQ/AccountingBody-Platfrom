// The podcast's own store of sound files (release C4): one bucket at Cloudflare R2, read by everybody at our own address and
// written only from here. It works with three values that the owner saves on the server (AB_R2_ACCOUNT, AB_R2_KEY_ID,
// AB_R2_SECRET); without them nothing is asked of anyone. The key can write to that one bucket only and never leaves the server.
// Requests are signed as Amazon's S3 asks for it (AWS Signature Version 4), which R2 speaks.
import { createHash, createHmac } from 'node:crypto'
import { reportServerError } from '@/lib/report-error'
import { COVER_FILE, FEED_FILE, FEED_URL, MEDIA_URL } from './episode'

export { MEDIA_URL }
export const BUCKET = 'accountingbody-media'
/** Our own name at the store's address: a request without one is turned away there. */
const AS = { 'User-Agent': 'AccountingBody-Podcast/1.0 (+https://accountingbody.com/podcast)' }
const PUT_WAIT_MS = 45_000, SHORT_WAIT_MS = 10_000
const env = (name: string): string => (process.env[name] ?? '').trim()
interface Keys { account: string; id: string; secret: string }
/** The three values, or null when one is missing or has not the form of one: another is never sent. */
function keys(): Keys | null {
  const k = { account: env('AB_R2_ACCOUNT'), id: env('AB_R2_KEY_ID'), secret: env('AB_R2_SECRET') }
  return /^[0-9a-f]{32}$/.test(k.account) && /^[0-9a-f]{32}$/.test(k.id) && /^[0-9a-f]{64}$/.test(k.secret) ? k : null
}
export const storeOn = (): boolean => keys() !== null

const sha = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex')
const mac = (key: string | Buffer, data: string): Buffer => createHmac('sha256', key).update(data).digest()

/** The network and the apps keep a sound for an hour: one that is taken off is then gone everywhere (P1Z's reading). The feed and its cover change under their names. */
const KEPT_AN_HOUR = 'public, max-age=3600', KEPT_SHORT = 'public, max-age=300'
/** The headers of one signed request. `at`: the moment, as 20261229T180000Z. A key of a file holds only letters, digits, "-", "." and "/", so nothing of it is escaped. */
export function signed(k: Keys, method: 'PUT' | 'DELETE' | 'GET', file: string, body: Uint8Array, type: string | null, at: string, keep = KEPT_AN_HOUR, query = ''): Record<string, string> {
  const host = `${k.account}.r2.cloudflarestorage.com`, day = at.slice(0, 8), hash = sha(body), scope = `${day}/auto/s3/aws4_request`
  const headers: [string, string][] = [...(type ? [['cache-control', keep], ['content-type', type]] as [string, string][] : []), ['host', host], ['x-amz-content-sha256', hash], ['x-amz-date', at]]
  const names = headers.map(h => h[0]).join(';')
  const asked = [method, `/${BUCKET}${file ? `/${file}` : ''}`, query, ...headers.map(([n, v]) => `${n}:${v}`), '', names, hash].join('\n')
  const key = ['auto', 's3', 'aws4_request'].reduce<Buffer>((a, part) => mac(a, part), mac(`AWS4${k.secret}`, day))
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', at, scope, sha(asked)].join('\n')).digest('hex')
  return { ...Object.fromEntries(headers.filter(([n]) => n !== 'host')), Authorization: `AWS4-HMAC-SHA256 Credential=${k.id}/${scope}, SignedHeaders=${names}, Signature=${signature}` }
}

const FILE = /^podcast\/[a-z0-9][a-z0-9-]*\.mp3$/
/** A file of a published video: its second copy (YL1). */
const COPY = /^video\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*\.(?:mp4|srt|png|txt|json)$/, COPY_WAIT_MS = 200_000
/** A file that a course gives its learners (PG2). */
const HANDOUT = /^course\/[a-z0-9][a-z0-9-]*\.(?:xlsx|csv|pdf|docx)$/
/** One signed request; true when the store took it. The error service gets a fixed name and the store's number, never a header. */
async function send(method: 'PUT' | 'DELETE', file: string, body: Uint8Array, type: string | null, keep = KEPT_AN_HOUR): Promise<boolean> {
  const k = keys()
  if (!k || !(FILE.test(file) || COPY.test(file) || HANDOUT.test(file) || (method === 'PUT' && (file === FEED_FILE || file === COVER_FILE)))) return false
  try {
    const res = await fetch(`https://${k.account}.r2.cloudflarestorage.com/${BUCKET}/${file}`, { method, headers: signed(k, method, file, body, type, new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), keep), ...(method === 'PUT' ? { body: body as unknown as BodyInit } : {}), cache: 'no-store', signal: AbortSignal.timeout(COPY.test(file) ? COPY_WAIT_MS : method === 'PUT' ? PUT_WAIT_MS : SHORT_WAIT_MS) })
    if (res.ok) return true
    reportServerError('admin podcast store refused', new Error('an unexpected answer'), { area: 'admin', code: String(res.status) })
  } catch (error) {
    reportServerError('admin podcast store not reached', error, { area: 'admin' })
  }
  return false
}
export const putSound = (file: string, sound: Uint8Array): Promise<boolean> => send('PUT', file, sound, 'audio/mpeg')
/** The feed as apps read it, and its cover: written anew under the same names. */
export const putFeed = (xml: string): Promise<boolean> => send('PUT', FEED_FILE, new TextEncoder().encode(xml), 'application/rss+xml; charset=utf-8', KEPT_SHORT)
export const putCover = (jpg: Uint8Array): Promise<boolean> => send('PUT', COVER_FILE, jpg, 'image/jpeg', KEPT_SHORT)
/** The feed as it stands at its public address; '' when there is none; null when it could not be read. */
export async function feedNow(): Promise<string | null> {
  try {
    const res = await fetch(FEED_URL, { headers: AS, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(SHORT_WAIT_MS) })
    return res.status === 200 ? await res.text() : res.status === 404 ? '' : null
  } catch {
    return null
  }
}
export const putCopy = (file: string, bytes: Uint8Array, type: string): Promise<boolean> => send('PUT', file, bytes, type)
/** What stands in the store: each file with its size. null when the whole list could not be read, so that nothing is said of the room that is left. */
export async function filesKept(): Promise<Map<string, number> | null> {
  const k = keys(), out = new Map<string, number>()
  if (!k) return null
  try {
    for (let next = '', pages = 0; pages < 20; pages++) {
      // The parts of the question stand in the order of the alphabet, as the signature asks.
      const query = `${next ? `continuation-token=${encodeURIComponent(next)}&` : ''}list-type=2`
      const res = await fetch(`https://${k.account}.r2.cloudflarestorage.com/${BUCKET}?${query}`, { method: 'GET', headers: signed(k, 'GET', '', new Uint8Array(0), null, new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), '', query), cache: 'no-store', signal: AbortSignal.timeout(SHORT_WAIT_MS) })
      if (!res.ok) { reportServerError('admin store list refused', new Error('an unexpected answer'), { area: 'admin', code: String(res.status) }); return null }
      const xml = await res.text()
      for (const m of Array.from(xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g))) { const key = /<Key>([^<]+)<\/Key>/.exec(m[1])?.[1], size = Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1]); if (key && Number.isFinite(size)) out.set(key, size) }
      const more = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1]
      if (!more) return /<ListBucketResult/.test(xml) ? out : null
      next = more
    }
  } catch (error) {
    reportServerError('admin store list not reached', error, { area: 'admin' })
  }
  return null
}
export const deleteCopy = (file: string): Promise<boolean> => send('DELETE', file, new Uint8Array(0), null)
export const putCourseFile = (file: string, bytes: Uint8Array, type: string): Promise<boolean> => (HANDOUT.test(file) ? send('PUT', file, bytes, type) : Promise.resolve(false))
export const deleteCourseFile = (file: string): Promise<boolean> => (HANDOUT.test(file) ? send('DELETE', file, new Uint8Array(0), null) : Promise.resolve(false))
export const deleteSound = (file: string): Promise<boolean> => send('DELETE', file, new Uint8Array(0), null)

export const soundAddress = (file: string): string => `${MEDIA_URL}/${file}`
/** What a podcast app will find at the public address: the whole file, as sound. */
export const standsPublic = (file: string, bytes: number): Promise<boolean> => standsAt(file, bytes, 'audio/mpeg')
/** A file read WHOLE from its public address, under the name the check below gives (cl2): what the store answered, and with 200 its
 *  bytes, or null when it holds more than `most`. The clock covers the answer and the reading from the store, never the reader's own
 *  speed. Throws when the store cannot be reached, the reading breaks off or the clock ends. */
export async function wholeAt(file: string, most: number, waitMs: number): Promise<{ status: number; bytes: Uint8Array | null }> {
  const res = await fetch(soundAddress(file), { headers: { ...AS, 'Accept-Encoding': 'identity' }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(waitMs) })
  if (res.status !== 200 || !res.body) { await res.body?.cancel().catch(() => undefined); return { status: res.status, bytes: res.status === 200 ? new Uint8Array(0) : null } }
  if (Number(res.headers.get('content-length') ?? 0) > most) { await res.body.cancel().catch(() => undefined); return { status: 200, bytes: null } }
  const parts: Uint8Array[] = [], reader = res.body.getReader()
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > most) { await reader.cancel().catch(() => undefined); return { status: 200, bytes: null } }
    parts.push(value)
  }
  return { status: 200, bytes: new Uint8Array(Buffer.concat(parts)) }
}
/** Whether the public address gives the whole file, as the kind it is. */
export async function standsAt(file: string, bytes: number, type: string): Promise<boolean> {
  try {
    const res = await fetch(soundAddress(file), { method: 'HEAD', headers: { ...AS, 'Accept-Encoding': 'identity' }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(SHORT_WAIT_MS) })   // packed on the way (a table of text), it would have no length
    return res.status === 200 && Number(res.headers.get('content-length')) === bytes && (res.headers.get('content-type') ?? '').startsWith(type)
  } catch {
    return false
  }
}
