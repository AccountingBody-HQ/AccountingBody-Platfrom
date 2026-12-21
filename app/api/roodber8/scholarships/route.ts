import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleScholarshipAdd, handleScholarshipDelete, handleScholarshipDraft, handleScholarshipEdit, handleScholarshipsList } from '@/lib/scholarships-http'

// The admin "Scholarships" screen (SC-1, D691, D692): list, add, edit and status moves.
// DELETE (SC-5c, D746): an ARCHIVED listing only, for good.
// POST ?part=draft: "Draft from official page" (nothing is saved).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleScholarshipsList()
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  if (new URL(req.url).searchParams.get('part') === 'draft') return handleScholarshipDraft(req)
  return handleScholarshipAdd(req)
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleScholarshipEdit(req)
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleScholarshipDelete(req)
}
