import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleQuality } from '@/lib/course-quality/http'

// The Course Planner, stage 6 (the quality checks of a planned course and its sign-off: one answer a call). All logic lives in lib/course-quality.
export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleQuality(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleQuality(req)
}
