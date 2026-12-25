import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleDesign } from '@/lib/course-planner/http'

// The Course Planner (a course design: one step at a time, then join, check and save; approve). All logic lives in lib/course-planner.
export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleDesign(req)
}
