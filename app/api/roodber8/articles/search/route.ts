// app/api/roodber8/articles/search/route.ts
// Admin-only article search, used by the Course Editor's article picker.

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { NOT_A_LESSON_ITEM } from '@/lib/course-kinds'

const SEARCH_FAILED = 'Could not search the articles. Please try again.'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
  if (!q) return NextResponse.json({ articles: [] })

  const safeQ = q.replace(/[,()%]/g, '')
  if (!safeQ) return NextResponse.json({ articles: [] })

  try {
    const supabase = getServerSupabase('admin')

    const { data, error } = await supabase
      .from('articles')
      .select('id, title, slug, excerpt, category_title, read_time, status')
      .ilike('title', `%${safeQ}%`)
      // A lesson of a planned course is never offered for linking (lib/course-kinds.ts).
      .or(NOT_A_LESSON_ITEM)
      .order('title', { ascending: true })
      .limit(8)

    if (error) {
      console.error('articles/search: read failed', typeof error.code === 'string' ? error.code : 'unknown')
      return NextResponse.json({ error: SEARCH_FAILED }, { status: 500 })
    }

    // A note that visitors do not see is marked where it is offered (CS6).
    return NextResponse.json({ articles: (data ?? []).map(({ status, ...note }) => ({ ...note, published: status === 'published' })) })
  } catch (err: unknown) {
    reportServerError('admin article search failed', err, { area: 'admin' })
    return NextResponse.json({ error: SEARCH_FAILED }, { status: 500 })
  }
}
