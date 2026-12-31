// lib/job-strip.ts — a person's contact details come off an employer's job post; the post itself stays (SM1).
//
// Used by the Personal data tool (a person asked to be erased) and by the daily clean-up (the employers' keeping
// period, D1325). A post can name two people: who posted it, and who takes the applications. Only the one asked for
// is taken off. What is done to a post:
// - the poster: the address becomes a no-reply placeholder of ours that no e-mail of ours is ever sent to, the name
//   "[removed]", the phone and the key of the manage page empty (the manage link stops working);
// - the one who takes the applications: the address is emptied;
// - the same address, phone number and full name are taken out of the post's own words and of our notes on it;
// - a post that is still open or waiting is closed in the same write: nobody would answer it.
// A name that stands in the words in another form cannot be found by a machine: the screen asks the team to read them.
// Never logs an address, a name or a row.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ERASED_EMAIL, ERASED_NAME } from './erased-person'
import { errorCode } from './recycle-bin'

type Row = Record<string, unknown>

const OVER = ['closed', 'expired', 'rejected']
const WORDS = ['description', 'excerpt', 'ai_excerpt', 'admin_notes'] as const
export const STRIP_COLUMNS = `id, status, employer_email, employer_name, employer_phone, application_email, ${WORDS.join(', ')}`

/** A "name" that is a desk or a firm and nobody's own ("HR Team", "Hiring Manager", "Example Accounting Ltd"): it stays in the words. */
const NO_PERSON = /\b(?:team|manager|hr|human|resources|recruit\w*|hiring|talent|careers?|jobs?|department|dept|office|desk|admin\w*|account(?:s|ing)|ltd|limited|llp|plc|inc|group|company)\b/iu
const exact = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const written = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** The words without these details: an address or number as it is written, a name only when it is a full one. */
export function wordsWithout(text: string, details: { emails: string[]; phone?: string; name?: string }): string {
  let out = text
  for (const email of details.emails) if (email.includes('@')) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}._%+-])${exact(email)}(?![\\p{L}\\p{N}-]|\\.[\\p{L}\\p{N}])`, 'giu'), ERASED_NAME)
  const phone = details.phone ?? '', name = details.name ?? ''
  if (phone.replace(/\D/g, '').length >= 6) out = out.replace(new RegExp(`(?<![\\p{N}+])${exact(phone)}(?!\\p{N})`, 'gu'), ERASED_NAME)
  if (/\p{L}\S*\s+\S*\p{L}/u.test(name) && !NO_PERSON.test(name)) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.split(/\s+/).map(exact).join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu'), ERASED_NAME)
  return out
}

/** Whether a post is over: nobody waits for its answer any more. */
export const isOver = (status: unknown): boolean => OVER.includes(String(status))

/** What is written to the post. `who` says which of its two people goes. */
export function strippedFields(row: Row, who: { poster: boolean; taker: boolean }, at: Date): Row {
  const emails = [who.poster ? written(row.employer_email) : '', who.taker ? written(row.application_email) : '']
  const details = { emails, ...(who.poster ? { phone: written(row.employer_phone), name: written(row.employer_name) } : {}) }
  const out: Row = {}
  if (who.poster) Object.assign(out, { employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, employer_phone: null, manage_token: null })
  if (who.taker) out.application_email = null
  for (const column of WORDS) {
    const text = row[column]
    if (typeof text !== 'string') continue
    const clean = wordsWithout(text, details)
    if (clean !== text) out[column] = clean
  }
  if (!isOver(row.status)) Object.assign(out, { status: 'closed', closed_at: at.toISOString() })
  return out
}

/** One write for one post. It is refused when the post's state changed since it was read. */
export async function stripPost(supabase: SupabaseClient, row: Row, who: { poster: boolean; taker: boolean }, at: Date): Promise<{ ok: true } | { ok: false; code: string }> {
  try {
    const { data, error } = await supabase.from('jobs').update(strippedFields(row, who, at)).eq('id', String(row.id)).eq('source', 'employer').eq('status', String(row.status)).select('id')
    if (error) return { ok: false, code: errorCode(error) }
    return (data ?? []).length === 1 ? { ok: true } : { ok: false, code: 'count_mismatch' }
  } catch (error) {
    return { ok: false, code: errorCode(error) }
  }
}
