import { NextRequest } from 'next/server'
import { getServerSupabase } from '@/lib/supabase-server'
import { findProvider } from '@/lib/providers'
import { READ_REFUSED } from '@/lib/write-refused'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'

function getSupabase() {
  return getServerSupabase('admin')
}

// ── GET /api/roodber8/providers/[slug] ── provider + recent runs + recent errors
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { slug } = await params
  // A read that failed is never "not found" (PA5).
  const provider = await findProvider(slug).catch(() => undefined)
  if (provider === undefined) return Response.json({ error: READ_REFUSED }, { status: 503 })

  if (!provider) {
    return Response.json({ error: 'Provider not found' }, { status: 404 })
  }

  const supabase = getSupabase()

  const { data: runs, error: runsError } = await supabase
    .from('provider_runs')
    .select('*')
    .eq('provider_slug', slug)
    .order('started_at', { ascending: false })
    .limit(30)

  const { data: errors, error: errorsError } = await supabase
    .from('provider_errors')
    .select('*')
    .eq('provider_id', provider.id)
    .order('created_at', { ascending: false })
    .limit(50)

  const { count: activeJobCount, error: countError } = await supabase
    .from('jobs')
    .select('id', { count: 'exact', head: true })
    .eq('provider_id', provider.id)
    .eq('status', 'active')

  return Response.json({
    provider,
    runs: runs ?? [],
    errors: errors ?? [],
    active_job_count: activeJobCount ?? 0,
    // The source itself was read; what stands beside it was not (PA5).
    ...(runsError || errorsError || countError ? { incomplete: true } : {}),
  })
}
