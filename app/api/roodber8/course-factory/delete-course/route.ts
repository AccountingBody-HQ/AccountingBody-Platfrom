// app/api/roodber8/course-factory/delete-course/route.ts
// Replaces Sanity multi-step delete — Session 35
// CASCADE on course_chapters → course_lessons → course_lesson_articles handles everything

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { refreshCourseCaches } from '@/lib/course-cache'
import { DELETE_FAILED, dropBinCopy, errorCode, keepCopyBeforeDelete, snapshotCourseBy } from '@/lib/recycle-bin'
import { COURSE_SYSTEM_MESSAGES, TIE_REFUSED, isPlannedCourse } from '@/lib/course-kinds'
import { clearCourseSystemRows } from '@/lib/course-guards'

function getSupabase() {
  return getServerSupabase('admin')
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }
  try {
    const supabase = getSupabase()
    const { slug } = await req.json()
    if (!slug) return NextResponse.json({ error: 'slug required' }, { status: 400 })

    // A full copy of the course (chapters, lessons, links) goes to the
    // recycle bin first; its lesson count is used for the response.
    const snapshot = await snapshotCourseBy(supabase, 'slug', String(slug))
    // A course planned in the course system is deleted by its own tools only: no copy is kept and nothing is deleted here.
    if (snapshot.ok && snapshot.found && isPlannedCourse(snapshot.row)) {
      return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.plannedCourseDelete }, { status: 409 })
    }
    const kept = await keepCopyBeforeDelete(supabase, snapshot, {
      kind: 'course',
      sourceTable: 'courses',
      label: (row) => row.title,
      notFound: 'Course not found',
    })
    if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })
    const lessonCount = (kept.payload.course_lessons ?? []).length

    // Single delete — CASCADE removes chapters, lessons, and lesson_articles automatically
    const { error: deleteError } = await supabase
      .from('courses')
      .delete()
      .eq('slug', slug)

    if (deleteError) {
      const code = errorCode(deleteError)
      console.error('course-factory/delete-course: delete failed', code)
      if (code === TIE_REFUSED) {
        // The course has a course design: the database keeps both. The copy
        // just kept is removed again, because nothing was deleted.
        await dropBinCopy(supabase, kept.binId)
        return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseHasDesign }, { status: 409 })
      }
      return NextResponse.json({ error: DELETE_FAILED }, { status: 500 })
    }

    await clearCourseSystemRows(supabase, 'course', String(kept.row.id))
    refreshCourseCaches()

    return NextResponse.json({
      success: true,
      deleted: { lessons: lessonCount, courseId: kept.row.id },
      binId: kept.binId,
    })
  } catch (e: unknown) {
    reportServerError('admin course factory delete failed', e, { area: 'admin' })
    const msg = e instanceof Error ? e.message : 'Delete failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
