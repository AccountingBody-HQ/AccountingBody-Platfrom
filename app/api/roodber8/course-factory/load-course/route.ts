// app/api/roodber8/course-factory/load-course/route.ts
// Replaces Sanity GROQ fetch — Session 35

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'

function getSupabase() {
  return getServerSupabase('admin')
}

// The short code of a database problem or caught value, for log lines.
// Never throws.
function shortCode(v: unknown): string {
  try {
    const code = typeof v === 'object' && v !== null ? (v as { code?: unknown }).code : undefined
    return typeof code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? code : 'no-code'
  } catch {
    return 'no-code'
  }
}

// GET /api/roodber8/course-factory/load-course
// ?action=list  → returns all courses (id, title, slug, status, level, chapterCount)
// Read by AB Press only (a locked tool), at this address: the Course Factory screen itself is gone (CS1).

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }
  const { searchParams } = new URL(req.url)
  const action = searchParams.get('action')

  if (action === 'list') {
    const supabase = getSupabase()
    const { data: courses, error } = await supabase
      .from('courses')
      .select('id, title, slug, status, level, course_chapters(id)')
      // A planned course belongs to the course system: it is planned in the Course Planner, not loaded here.
      .is('kind', null)
      .order('title', { ascending: true })

    if (error) {
      console.error('admin course list failed', shortCode(error))
      return NextResponse.json({ error: 'Course list failed' }, { status: 500 })
    }

    const formatted = (courses ?? []).map(c => ({
      _id:          c.id,
      title:        c.title,
      slug:         c.slug,
      status:       c.status,
      level:        c.level,
      chapterCount: Array.isArray(c.course_chapters) ? c.course_chapters.length : 0,
    }))

    return NextResponse.json({ courses: formatted })
  }

  return NextResponse.json({ error: 'action required' }, { status: 400 })
}
