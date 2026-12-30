/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { deleteAnswer, errorCode, keepCopyBeforeDelete, snapshotRows } from '@/lib/recycle-bin'
import { VERIFICATION_WORDS, londonDay, verificationChange } from '@/lib/network-verification'
import { isNotYetConfirmed } from '@/lib/network-confirm'
import { handleIntroAction, isIntroAction } from '@/lib/introductions-admin'
import { NOTES_MAX, RECORD_WORDS, notesColumn, statusChange } from '@/lib/admin-records'
import { APPLICATION_STATUSES, LEFT_ONLY_APPROVED_TEXT, LEFT_STATUS, UNCONFIRMED_STATUS_TEXT, UNKNOWN_STATUS_TEXT } from '@/lib/network-application'

export const runtime = 'nodejs'

function getClient() {
  return getServerSupabase('admin')
}

// POST /api/admin/actions
// body: { action, table, id, payload }
export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  try {
    const { action, table, id, payload } = await req.json()

    if (!action || !table || !id) {
      return NextResponse.json({ error: 'action, table and id are required' }, { status: 400 })
    }

    // Whitelist allowed tables and actions for security
    const ALLOWED: Record<string, string[]> = {
      help_requests:            ['update_status', 'update_notes', 'delete'],
      contact_submissions:      ['update_status', 'update_notes', 'delete'],
      firms_applications:       ['update_status', 'update_notes', 'update_verification', 'delete'],
      email_subscribers:        ['update_status', 'delete'],
      job_seeker_registrations: ['update_status', 'update_notes', 'delete'],
      employer_briefs:          ['update_status', 'update_notes', 'delete'],
    }

    // IR-1: a withdrawn request, an introduction and a member's yearly word have their own rules.
    if (typeof table === 'string' && typeof action === 'string' && isIntroAction(table, action)) {
      const done = await handleIntroAction(getClient(), table, action, String(id), payload)
      return NextResponse.json(done.body, { status: done.status })
    }

    if (!Object.hasOwn(ALLOWED, table) || !ALLOWED[table].includes(action)) {
      return NextResponse.json({ error: 'Action not permitted' }, { status: 403 })
    }

    const supabase = getClient()

    if (action === 'delete') {
      // A copy goes to the recycle bin first; the label never holds a name or e-mail.
      const kept = await keepCopyBeforeDelete(supabase, await snapshotRows(supabase, table, { id: String(id) }), {
        kind: 'form_entry',
        sourceTable: table,
        sourceId: String(id),
        label: () => `${table} entry ${String(id).slice(0, 8)}`,
        notFound: 'Not found. Nothing was deleted.',
      })
      if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) {
        console.error('admin/actions delete failed', errorCode(error))
        const told = deleteAnswer(error)
        return NextResponse.json(told.body, { status: told.status })
      }
      return NextResponse.json({ success: true, binId: kept.binId })
    }

    if (action === 'update_status') {
      if (!payload?.status) {
        return NextResponse.json({ error: 'status is required in payload' }, { status: 400 })
      }

      const now = new Date().toISOString()
      let update: Record<string, string | null> = { status: payload.status }

      // A1-3: the rules of an application's status are kept here, not only on the card.
      if (table === 'firms_applications') {
        if (!APPLICATION_STATUSES.includes(payload.status)) {
          return NextResponse.json({ error: UNKNOWN_STATUS_TEXT }, { status: 400 })
        }
        const { data: current, error: readError } = await supabase
          .from(table).select('status, confirm_token, confirmed_at').eq('id', id).maybeSingle()
        if (readError) throw readError
        if (!current) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
        if (isNotYetConfirmed(current) && (payload.status === 'approved' || payload.status === 'under_review')) {
          return NextResponse.json({ error: UNCONFIRMED_STATUS_TEXT }, { status: 409 })
        }
        if (payload.status === LEFT_STATUS) {
          if (current.status !== 'approved' && current.status !== LEFT_STATUS) {
            return NextResponse.json({ error: LEFT_ONLY_APPROVED_TEXT }, { status: 409 })
          }
          // The day the member left starts the 12 months (D959); saving it again keeps the first day.
          if (current.status !== LEFT_STATUS) update.left_at = now
        } else if (current.status === LEFT_STATUS) {
          update.left_at = null
        }
        // A new decision has not been told yet; saving the same one again changes neither its day nor that.
        if ((payload.status === 'approved' || payload.status === 'rejected') && payload.status !== current.status) { update.reviewed_at = now; update.decision_emailed_at = null }
      } else {
        // PA1: the states of the other records, and what each writes, stand in lib/admin-records.ts.
        const { data: current, error: readError } = await supabase.from(table).select('status').eq('id', id).maybeSingle()
        if (readError) throw readError
        if (!current) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
        const change = statusChange(table, (current as { status: string | null }).status, payload.status, now)
        if (!change.ok) return NextResponse.json({ error: change.error }, { status: change.status })
        update = change.update
      }

      const { data, error } = await supabase.from(table).update(update).eq('id', id).select('id')
      if (error) throw error
      if (!Array.isArray(data) || data.length !== 1) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
      return NextResponse.json({ success: true })
    }

    if (action === 'update_notes') {
      const notes = typeof payload?.notes === 'string' ? payload.notes.slice(0, NOTES_MAX) : null
      // PA3: `was` is what the writer had read. When a colleague saved other words since, theirs are shown, not replaced.
      if (typeof payload?.was === 'string') {
        const { data: now, error: readError } = await supabase.from(table).select(notesColumn(table)).eq('id', id).maybeSingle()
        if (readError) throw readError
        if (!now) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
        const held = (now as unknown as Record<string, string | null>)[notesColumn(table)] ?? ''
        if (held !== payload.was && held !== (notes ?? '')) return NextResponse.json({ error: RECORD_WORDS.notesMoved, held }, { status: 409 })
      }
      const { data, error } = await supabase.from(table).update({ [notesColumn(table)]: notes }).eq('id', id).select('id')
      if (error) throw error
      if (!Array.isArray(data) || data.length !== 1) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
      return NextResponse.json({ success: true })
    }

    // VP-1 (D761, D762): what the owner checked about an approved network member, and when.
    if (action === 'update_verification') {
      const { data: row, error: readError } = await supabase.from(table).select('status').eq('id', id).maybeSingle()
      if (readError) throw readError
      if (!row) return NextResponse.json({ error: VERIFICATION_WORDS.notFound }, { status: 404 })
      const change = verificationChange(payload, (row as { status?: string | null }).status, londonDay())
      if (!change.ok) return NextResponse.json({ error: change.error }, { status: 400 })
      // Marking as verified asks for the status again inside the write itself.
      const write = supabase.from(table).update(change.update).eq('id', id)
      const { data, error } = await (change.update.verified_on ? write.eq('status', 'approved') : write).select('id')
      if (error) throw error
      if (!Array.isArray(data) || data.length !== 1) return NextResponse.json({ error: VERIFICATION_WORDS.onlyApproved }, { status: 400 })
      return NextResponse.json({ success: true, verification: change.update })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err: any) {
    // The code alone: the database adds the whole refused row to its message, a person's name and address with it.
    console.error('admin/actions error:', errorCode(err))
    reportServerError('admin record action failed', err, { area: 'admin' })
    return NextResponse.json({ error: RECORD_WORDS.notSaved }, { status: 500 })
  }
}
