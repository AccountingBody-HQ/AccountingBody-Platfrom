import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleResearch } from '@/lib/course-planner/http'

// The Course Planner (the machine finds sources; nothing is saved by this route). All logic lives in lib/course-planner.
export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleResearch(req)
}
