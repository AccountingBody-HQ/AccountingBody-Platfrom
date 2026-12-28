// The admin's six steps on an introduction (IR-1), called by the admin's one actions route after the sign-in check. The rules are
// in lib/introductions.ts; the table (migration 0072) holds the shape of a record, not who may be introduced. Nothing is logged here.
import type { SupabaseClient } from '@supabase/supabase-js'
import { INTRO_REFUSED, INTRO_WORDS, introductionOf, strikeReason, type IntroMember, type IntroRequest } from './introductions'
import { VERIFICATION_WORDS, londonDay } from './network-verification'

export const INTRO_ACTIONS: Readonly<Record<string, readonly string[]>> = {
  help_requests: ['withdraw', 'withdraw_undo', 'introduce'],
  introductions: ['customer_told', 'strike'],
  firms_applications: ['yearly_confirmed'],
}
export const isIntroAction = (table: string, action: string): boolean => Object.hasOwn(INTRO_ACTIONS, table) && INTRO_ACTIONS[table].includes(action)

type Answer = { status: number; body: Record<string, unknown> }
const no = (status: number, error: string): Answer => ({ status, body: { error } })
const REQUEST = 'id, platform, name, email, phone, service_type, message, created_at, withdrawn_at, consent_read, consent_share, consent_at, consent_code'
const MEMBER = 'id, status, firm_name, contact_name, contact_email, verified_on, confirmed_at, yearly_confirmed_on'

/** One row changed, or none; a failed write is thrown for the route's own answer. */
async function changed(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Record<string, unknown> | null> {
  const { data, error } = await query
  if (error) throw error
  return Array.isArray(data) && data.length === 1 ? data[0] as Record<string, unknown> : null
}

export async function handleIntroAction(db: SupabaseClient, table: string, action: string, id: string, payload: unknown, now: Date = new Date()): Promise<Answer> {
  const p = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>
  if (action === 'withdraw' || action === 'withdraw_undo') {
    // The first day stands: a second press, from another tab, finds it and changes nothing.
    const write = action === 'withdraw' ? db.from(table).update({ withdrawn_at: now.toISOString() }).eq('id', id).is('withdrawn_at', null) : db.from(table).update({ withdrawn_at: null }).eq('id', id)
    const row = await changed(write.select('id, withdrawn_at')) ?? (action === 'withdraw' ? await changed(db.from(table).select('id, withdrawn_at').eq('id', id)) : null)
    return row ? { status: 200, body: { success: true, withdrawn_at: row.withdrawn_at } } : no(404, INTRO_WORDS.notFound)
  }
  if (action === 'yearly_confirmed') {
    const row = await changed(db.from(table).update({ yearly_confirmed_on: londonDay(now) }).eq('id', id).eq('status', 'approved').select('id, yearly_confirmed_on'))
    return row ? { status: 200, body: { success: true, yearly_confirmed_on: row.yearly_confirmed_on } } : no(400, VERIFICATION_WORDS.onlyApproved)
  }
  if (action === 'customer_told') {
    const row = await changed(db.from(table).update({ customer_told_on: londonDay(now) }).eq('id', id).is('customer_told_on', null).is('struck_at', null).select('*'))
    return row ? { status: 200, body: { success: true, introduction: row } } : no(404, INTRO_WORDS.notFound)
  }
  if (action === 'strike') {
    const why = strikeReason(p.reason)
    if (!why) return no(400, INTRO_REFUSED.reason)
    const row = await changed(db.from(table).update({ struck_at: now.toISOString(), struck_reason: why }).eq('id', id).is('struck_at', null).select('*'))
    return row ? { status: 200, body: { success: true, introduction: row } } : no(404, INTRO_WORDS.notFound)
  }
  // introduce: both rows are read fresh, so a withdrawal or a changed member counts at once.
  const memberId = typeof p.memberId === 'string' ? p.memberId : ''
  if (!memberId) return no(400, INTRO_REFUSED.notApproved)
  const [request, member] = await Promise.all([db.from('help_requests').select(REQUEST).eq('id', id).maybeSingle(), db.from('firms_applications').select(MEMBER).eq('id', memberId).maybeSingle()])
  if (request.error) throw request.error
  if (member.error) throw member.error
  if (!request.data || !member.data) return no(404, INTRO_WORDS.notFound)
  const decided = introductionOf(p, request.data as IntroRequest, member.data as IntroMember, now)
  if (!decided.ok) return no(400, decided.error)
  const { data, error } = await db.from('introductions').insert([{ ...decided.row, introduced_at: now.toISOString() }]).select('*')
  if (error) {
    if ((error as { code?: string }).code === '23505') return no(409, INTRO_WORDS.already)
    throw error
  }
  return { status: 200, body: { success: true, introduction: Array.isArray(data) ? data[0] : null } }
}
