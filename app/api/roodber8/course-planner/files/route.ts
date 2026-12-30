import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleFiles } from '@/lib/course-files'

// The Course Planner: the files a course gives its learners. All logic lives in lib/course-files.ts.
export const runtime = 'nodejs'
export const maxDuration = 120
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleFiles(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleFiles(req)
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleFiles(req)
}
