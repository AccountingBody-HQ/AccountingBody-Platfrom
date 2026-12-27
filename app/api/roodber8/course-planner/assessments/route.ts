import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleAssessments } from '@/lib/course-assessments/http'

// The Course Planner, stage 5 (the assessments of a planned course: one item a call, checked and saved at once as a draft). All logic lives in lib/course-assessments.
export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleAssessments(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleAssessments(req)
}
