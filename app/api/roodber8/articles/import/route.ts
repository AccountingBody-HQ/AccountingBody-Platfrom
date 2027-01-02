import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { normaliseArticle, validateNormalisedArticle } from '@/lib/article-normaliser'
import { importCategories } from '@/lib/subject-choices'
import { readSubjects } from '@/lib/subjects'

export const runtime = 'nodejs'
export const maxDuration = 30

// ── POST /api/roodber8/articles/import
// Accepts raw article JSON (any source, any field names), normalises it via
// lib/article-normaliser.ts, returns the normalised article + diff report.
// Does NOT write to Supabase — the client reviews and then calls
// /api/roodber8/articles/publish.
export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const body: unknown = await req.json().catch(() => null)
  const rawJson = (body as { rawJson?: unknown } | null)?.rawJson

  if (!rawJson || typeof rawJson !== 'string' || !rawJson.trim()) {
    return NextResponse.json(
      { error: 'rawJson (string) is required' },
      { status: 400 }
    )
  }

  try {
    // Run the normaliser — throws on unrecoverable parse failure. It also
    // matches the subjects added in the admin Subjects screen (S-1c); the
    // list read never throws (the built-in list when the table cannot be read).
    const { article, changes, warnings } = normaliseArticle(rawJson, importCategories(await readSubjects()))

    // Validate for publish-readiness
    const validationErrors = validateNormalisedArticle(article)

    return NextResponse.json({
      article,
      changes,
      warnings,
      validationErrors,
      ready: validationErrors.length === 0,
    })

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to normalise JSON'
    return NextResponse.json({ error: message }, { status: 422 })
  }
}
