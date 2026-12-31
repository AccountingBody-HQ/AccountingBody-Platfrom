// Personal data tool (lib/personal-data.ts): find, export or erase everything
// the database holds about one person, by e-mail address.
// POST only, so the address is never part of a web address (and never in
// access logs). Body: { action: 'find' | 'export' | 'erase', email, confirm? }.
// Every answer carries Cache-Control: no-store. Logs carry counts and short
// codes only.

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { jobIndexNowUrl, queueIndexNow } from '@/lib/indexnow'
import { isOver } from '@/lib/job-strip'
import {
  OUTSIDE_OUR_DATABASE,
  erasePerson,
  findPerson,
  normaliseEmail,
  exportRow, redactRow, sameEmail,
  type FindResult,
} from '@/lib/personal-data'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

type Found = Extract<FindResult, { ok: true }>

function binList(found: Found) {
  return found.bin.map((item) => ({ id: item.id, kind: item.kind, label: item.label, deleted_at: item.deleted_at }))
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()

  const body: unknown = await req.json().catch(() => undefined)
  if (body === undefined || body === null || typeof body !== 'object') return answer({ error: 'Invalid JSON' }, 400)
  const { action, email: rawEmail, confirm } = body as { action?: unknown; email?: unknown; confirm?: unknown }
  if (action !== 'find' && action !== 'export' && action !== 'erase') return answer({ error: 'Unknown action' }, 400)
  const email = normaliseEmail(rawEmail)
  if (!email) return answer({ error: 'Enter one full e-mail address.' }, 400)

  // An erase needs the address typed again, exactly. Nothing is read or
  // changed without it.
  if (action === 'erase' && normaliseEmail(confirm) !== email) {
    return answer({ error: 'Type the same e-mail address again to confirm. Nothing was erased.' }, 400)
  }

  const supabase = getServerSupabase('admin')
  const found = await findPerson(supabase, email)
  if (!found.ok) {
    const nothing = action === 'erase' ? 'Nothing was erased.' : 'Nothing was shown.'
    return answer({ error: `Could not read ${found.label}. ${nothing}` }, 500)
  }

  if (action === 'find') {
    return answer({
      sources: found.sources.map(({ source, rows }) => ({
        table: source.table,
        label: source.label,
        action: source.action,
        note: source.action === 'erase' ? null : source.note ?? null,
        count: rows.length,
        rows: rows.map(redactRow),
      })),
      recycle_bin: binList(found),
      outside_our_database: OUTSIDE_OUR_DATABASE,
    })
  }

  if (action === 'export') {
    const document = {
      generated_at: new Date().toISOString(),
      email,
      sources: Object.fromEntries(found.sources.map(({ source, rows }) => [source.table, rows.map(row => exportRow(source.table, row, email))])),
      recycle_bin: found.bin.map((item) => ({
        id: item.id,
        kind: item.kind,
        label: item.label,
        deleted_at: item.deleted_at,
        rows: item.rows.map(({ table, row }) => ({ table, row: exportRow(table, row, email) })),
      })),
      outside_our_database: OUTSIDE_OUR_DATABASE,
    }
    const total = found.sources.reduce((n, s) => n + s.rows.length, 0)
    console.info('personal-data: export', 'rows', total, 'bin', found.bin.length)
    return new NextResponse(JSON.stringify(document, null, 2), {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="personal-data-export.json"',
      },
    })
  }

  // Erase: exactly the rows and bin copies just found, by id; an employer's post stays without the person.
  const result = await erasePerson(supabase, found, email)
  const sum = (counts: Record<string, number>) => Object.values(counts).reduce((n, c) => n + c, 0)
  console.info('personal-data: erase', result.ok ? 'complete' : 'stopped', 'rows', sum(result.deleted), 'stripped', sum(result.stripped))
  // A post that was open is closed now: the search engines are told, as when the team closes one.
  // NL8: the posts are done one after the other, so when the erase stopped half way the first ones of the list are done.
  const closed = (found.sources.find(s => s.source.table === 'jobs')?.rows ?? []).slice(0, result.stripped.jobs ?? 0).filter(row => !isOver(row.status))
  const live = closed.filter(row => row.status === 'active')
  if (live.length > 0) queueIndexNow(live.map(row => jobIndexNowUrl(row)))
  // NL8: a post that somebody else posted closed too, because the person took its applications: that employer does not know.
  const others = closed.filter(row => !sameEmail(row.employer_email, email)).map(row => String(row.title ?? ''))
  const summary = { deleted: result.deleted, stripped: result.stripped, closed_for_others: others, done: result.done, not_done: result.notDone, kept: result.kept }
  if (!result.ok) {
    return answer(
      {
        error: `Erase stopped at ${result.failed?.label ?? 'a table'}. The tables listed as done were erased; the others were not, or not to the end. Run the erase again to finish.`,
        ...summary,
      },
      500,
    )
  }
  return answer({ success: true, ...summary })
}
