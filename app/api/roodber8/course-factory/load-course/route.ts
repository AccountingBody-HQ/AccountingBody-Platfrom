// app/api/roodber8/course-factory/load-course/route.ts
// Replaces Sanity GROQ fetch — Session 35

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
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
      .select('id, title, slug, status, level, kind, live_chapters, course_chapters(id)')
      // BK1: a course of the Course Planner can be made into a book as soon as visitors read it: of its published chapters.
      .or(`kind.is.null,and(kind.eq.${COURSE_KIND_PLANNED},status.eq.published)`)
      .order('title', { ascending: true })

    if (error) {
      console.error('admin course list failed', shortCode(error))
      return NextResponse.json({ error: 'Course list failed' }, { status: 500 })
    }

    const formatted = (courses ?? []).map(c => {
      const all = Array.isArray(c.course_chapters) ? c.course_chapters.length : 0, live = typeof c.live_chapters === 'number' ? c.live_chapters : all
      return {
      _id:          c.id,
      title:        c.title,
      slug:         c.slug,
      status:       c.status,
      level:        c.level,
      chapterCount: live,
      // Said beside the title while only some of its chapters are published.
      ...(live < all ? { note: `${live} of ${all} chapters published` } : {}),
    }})

    return NextResponse.json({ courses: formatted })
  }

  return NextResponse.json({ error: 'action required' }, { status: 400 })
}
