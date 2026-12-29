// The podcast's own store of sound files (release C4): one bucket at Cloudflare R2, read by everybody at our own address and
// written only from here. It works with three values that the owner saves on the server (AB_R2_ACCOUNT, AB_R2_KEY_ID,
// AB_R2_SECRET); without them nothing is asked of anyone. The key can write to that one bucket only and never leaves the server.
// Requests are signed as Amazon's S3 asks for it (AWS Signature Version 4), which R2 speaks.
import { createHash, createHmac } from 'node:crypto'
import { reportServerError } from '@/lib/report-error'

export const BUCKET = 'accountingbody-media', MEDIA_URL = 'https://media.accountingbody.com'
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

/** The headers of one signed request. `at`: the moment, as 20261229T180000Z. A key of a file holds only letters, digits, "-", "." and "/", so nothing of it is escaped. */
export function signed(k: Keys, method: 'PUT' | 'DELETE', file: string, body: Uint8Array, type: string | null, at: string): Record<string, string> {
  const host = `${k.account}.r2.cloudflarestorage.com`, day = at.slice(0, 8), hash = sha(body), scope = `${day}/auto/s3/aws4_request`
  const headers: [string, string][] = [...(type ? [['cache-control', 'public, max-age=31536000, immutable'], ['content-type', type]] as [string, string][] : []), ['host', host], ['x-amz-content-sha256', hash], ['x-amz-date', at]]
  const names = headers.map(h => h[0]).join(';')
  const asked = [method, `/${BUCKET}/${file}`, '', ...headers.map(([n, v]) => `${n}:${v}`), '', names, hash].join('\n')
  const key = ['auto', 's3', 'aws4_request'].reduce<Buffer>((a, part) => mac(a, part), mac(`AWS4${k.secret}`, day))
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', at, scope, sha(asked)].join('\n')).digest('hex')
  return { ...Object.fromEntries(headers.filter(([n]) => n !== 'host')), Authorization: `AWS4-HMAC-SHA256 Credential=${k.id}/${scope}, SignedHeaders=${names}, Signature=${signature}` }
}

const FILE = /^podcast\/[a-z0-9][a-z0-9-]*\.mp3$/
/** One signed request; true when the store took it. The error service gets a fixed name and the store's number, never a header. */
async function send(method: 'PUT' | 'DELETE', file: string, body: Uint8Array, type: string | null): Promise<boolean> {
  const k = keys()
  if (!k || !FILE.test(file)) return false
  try {
    const res = await fetch(`https://${k.account}.r2.cloudflarestorage.com/${BUCKET}/${file}`, { method, headers: signed(k, method, file, body, type, new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')), ...(method === 'PUT' ? { body: body as unknown as BodyInit } : {}), cache: 'no-store', signal: AbortSignal.timeout(method === 'PUT' ? PUT_WAIT_MS : SHORT_WAIT_MS) })
    if (res.ok) return true
    reportServerError('admin podcast store refused', new Error('an unexpected answer'), { area: 'admin', code: String(res.status) })
  } catch (error) {
    reportServerError('admin podcast store not reached', error, { area: 'admin' })
  }
  return false
}
export const putSound = (file: string, sound: Uint8Array): Promise<boolean> => send('PUT', file, sound, 'audio/mpeg')
export const deleteSound = (file: string): Promise<boolean> => send('DELETE', file, new Uint8Array(0), null)

export const soundAddress = (file: string): string => `${MEDIA_URL}/${file}`
/** What a podcast app will find at the public address: the whole file, as sound. */
export async function standsPublic(file: string, bytes: number): Promise<boolean> {
  try {
    const res = await fetch(soundAddress(file), { method: 'HEAD', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(SHORT_WAIT_MS) })
    return res.status === 200 && Number(res.headers.get('content-length')) === bytes && (res.headers.get('content-type') ?? '').startsWith('audio/mpeg')
  } catch {
    return false
  }
}
