import { NextRequest } from 'next/server'
import { findProvider } from '@/lib/providers'
import { READ_REFUSED } from '@/lib/write-refused'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { applyProviderAuth } from '@/lib/provider-rules'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

// ── POST /api/roodber8/providers/[slug]/test ── read-only connectivity check, never inserts jobs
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
    return Response.json({ error: 'Provider not found' }, { status: 404 })
  }

  if (!provider.base_url) {
    return Response.json({ ok: false, error: 'Provider has no base_url configured' })
  }

  try {
    const url = new URL(provider.base_url)

    if (isRecord(provider.request_config)) {
      for (const [key, value] of Object.entries(provider.request_config)) {
        url.searchParams.set(key, String(value))
      }
    }

    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'User-Agent': 'AccountingBody/1.0',
    }

    const authConfig = isRecord(provider.auth_config) ? provider.auth_config : {}

    applyProviderAuth(provider.auth_type, authConfig, url, headers)

    const startMs = Date.now()
    const response = await fetch(url.toString(), { headers, signal: AbortSignal.timeout(10000) })
    const responseMs = Date.now() - startMs

    if (!response.ok) {
      return Response.json({
        ok: false,
        status: response.status,
        statusText: response.statusText,
        responseMs,
        error: `HTTP ${response.status} ${response.statusText}`,
      })
    }

    const data: unknown = await response.json()

    let jobCount = 0
    if (provider.response_path) {
      const pathParts = provider.response_path.split('.')
      let cursor: unknown = data
      for (const part of pathParts) {
        cursor = isRecord(cursor) ? cursor[part] : undefined
      }
      if (Array.isArray(cursor)) jobCount = cursor.length
    } else if (Array.isArray(data)) {
      jobCount = data.length
    }

    return Response.json({
      ok: true,
      status: response.status,
      responseMs,
      jobCount,
      message: `Connection successful — ${jobCount} jobs found at response path`,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return Response.json({ ok: false, error: message })
  }
}
