import { NextRequest } from 'next/server'
import { getServerSupabase } from '@/lib/supabase-server'
import { getAllProviders, getLatestRunPerProvider, type ProviderRun } from '@/lib/providers'
import { reportServerError } from '@/lib/report-error'
import { PROVIDER_NOT_SAVED } from '@/lib/provider-rules'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'

function getSupabase() {
  return getServerSupabase('admin')
}

// ── GET /api/roodber8/providers ── all providers with their latest run
export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  // A failed read is an error, never "no providers".
  let providers: Awaited<ReturnType<typeof getAllProviders>>, runBySlug: Record<string, ProviderRun>
  try {
    [providers, runBySlug] = await Promise.all([getAllProviders(), getLatestRunPerProvider()])
  } catch (error) {
    reportServerError('admin providers read failed', error, { area: 'admin' })
    return Response.json({ error: 'Could not read the providers.' }, { status: 500 })
  }

  const enriched = providers.map(p => ({
    ...p,
    latest_run: runBySlug[p.slug] ?? null,
  }))

  return Response.json({ providers: enriched })
}

// ── PATCH /api/roodber8/providers ── body: { slug, status } — active/paused toggle
export async function PATCH(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  // TB1: a request that cannot be read is refused in words, like a wrong one.
  const body = await req.json().catch(() => null) as { slug?: unknown; status?: unknown } | null
  const slug = typeof body?.slug === 'string' ? body.slug : '', status = typeof body?.status === 'string' ? body.status : ''

  if (!slug || !['active', 'paused'].includes(status)) {
    return Response.json({ error: 'Invalid request' }, { status: 400 })
  }

  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('job_providers')
    .update({ status })
    .eq('slug', slug)
    .select('id')

  if (error) {
    reportServerError('admin provider switch failed', error, { area: 'admin' })
    return Response.json({ error: PROVIDER_NOT_SAVED }, { status: 500 })
  }
  if (!Array.isArray(data) || data.length !== 1) return Response.json({ error: 'Provider not found' }, { status: 404 })

  return Response.json({ ok: true, slug, status })
}
