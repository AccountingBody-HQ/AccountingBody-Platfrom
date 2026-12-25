import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleCourses } from '@/lib/course-planner/http'

// The Course Planner (planned courses: list, one, make, change, delete). All logic lives in lib/course-planner.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleCourses(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleCourses(req)
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleCourses(req)
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleCourses(req)
}
