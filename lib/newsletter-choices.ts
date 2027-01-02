// MK1: a reader's own choice of what the newsletter sends. Server only.
//
// - The signed link of an e-mail names the row; nobody can be looked up by an address here.
// - Opening the page reads the choice and changes nothing; only the button writes it.
// - Only a row that is on the list (subscribed, or waiting for its confirmation) has a choice. One that has left is told so, and
//   a choice never brings anybody back onto the list.
// - Log lines are a short label and an error code only.

import { reportServerError } from './report-error'
import { errorCode } from './newsletter-signup'
import { keptTopics, readTopics, type Topic } from './newsletter-topics'
import { verifyChoicesToken } from './newsletter-tokens'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>
const ON_THE_LIST = ['subscribed', 'pending']

export type ChoicesRead = { kind: 'read'; topics: Topic[] | null } | { kind: 'left' } | { kind: 'invalid' } | { kind: 'server-error' }

export async function readChoices(supabase: () => Db, token: unknown): Promise<ChoicesRead> {
  const claim = await verifyChoicesToken(token)
  if (!claim) return { kind: 'invalid' }
  try {
    const { data, error } = await supabase().from('email_subscribers').select('status, topics').eq('id', claim.id).eq('platform', claim.platform).maybeSingle()
    if (error) throw error
    const row = data as { status?: string | null; topics?: unknown } | null
    return row && ON_THE_LIST.includes(row.status ?? '') ? { kind: 'read', topics: keptTopics(row.topics) } : { kind: 'left' }
  } catch (error) {
    console.error('newsletter choices: not read', errorCode(error))
    reportServerError('newsletter choices: not read', error, { area: 'public' })
    return { kind: 'server-error' }
  }
}

export type ChoicesSaved = { kind: 'saved'; topics: Topic[] | null } | { kind: 'nothing-chosen' } | { kind: 'left' } | { kind: 'invalid' } | { kind: 'server-error' }

export async function saveChoices(supabase: () => Db, token: unknown, value: unknown): Promise<ChoicesSaved> {
  const claim = await verifyChoicesToken(token)
  if (!claim) return { kind: 'invalid' }
  const choice = readTopics(value)
  if (!choice.ok) return { kind: 'nothing-chosen' }
  try {
    const { data, error } = await supabase().from('email_subscribers').update({ topics: choice.topics }).eq('id', claim.id).eq('platform', claim.platform).in('status', ON_THE_LIST).select('id')
    if (error) throw error
    return (data as unknown[] | null)?.length === 1 ? { kind: 'saved', topics: choice.topics } : { kind: 'left' }
  } catch (error) {
    console.error('newsletter choices: not saved', errorCode(error))
    reportServerError('newsletter choices: not saved', error, { area: 'public' })
    return { kind: 'server-error' }
  }
}
