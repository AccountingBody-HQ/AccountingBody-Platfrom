import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase-server'
import { findProvider } from '@/lib/providers'
import { READ_REFUSED } from '@/lib/write-refused'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { REGISTERED_ADAPTER_KEYS, isRegisteredAdapterKey } from '@/lib/adapters'
import { checkRead } from '@/lib/db-check'
import { reportServerError } from '@/lib/report-error'
import { PROVIDER_NOT_SAVED, providerProblem } from '@/lib/provider-rules'
import { deleteAnswer, errorCode, keepCopyBeforeDelete, snapshotProvider } from '@/lib/recycle-bin'

function getSupabase() {
  return getServerSupabase('admin')
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

function str(v: unknown, fallback: string | null = ''): string {
  return typeof v === 'string' ? v : (fallback ?? '')
}

function num(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// Nullable number: an explicit null clears the column; a missing/invalid
// value leaves the existing value untouched.
function numOrNull(v: unknown, fallback: number | null): number | null {
  if (v === null) return null
  if (v === undefined) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function boolOr(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

function toArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  if (typeof v !== 'string') return []
  return v.split(',').map(s => s.trim()).filter(Boolean)
}

// Same undefined-vs-omitted distinction numOrNull() already applies to the
// numeric fields: a field left out of a partial PATCH keeps the existing row
// value; an explicitly-sent array or comma-string is still parsed by toArray().
function toArrayOr(v: unknown, fallback: string[]): string[] {
  if (v === undefined) return fallback
  return toArray(v)
}

function parseJsonField(v: unknown, fallback: Record<string, unknown> = {}): Record<string, unknown> {
  // Field omitted from a partial PATCH — keep the current row value.
  if (v === undefined) return fallback
  // Already-parsed plain object (not an array, not null): a caller that builds
  // the value live and submits it as JSON rather than a typed-out string — the
  // Add/Edit provider forms already do this, and the planned field-mapping UI
  // will too. Without this branch an object submission returned {ok:true} while
  // silently keeping the old value (Rule 122).
  if (isRecord(v) && !Array.isArray(v)) return v
  // String — unchanged: JSON.parse, then the isRecord check, falling back on a
  // parse failure or a non-object result.
  if (typeof v === 'string') {
    if (!v.trim()) return fallback
    try {
      const parsed = JSON.parse(v)
      return isRecord(parsed) ? parsed : fallback
    } catch {
      return fallback
    }
  }
  // number | boolean | array | explicit null — unchanged: keep the row value.
  return fallback
}

type RouteParams = { params: Promise<{ slug: string }> }

// ── PATCH /api/roodber8/providers/[slug]/edit ── update an existing provider
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { slug } = await params
  // A read that failed is never "not found" (PA5).
  const existing = await findProvider(slug).catch(() => undefined)
  if (existing === undefined) return NextResponse.json({ ok: false, error: READ_REFUSED }, { status: 503 })
  if (!existing) {
    return NextResponse.json({ ok: false, error: 'Provider not found' }, { status: 404 })
  }

  let body: unknown
  try { body = await req.json() }
  catch (error) {
    reportServerError('admin provider edit request unreadable', error, { area: 'admin' })
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  if (!isRecord(body)) {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 })
  }

  const name = str(body.name, existing.name).trim()
  const baseUrl = str(body.base_url, existing.base_url ?? '').trim()
  const adapterKey = str(body.adapter_key, existing.adapter_key).trim()

  if (!name) {
    return NextResponse.json({ ok: false, error: 'Name is required' }, { status: 400 })
  }
  if (!baseUrl) {
    return NextResponse.json({ ok: false, error: 'Base URL is required' }, { status: 400 })
  }
  if (!adapterKey) {
    return NextResponse.json({ ok: false, error: 'Adapter Key is required' }, { status: 400 })
  }

  // Parity with the create route — but only enforced on a value the request
  // actually submits, so a partial PATCH that omits these fields still falls
  // back to the (already-valid) existing row values.
  if (
    body.base_url !== undefined &&
    (typeof body.base_url !== 'string' ||
      !body.base_url.startsWith('https://') ||
      body.base_url.length > 500)
  ) {
    return NextResponse.json(
      { ok: false, error: 'base_url must start with https:// and be at most 500 characters' },
      { status: 400 }
    )
  }
  if (body.adapter_key !== undefined && !isRegisteredAdapterKey(body.adapter_key)) {
    return NextResponse.json(
      { ok: false, error: `adapter_key must be one of: ${REGISTERED_ADAPTER_KEYS.join(', ')}` },
      { status: 400 }
    )
  }

  // PA2: what cannot be read or is out of its limits is said, never dropped in silence.
  const problem = providerProblem(body)
  if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 400 })

  const supabase = getSupabase()
  const all: Record<string, unknown> = {
    name,
    provider_type:           str(body.provider_type, existing.provider_type),
    adapter_key:             adapterKey,
    status:                  str(body.status, existing.status),
    priority:                num(body.priority, existing.priority),
    country_codes:           toArrayOr(body.country_codes, existing.country_codes),
    regions:                 toArrayOr(body.regions, existing.regions),
    platform_tags:           toArrayOr(body.platform_tags, existing.platform_tags),
    keywords:                toArrayOr(body.keywords, existing.keywords),
    source_score:            num(body.source_score, existing.source_score),
    source_name:             str(body.source_name, existing.source_name) || null,
    base_url:                baseUrl,
    auth_type:               str(body.auth_type, existing.auth_type),
    request_config:          parseJsonField(body.request_config, existing.request_config),
    auth_config:             parseJsonField(body.auth_config, existing.auth_config),
    field_mapping:           parseJsonField(body.field_mapping, existing.field_mapping),
    response_path:           str(body.response_path, existing.response_path) || null,
    pagination_style:        str(body.pagination_style, existing.pagination_style ?? 'none'),
    max_pages_per_run:       num(body.max_pages_per_run, existing.max_pages_per_run),
    fetch_interval_minutes:  num(body.fetch_interval_minutes, existing.fetch_interval_minutes),
    fetch_offset_minutes:    num(body.fetch_offset_minutes, existing.fetch_offset_minutes),
    commercial_terms:        str(body.commercial_terms, existing.commercial_terms) || null,
    notes:                   str(body.notes, existing.notes) || null,
    enforce_relevance:       boolOr(body.enforce_relevance, existing.enforce_relevance ?? false),
    keyword_cursor:          num(body.keyword_cursor, existing.keyword_cursor ?? 0),
    rate_limit_rpm:          numOrNull(body.rate_limit_rpm, existing.rate_limit_rpm),
    rate_limit_daily:        numOrNull(body.rate_limit_daily, existing.rate_limit_daily),
    data_ownership:          str(body.data_ownership, existing.data_ownership) || null,
  }
  // Only what was sent is written: what the import or somebody else changed since the read above stays as it is (PA5).
  const values = Object.fromEntries(Object.entries(all).filter(([k]) => body[k] !== undefined))
  if (Object.keys(values).length === 0) return NextResponse.json({ ok: true })
  const { data: saved, error } = await supabase
    .from('job_providers')
    .update(values)
    .eq('slug', slug)
    .select('id')

  if (error) {
    reportServerError('admin provider save failed', error, { area: 'admin' })
    return NextResponse.json({ ok: false, error: PROVIDER_NOT_SAVED }, { status: 500 })
  }
  if (!Array.isArray(saved) || saved.length !== 1) return NextResponse.json({ ok: false, error: 'Provider not found' }, { status: 404 })

  return NextResponse.json({ ok: true })
}

// ── DELETE /api/roodber8/providers/[slug]/edit ── delete a provider (blocked if it has active jobs)
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { slug } = await params
  // A read that failed is never "not found" (PA5).
  const existing = await findProvider(slug).catch(() => undefined)
  if (existing === undefined) return NextResponse.json({ ok: false, error: READ_REFUSED }, { status: 503 })
  if (!existing) {
    return NextResponse.json({ ok: false, error: 'Provider not found' }, { status: 404 })
  }

  const supabase = getSupabase()

  const activeJobsRead = checkRead(
    await supabase
      .from('jobs')
      .select('id', { count: 'exact', head: true })
      .eq('provider_id', existing.id)
      .eq('status', 'active'),
    'providers/edit DELETE: active job count',
  )
  if (!activeJobsRead.ok) {
    return NextResponse.json(
      { ok: false, error: "Could not check this provider's jobs. Nothing was deleted." },
      { status: 500 }
    )
  }
  const activeJobCount = activeJobsRead.count

  if ((activeJobCount ?? 0) > 0) {
    return NextResponse.json(
      { ok: false, error: 'Cannot delete provider with active jobs — pause it and wait for jobs to expire' },
      { status: 409 }
    )
  }

  // A copy of the provider and its run history goes to the recycle bin first
  // (the run error log is not kept).
  const kept = await keepCopyBeforeDelete(supabase, await snapshotProvider(supabase, slug), {
    kind: 'job_provider',
    sourceTable: 'job_providers',
    label: (row) => `${typeof row.name === 'string' && row.name.trim() ? row.name.trim() : slug} (run error log not kept)`,
    notFound: 'Provider not found',
  })
  if (!kept.ok) {
    return NextResponse.json({ ok: false, error: kept.error }, { status: kept.status })
  }

  const { error } = await supabase
    .from('job_providers')
    .delete()
    .eq('slug', slug)

  if (error) {
    console.error('providers/edit DELETE failed', errorCode(error))
    const told = deleteAnswer(error)
    return NextResponse.json({ ok: false, ...told.body }, { status: told.status })
  }

  return NextResponse.json({ ok: true, binId: kept.binId })
}
