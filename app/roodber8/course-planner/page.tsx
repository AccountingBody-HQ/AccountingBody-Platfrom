import CoursePlanner from '@/components/course-planner/CoursePlanner'
import { requireAdmin } from '@/lib/admin-auth'

// The Course Planner (the planner release, B2): plan a course, gather its sources, draft and approve its design.
// All logic lives in components/course-planner and lib/course-planner.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export default async function CoursePlannerPage({ searchParams }: { searchParams: Promise<{ course?: string | string[] }> }) {
  await requireAdmin()
  const { course } = await searchParams
  return (
    <CoursePlanner
      apiBase="/api/roodber8/course-planner"
      subjectsUrl="/api/roodber8/subjects"
      toolsBase="/roodber8"
      initialCourse={typeof course === 'string' && UUID.test(course) ? course : undefined}
    />
  )
}
