import { NextRequest } from 'next/server'
import { getServerSupabase } from '@/lib/supabase-server'
import { findProvider } from '@/lib/providers'
import { READ_REFUSED } from '@/lib/write-refused'
import { getAdapter } from '@/lib/adapters'
import { normalise, type NormalisedJob } from '@/lib/ingestion/normalise'
import { validate, explainRelevance } from '@/lib/ingestion/validate'
import { computeDedupHash } from '@/lib/ingestion/deduplicate'
import { computeQualityMetrics } from '@/lib/ingestion/quality'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { reportServerError } from '@/lib/report-error'

export const maxDuration = 60

function getSupabase() {
  return getServerSupabase('admin')
}

type Verdict = 'would_insert' | 'would_deduplicate' | 'would_reject'

// ── POST /api/roodber8/providers/[slug]/preview ── runs the real pipeline
// (fetch → normalise → validate → dedup existence check) and writes NOTHING:
// no provider_runs row, no provider_errors row, no jobs insert, no
// job_providers update.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { slug } = await params
  // A read that failed is never "not found" (PA5).
  const provider = await findProvider(slug).catch(() => undefined)
  if (provider === undefined) return Response.json({ ok: false, error: READ_REFUSED }, { status: 503 })
  if (!provider) {
    return Response.json({ ok: false, error: 'Provider not found' }, { status: 404 })
  }

  let body: unknown = {}
  try {
    const text = await req.text()
    body = text ? JSON.parse(text) : {}
  } catch (error) {
    reportServerError('admin provider preview request unreadable', error, { area: 'admin' })
    return Response.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 })
  }
  const b = (typeof body === 'object' && body !== null) ? (body as Record<string, unknown>) : {}

  const keyword = typeof b.keyword === 'string' && b.keyword.trim() ? b.keyword.trim() : undefined
  const maxPages = typeof b.maxPages === 'number' && Number.isFinite(b.maxPages) && b.maxPages > 0
    ? Math.floor(b.maxPages) : 1
  const sampleSize = typeof b.sampleSize === 'number' && Number.isFinite(b.sampleSize) && b.sampleSize > 0
    ? Math.floor(b.sampleSize) : 10

  let adapter
  try {
    adapter = getAdapter(provider.adapter_key)
  } catch (err) {
    reportServerError('admin provider preview adapter missing', err, { area: 'admin' })
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    )
  }

  const startedAt = Date.now()

  try {
    const adapterResult = await adapter.fetch(provider, { keyword, maxPages, maxKeywords: 1 })
    const rawJobs = adapterResult.jobs

    const normalised = rawJobs.map(raw => normalise(raw, provider))
    const { valid, rejected, rejectionReasons } = validate(normalised, provider.enforce_relevance ?? false)

    // ── Dedup existence check — SELECT only, never an INSERT ──────────────
    const withHashes = await Promise.all(
      valid.map(async job => ({
        job,
        dedup_hash: await computeDedupHash(job.title, job.company_name, job.location_text),
      }))
    )
    const uniqueHashes = Array.from(new Set(withHashes.map(w => w.dedup_hash)))
    let existingHashes = new Set<string>()
    if (uniqueHashes.length > 0) {
      const supabase = getSupabase()
      const { data: existingRows, error: existingError } = await supabase
        .from('jobs')
        .select('dedup_hash')
        .in('dedup_hash', uniqueHashes)
      // TB1: without this read every known job would be called new.
      if (existingError) return Response.json({ ok: false, error: READ_REFUSED }, { status: 503 })
      existingHashes = new Set((existingRows ?? []).map(r => r.dedup_hash as string))
    }

    const dedupInfo = new Map<NormalisedJob, { dedup_hash: string; verdict: Verdict; already_exists: boolean }>()
    const seenInBatch = new Set<string>()
    let wouldInsert = 0
    let wouldDeduplicate = 0
    for (const { job, dedup_hash } of withHashes) {
      const isBatchDup = seenInBatch.has(dedup_hash)
      if (!isBatchDup) seenInBatch.add(dedup_hash)
      const alreadyExists = existingHashes.has(dedup_hash)
      const isDuplicate = isBatchDup || alreadyExists
      if (isDuplicate) wouldDeduplicate++
      else wouldInsert++
      dedupInfo.set(job, {
        dedup_hash,
        verdict: isDuplicate ? 'would_deduplicate' : 'would_insert',
        already_exists: alreadyExists,
      })
    }

    // ── Quality metrics — single shared implementation (lib/ingestion/
    // quality.ts), computed over every normalised (fetched) row.
    // relevanceRate is the taxonomy check, independent of validate()
    // above. Never persisted here — persistence only happens on the
    // real ingest path (app/api/ingest/[slug]/route.ts).
    const metrics = computeQualityMetrics(normalised)

    // ── Samples — first `sampleSize` rows, in original fetch order ────────
    const sampleSlice = normalised.slice(0, sampleSize)
    const sampleRaw = rawJobs.slice(0, sampleSize)
    const samples = await Promise.all(
      sampleSlice.map(async (job, i) => {
        const rejectReason = rejectionReasons.get(job.slug) ?? null
        const dedup = dedupInfo.get(job)
        // Rejected rows never reach the dedup check in production — the hash
        // is computed here purely for display, DB existence is left unknown.
        const dedup_hash = dedup?.dedup_hash
          ?? await computeDedupHash(job.title, job.company_name, job.location_text)
        const verdict: Verdict = rejectReason ? 'would_reject' : (dedup?.verdict ?? 'would_insert')
        // Explained regardless of verdict — a rejected job shows why
        // (empty matches), a kept job shows what saved it.
        const relevance = explainRelevance(job.title, job.description)
        return {
          raw: sampleRaw[i],
          normalised: job,
          verdict,
          reject_reason: rejectReason,
          quality_flags: job.quality_flags,
          dedup_hash,
          already_exists: dedup?.already_exists ?? false,
          relevance,
        }
      })
    )

    // ── keywords_used — best-effort, without duplicating adapter internals ─
    // If the caller passed an explicit keyword, that's exactly what was
    // queried. Otherwise: generic-rest's fallback keyword source is the
    // provider row itself (knowable here); adzuna picks one keyword off its
    // internal, non-exported keyword list by cursor position, which this
    // route has no way to know without the adapter reporting it back — so
    // it is reported as unknown ([]) rather than guessed.
    const keywordsUsed = keyword
      ? [keyword]
      : provider.adapter_key === 'generic-rest'
        ? (Array.isArray(provider.keywords) ? provider.keywords : [])
        : []

    const durationMs = Date.now() - startedAt

    return Response.json({
      ok: true,
      provider: {
        slug: provider.slug,
        name: provider.name,
        adapter_key: provider.adapter_key,
        auth_type: provider.auth_type,
        enforce_relevance: provider.enforce_relevance ?? false,
      },
      request: {
        url_pattern: provider.base_url,
        keywords_used: keywordsUsed,
        pages_fetched: adapterResult.pagesFetched,
      },
      totals: {
        fetched: rawJobs.length,
        would_insert: wouldInsert,
        would_deduplicate: wouldDeduplicate,
        would_reject: rejected.length,
        duration_ms: durationMs,
      },
      quality: {
        relevance_rate: metrics.relevanceRate,
        avg_description_length: metrics.avgDescriptionLength,
        field_coverage: {
          ...metrics.fieldCoverage,
          // NormalisedJob (lib/ingestion/normalise.ts) has no `category`
          // field — nothing to measure coverage of. Kept in the response
          // to match the documented shape; always 0.
          category: 0,
        },
      },
      samples,
      adapter_errors: adapterResult.errors ?? [],
    })
  } catch (err: unknown) {
    reportServerError('admin provider preview failed', err, { area: 'admin' })
    const durationMs = Date.now() - startedAt
    const message = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error: message, durationMs }, { status: 502 })
  }
}
