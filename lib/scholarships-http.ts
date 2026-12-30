// SC-1 (D691, D692): the admin "Scholarships" route's work: list, add, edit,
// status moves and "draft from official page". The route file checks the
// admin session first and then calls these. A listing is archived, not
// deleted; only an ARCHIVED listing can be deleted for good (SC-5c, D746). The list is the one shared directory for both sites
// (EthioTax shows its own selection later, D686), so it is not filtered by site.
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import {
  SCHOLARSHIP_ADMIN_COLUMNS, STATUS_MOVES, SCHOLARSHIP_STATUSES, inputFrom, publishProblems, rowValues, saveProblems, scholarshipFromRow,
  type Scholarship, type ScholarshipInput, type ScholarshipStatus,
} from '@/lib/scholarships-rules'
import { askDraft, draftHost, draftPrompt, parseDraft } from '@/lib/scholarships-draft'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import { refreshScholarshipsCache, scholarshipIndexNowUrls } from '@/lib/scholarships-public'
import { queueIndexNow } from '@/lib/indexnow'

function refuse(error: string, status: number, problems?: string[]): NextResponse {
  return NextResponse.json(problems ? { error, problems } : { error }, { status })
}

async function bodyOf(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json()
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const today = () => new Date().toISOString().slice(0, 10)

/** GET: every listing (any status), newest change first. */
export async function handleScholarshipsList(): Promise<NextResponse> {
  const { data, error } = await getServerSupabase('admin')
    .from('scholarships')
    .select(SCHOLARSHIP_ADMIN_COLUMNS)
    .order('updated_at', { ascending: false })
    .limit(2000)
  if (error || !data) {
    console.error('admin scholarships read failed:', errorCode(error))
    reportServerError('admin scholarships read failed', new Error('admin scholarships read failed'), { area: 'admin' })
    return refuse(W.loadFailed, 500)
  }
  const list = (data as unknown[]).map(scholarshipFromRow).filter((s): s is Scholarship => s !== null)
  return NextResponse.json({ scholarships: list })
}

/** POST: a new listing, always saved as a draft. */
export async function handleScholarshipAdd(req: NextRequest): Promise<NextResponse> {
  const body = await bodyOf(req)
  if (!body) return refuse(W.badRequest, 400)
  const input = inputFrom(body.input)
  const problems = saveProblems(input)
  if (problems.length > 0) return refuse(W.cannotSave, 400, problems)
  const { data, error } = await getServerSupabase('admin')
    .from('scholarships')
    .insert({ ...rowValues(input), status: 'draft' })
    .select(SCHOLARSHIP_ADMIN_COLUMNS)
    .single()
  if (error || !data) {
    if (errorCode(error) === '23505') return refuse(W.slugTaken, 409)
    console.error('admin scholarship add failed:', errorCode(error))
    reportServerError('admin scholarship add failed', new Error('admin scholarship add failed'), { area: 'admin' })
    if (errorCode(error) === 'unknown') { refreshScholarshipsCache(); return refuse(W.saveUnsure, 504) }   // nobody answered: it may stand
    return refuse(W.saveFailed, 500)
  }
  return NextResponse.json({ scholarship: scholarshipFromRow(data) })
}

/**
 * PATCH { id, input?, status?, checked? }: save the form and/or move the status;
 * `checked: true` (SC-4) records that the admin checked the facts against the
 * official page today (the public "checked <date>" moves only this way). The
 * address part (slug) of a listing that has been published never changes
 * (CLAUDE.md §6: published addresses). Publishing needs every publish rule.
 */
export async function handleScholarshipEdit(req: NextRequest): Promise<NextResponse> {
  const body = await bodyOf(req)
  const id = typeof body?.id === 'string' ? body.id : ''
  if (!body || !id) return refuse(W.badRequest, 400)
  const db = getServerSupabase('admin')
  const { data: row, error: readError } = await db.from('scholarships').select(SCHOLARSHIP_ADMIN_COLUMNS).eq('id', id).maybeSingle()
  if (readError) {
    console.error('admin scholarship read failed:', errorCode(readError))
    reportServerError('admin scholarship read failed', new Error('admin scholarship read failed'), { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
  const current = scholarshipFromRow(row)
  if (!current) return refuse(W.notFound, 404)
  // `seen`: the moment of the last change as the form was opened. Somebody else saved since then: their words are not written over (PA5).
  if (body.seen !== undefined && body.seen !== current.updatedAt) return refuse(W.changedMeanwhile, 409)

  const input: ScholarshipInput = body.input === undefined ? inputFrom(current) : inputFrom(body.input)
  if (current.publishedAt && input.slug !== current.slug) return refuse(W.slugFixed, 400)
  const next = body.status === undefined ? current.status : body.status
  if (!(SCHOLARSHIP_STATUSES as readonly string[]).includes(String(next))) return refuse(W.badRequest, 400)
  const status = next as ScholarshipStatus
  if (status !== current.status && !STATUS_MOVES[current.status].includes(status)) return refuse(W.badMove, 400)

  const problems = status === 'published' ? publishProblems(input) : saveProblems(input)
  if (problems.length > 0) return refuse(status === 'published' ? W.cannotPublish : W.cannotSave, 400, problems)

  const now = new Date().toISOString()
  const values: Record<string, unknown> = { ...rowValues(input), status, updated_at: now }
  if (status === 'published' && !current.publishedAt) values.published_at = now
  // SC-4 (D714): only a person's own check moves the "facts checked" date; the link check never does.
  // SC-5 (D724): the page as it was at that check becomes the reviewed page (clears "Official page changed").
  if (body.checked === true) {
    values.last_checked_at = now
    if (current.pageFingerprint) values.page_fingerprint_reviewed = current.pageFingerprint
  }
  const write = db.from('scholarships').update(values).eq('id', id)
  const { data, error } = await (current.updatedAt === null ? write.is('updated_at', null) : write.eq('updated_at', current.updatedAt)).select(SCHOLARSHIP_ADMIN_COLUMNS).maybeSingle()
  // Nothing written, and nothing refused: the row was saved by somebody else between the read and the write.
  if (!error && !data) return refuse(W.changedMeanwhile, 409)
  if (error || !data) {
    if (errorCode(error) === '23505') return refuse(W.slugTaken, 409)
    console.error('admin scholarship edit failed:', errorCode(error))
    reportServerError('admin scholarship edit failed', new Error('admin scholarship edit failed'), { area: 'admin' })
    if (errorCode(error) === 'unknown') { refreshScholarshipsCache(); return refuse(W.saveUnsure, 504) }   // nobody answered: it may stand
    return refuse(W.saveFailed, 500)
  }
  // SC-3 (D709 (1), (7)): the public pages read the change at once; a public listing that is
  // published, edited or taken down is announced to the search engines (live site only).
  refreshScholarshipsCache()
  if (status === 'published' || current.status === 'published') queueIndexNow(scholarshipIndexNowUrls(input.slug))
  return NextResponse.json({ scholarship: scholarshipFromRow(data) })
}

/**
 * DELETE { id }: SC-5c (D746) - removes ONE archived listing for good. Only an
 * archived listing can go: the public pages show published listings only, so
 * no public address changes. The status is asked again inside the delete
 * itself, so a listing moved out of Archived in the meantime is never removed.
 */
export async function handleScholarshipDelete(req: NextRequest): Promise<NextResponse> {
  const body = await bodyOf(req)
  const id = typeof body?.id === 'string' ? body.id : ''
  if (!body || !id) return refuse(W.badRequest, 400)
  const db = getServerSupabase('admin')
  const { data: row, error: readError } = await db.from('scholarships').select(SCHOLARSHIP_ADMIN_COLUMNS).eq('id', id).maybeSingle()
  if (readError) {
    console.error('admin scholarship delete read failed:', errorCode(readError))
    reportServerError('admin scholarship delete read failed', new Error('admin scholarship delete read failed'), { area: 'admin' })
    return refuse(W.deleting.failed, 500)
  }
  const current = scholarshipFromRow(row)
  if (!current) return refuse(W.notFound, 404)
  if (current.status !== 'archived') return refuse(W.deleting.onlyArchived, 400)
  const { data, error } = await db.from('scholarships').delete().eq('id', id).eq('status', 'archived').select('id')
  if (error || !Array.isArray(data)) {
    console.error('admin scholarship delete failed:', errorCode(error))
    reportServerError('admin scholarship delete failed', new Error('admin scholarship delete failed'), { area: 'admin' })
    return refuse(W.deleting.failed, 500)
  }
  // No row removed: it left Archived between the read and the delete.
  if (data.length !== 1) return refuse(W.deleting.onlyArchived, 400)
  return NextResponse.json({ deleted: id })
}

/**
 * POST ?part=draft { url, mode }: mode 'prompt' returns the prompt for the
 * owner's own AI; mode 'paste' parses a pasted answer ({ answer }); mode 'ai'
 * asks the AI here (web fetch limited to the official host). Nothing is saved.
 */
export async function handleScholarshipDraft(req: NextRequest): Promise<NextResponse> {
  const body = await bodyOf(req)
  const url = typeof body?.url === 'string' ? body.url.trim() : ''
  if (!body || !draftHost(url)) return refuse(W.needOfficialUrl, 400)
  if (body.mode === 'prompt') return NextResponse.json({ prompt: draftPrompt(url, today()) })
  let text: string
  if (body.mode === 'paste') {
    text = typeof body.answer === 'string' ? body.answer : ''
  } else {
    const answer = await askDraft(url, today())
    if (!answer.ok) return refuse(answer.cut ? W.aiCutOff : W.aiFailed, 502)
    text = answer.text
  }
  const result = parseDraft(text, url)
  if (!result.ok) return refuse(result.reason === 'no-json' ? W.noJson : W.needOfficialUrl, 422)
  return NextResponse.json({ draft: result.draft, dropped: result.dropped, problems: publishProblems(result.draft) })
}
