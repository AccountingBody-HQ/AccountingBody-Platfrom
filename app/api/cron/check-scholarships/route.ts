import { NextRequest, NextResponse } from 'next/server'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { runLinkCheck, type CheckStore, type DueRow } from '@/lib/scholarships-check'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route
// handlers (Data Cache). Do not remove.
export const fetchCache = 'force-no-store'
export const maxDuration = 60

const SHORT_CODE = /^[A-Za-z0-9_.-]{1,40}$/

// The error's short code only; its message is never logged or reported.
function errorCode(error: unknown): string | undefined {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  return typeof code === 'string' && SHORT_CODE.test(code) ? code : undefined
}

function databaseStore(): CheckStore {
  const supabase = getServerSupabase('cron')
  return {
    due: async (before, limit) => {
      const { data, error } = await supabase
        .from('scholarships')
        .select('id, official_url, apply_url, link_fail_count')
        .eq('status', 'published')
        .or(`link_checked_at.is.null,link_checked_at.lt.${before}`)
        .order('link_checked_at', { ascending: true, nullsFirst: true })
        .limit(limit)
      if (error || !Array.isArray(data)) throw error ?? new Error('scholarships due read failed')
      return (data as Record<string, unknown>[]).flatMap((r): DueRow[] =>
        typeof r.id === 'string'
          ? [{ id: r.id, official_url: typeof r.official_url === 'string' ? r.official_url : '', apply_url: typeof r.apply_url === 'string' ? r.apply_url : '', link_fail_count: typeof r.link_fail_count === 'number' ? r.link_fail_count : 0 }]
          : [])
    },
    // Only the link-check record changes: never the status, the text, the dates or the change time.
    record: async (id, values) => {
      const { error } = await supabase.from('scholarships').update(values).eq('id', id).eq('status', 'published')
      if (error) throw error
    },
  }
}

// SC-4: the daily link check of the published scholarships (lib/scholarships-check.ts).
// Each listing is tried again 30 days after its last check; nothing is ever unpublished.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/check-scholarships: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  try {
    const result = await runLinkCheck(databaseStore())
    if (result.failed > 0) {
      console.error(`cron/check-scholarships: ${result.failed} result(s) not saved`)
      reportServerError('scholarship link check results not saved', new Error('scholarship link check results not saved'), { area: 'cron' })
    }
    if (result.suspect) {
      console.error('cron/check-scholarships: most links looked broken at once; nothing recorded')
      reportServerError('scholarship link check suspect run', new Error('scholarship link check suspect run'), { area: 'cron' })
    }
    return NextResponse.json(result)
  } catch (err: unknown) {
    const code = errorCode(err)
    console.error(`cron/check-scholarships: fatal error (${code ?? 'no code'})`)
    const report = Object.assign(new Error('scholarship link check failed'), code ? { code } : {})
    reportServerError('scholarship link check run failed', report, { area: 'cron' })
    return NextResponse.json({ error: 'Cron run failed' }, { status: 500 })
  }
}
