import CoursePlanner from '@/components/course-planner/CoursePlanner'
import { requireAdmin } from '@/lib/admin-auth'
import { redirect } from 'next/navigation'

// The Course Planner (the planner release, B2): plan a course, gather its sources, draft and approve its design.
// All logic lives in components/course-planner and lib/course-planner.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export default async function CoursePlannerPage({ searchParams }: { searchParams: Promise<{ course?: string | string[] }> }) {
  await requireAdmin()
  const { course } = await searchParams
  // One list of courses (CS1): without a course, or “new”, the way in is the Courses screen.
  if (typeof course !== 'string' || !(course === 'new' || UUID.test(course))) redirect('/roodber8/courses')
  return (
    <CoursePlanner
      apiBase="/api/roodber8/course-planner"
      subjectsUrl="/api/roodber8/subjects"
      toolsBase="/roodber8"
      initialCourse={course === 'new' ? undefined : course}
    />
  )
}
