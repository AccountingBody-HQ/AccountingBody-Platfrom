import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleSubjectAdd, handleSubjectEdit, handleSubjectsList } from '@/lib/subjects-http'

// The admin "Subjects" screen (S-1a, D443): list, add, edit. No delete: a subject is hidden instead.
// GET ?counts=no: the list without note counts, for the article editor and import screens (S-1c).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSubjectsList({ counts: new URL(req.url).searchParams.get('counts') !== 'no' })
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSubjectAdd(req)
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSubjectEdit(req)
}
