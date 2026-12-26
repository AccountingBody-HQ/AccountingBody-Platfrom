import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleLessons } from '@/lib/course-lessons/http'

// The Course Planner, stage 4 (the lessons of a planned course: one lesson a call, checked and saved at once). All logic lives in lib/course-lessons.
export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleLessons(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleLessons(req)
}
