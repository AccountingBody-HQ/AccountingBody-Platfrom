// The adviser's door (TD1A): the post box's folder "door", read and written by the site itself with the key it already
// holds for that ONE private repository (AB_VIDEO_KEY; lib/content-studio/video-line.ts). A request is the file
// door/<name>.request.json on the main branch; the site's answer is door/<name>.answer.json beside it. The key is read
// inside the call and never leaves the server; a failure gives null and is reported, and nothing is guessed.
import { reportServerError } from '@/lib/report-error'

export const BOX_API = 'https://api.github.com/repos/AccountingBody-HQ/ab-post'
export const BOX_WAIT_MS = 15_000, REQUEST_MOST_BYTES = 700_000
export const REQUEST_FILE = /^([a-z0-9][a-z0-9-]{0,59})\.request\.json$/, ANSWER_FILE = /^([a-z0-9][a-z0-9-]{0,59})\.answer\.json$/
const KEY_FORM = /^[A-Za-z0-9_]{20,255}$/
/**
 * Where the post box is asked. On our host (Vercel sets VERCEL on every one of its deployments) this is GitHub's own API and
 * nothing can change it. Only a copy of the site on a developer's own machine may name a stand-in, to be walked there.
 */
export function boxAddress(env: Record<string, string | undefined> = process.env): string {
  const other = (env.ADVISER_DOOR_BOX_URL ?? '').trim()
  return env.VERCEL || env.VERCEL_ENV || other === '' ? BOX_API : other
}
type Ask = typeof fetch
async function call(path: string, init: { method?: string; body?: string } = {}, ask: Ask = fetch): Promise<Response | null> {
  const key = (process.env.AB_VIDEO_KEY ?? '').trim()
  if (!KEY_FORM.test(key)) { reportServerError('adviser door box key refused', new Error('the key has not the form of a key'), { area: 'cron' }); return null }
  try {
    return await ask(`${boxAddress()}${path}`, { method: init.method ?? 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'AccountingBody adviser door' }, ...(init.body ? { body: init.body } : {}), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(BOX_WAIT_MS) })
  } catch (error) { reportServerError('adviser door box not reached', error, { area: 'cron' }); return null }
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The names of the requests that have no answer yet, in the order of their names; null when the folder could not be read. SM2: the folder always stands there (it keeps a file of its own), so "not found" is a fault, a key that lost its right, and is reported; it is never "no requests". TD1C: asked as a git tree, which gives the whole folder (the contents list stops at 1,000 files); a list cut short is not taken for whole. */
export async function openRequests(ask: Ask = fetch): Promise<string[] | null> {
  const res = await call('/git/trees/main%3Adoor', {}, ask)
  if (!res) return null
  const tree: unknown = res.ok ? await res.json().catch(() => null) : null
  if (!isRecord(tree) || !Array.isArray(tree.tree) || tree.truncated !== false) { reportServerError('adviser door box not read', new Error('an unexpected answer'), { area: 'cron', code: String(res.status) }); return null }
  const files = tree.tree.filter(isRecord).filter(f => f.type === 'blob' && typeof f.path === 'string').map(f => f.path as string)
  const answered = new Set(files.flatMap(n => ANSWER_FILE.exec(n)?.[1] ?? []))
  return files.flatMap(n => REQUEST_FILE.exec(n)?.[1] ?? []).filter(n => !answered.has(n)).sort()
}
/** The text of one request; '' when it is not a file of a size and form the door takes (that is an answer like any other); null when it could not be read. */
export async function requestText(name: string, ask: Ask = fetch): Promise<string | null> {
  const res = await call(`/contents/door/${name}.request.json?ref=main`, {}, ask)
  if (!res) return null
  const file: unknown = res.ok ? await res.json().catch(() => null) : null
  if (!isRecord(file)) { reportServerError('adviser door request not read', new Error('an unexpected answer'), { area: 'cron', code: String(res.status) }); return null }
  if (file.type !== 'file' || file.encoding !== 'base64' || typeof file.content !== 'string' || typeof file.size !== 'number' || file.size > REQUEST_MOST_BYTES) return ''
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(file.content.replace(/\s/g, '')), c => c.charCodeAt(0))) } catch { return '' }
}
/** The tries of one answer and the waits between them. */
export const WRITE_WAITS_MS = [0, 2_000, 5_000] as const
const pause = (ms: number) => new Promise<void>(done => { setTimeout(done, ms) })
/** Writes the answer beside the request, tried three times (TD1C: another commit in the same moment, or a slow GitHub, must not lose a finished act's answer). True when it stands there now (also when it stood already). */
export async function writeAnswer(name: string, answer: unknown, ask: Ask = fetch, wait: (ms: number) => Promise<void> = pause): Promise<boolean> {
  const bytes = new TextEncoder().encode(JSON.stringify(answer)); let text = '', last = 'none'
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const body = JSON.stringify({ message: `door: ${name} answered`, content: btoa(text), branch: 'main' })
  for (const ms of WRITE_WAITS_MS) {
    if (ms > 0) await wait(ms)
    const res = await call(`/contents/door/${name}.answer.json`, { method: 'PUT', body }, ask)
    // 422: a file of that name stands already (a try before this one reached GitHub and its reply did not reach us).
    if (res && (res.status === 201 || res.status === 200 || res.status === 422)) return true
    last = res ? String(res.status) : 'none'
  }
  reportServerError('adviser door answer not written', new Error('an unexpected answer'), { area: 'cron', code: last })
  return false
}
