import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleSources } from '@/lib/course-planner/http'

// The Course Planner (the sources kept for a planned course: add, remove). All logic lives in lib/course-planner.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSources(req)
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSources(req)
}
