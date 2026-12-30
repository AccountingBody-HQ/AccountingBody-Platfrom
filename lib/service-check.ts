// lib/service-check.ts — "Is everything connected?" on the Settings page (PA3): each service is asked once, by a person's
// press, with a question that costs nothing and changes nothing. Only the team's own area calls it.
import { handleVideoList } from '@/lib/content-studio/video-line'
import { filesKept, storeOn } from '@/lib/podcast/store'
import { getServerSupabase } from '@/lib/supabase-server'

export interface ServiceState { name: string; state: 'answers' | 'silent' | 'off'; words: string }
const WAIT_MS = 8000
const answers = (name: string, words: string): ServiceState => ({ name, state: 'answers', words })
const silent = (name: string, words: string): ServiceState => ({ name, state: 'silent', words })
const off = (name: string, words: string): ServiceState => ({ name, state: 'off', words })
/** A 4xx speaks of us, and with this question that is the key (a mail service may answer 400 to a wrong one); a rush (429) or a fault is a fault or a rush on their side, and a good key must not be changed for it (PA4). */
const refusal = (status: number, more = ''): string => (status >= 400 && status < 500 && status !== 408 && status !== 429 ? `It refused our key (${status}).${more}` : `It has trouble of its own just now (${status}). Our key is not the reason. Ask again later.`)
const get = (url: string, headers: Record<string, string>) => fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) })

async function database(): Promise<ServiceState> {
  const { error } = await getServerSupabase('admin').from('courses').select('id', { count: 'exact', head: true })
  return error ? silent('Database', 'It refused or did not answer. The site shows old pages at best.') : answers('Database', 'It answers.')
}
async function mail(): Promise<ServiceState> {
  const key = process.env.RESEND_API_KEY
  if (!key) return off('E-mail', 'No key is set: no e-mail can go out.')
  const res = await get('https://api.resend.com/domains', { Authorization: `Bearer ${key}` })
  // A key that may only send is refused this question by its own name: it is a good key.
  const name = res.ok ? '' : String(((await res.json().catch(() => null)) as { name?: unknown } | null)?.name ?? '')
  return res.ok || name === 'restricted_api_key' ? answers('E-mail', 'It answers, and the key is good.') : silent('E-mail', refusal(res.status, ' No e-mail goes out.'))
}
async function ai(): Promise<ServiceState> {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return off('Paid AI way', 'No key is set. The copy-and-paste way works without it.')
  const res = await get('https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': key, 'anthropic-version': '2023-06-01' })
  return res.ok ? answers('Paid AI way', 'It answers, and the key is good. Asking cost nothing.') : silent('Paid AI way', refusal(res.status))
}
async function maker(): Promise<ServiceState> {
  if (!process.env.AB_VIDEO_KEY) return off('Video maker', 'No key is set.')
  return (await handleVideoList(1)).ok ? answers('Video maker', 'It answers, and the key is good.') : silent('Video maker', 'It refused our key or did not answer.')
}
async function store(): Promise<ServiceState> {
  if (!storeOn()) return off('Our own store', 'It is not connected.')
  const kept = await filesKept()
  return kept ? answers('Our own store', `It answers. ${kept.size === 1 ? 'One file is' : `${kept.size.toLocaleString('en-GB')} files are`} kept there.`) : silent('Our own store', 'It refused our keys or did not answer.')
}
const ASK: readonly [string, () => Promise<ServiceState>][] = [['Database', database], ['E-mail', mail], ['Paid AI way', ai], ['Video maker', maker], ['Our own store', store]]
/** Asks them side by side; one that breaks off is told as silent, and never with its own words (they could repeat a key). */
export const askServices = (): Promise<ServiceState[]> => Promise.all(ASK.map(([name, ask]) => ask().catch(() => silent(name, 'It did not answer in time.'))))
