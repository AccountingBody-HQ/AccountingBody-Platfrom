import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleSubjectAdd, handleSubjectEdit, handleSubjectsList } from '@/lib/subjects-http'
import { handlePaperAdd, handlePaperEdit, handleTopicAdd, handleTopicEdit } from '@/lib/topics-http'

// The admin "Subjects" screen (S-1a, D443): list, add, edit. No delete: a subject is hidden instead.
// GET ?counts=no: the list without note counts, for the article editor and import screens (S-1c).
// TP-1 (D602-D607): GET also returns the topics and papers; POST and PATCH with ?part=topic or ?part=paper
// add or edit one topic or paper (never deleted; addresses fixed).
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleSubjectsList({ counts: new URL(req.url).searchParams.get('counts') !== 'no' })
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const part = new URL(req.url).searchParams.get('part')
  if (part === 'topic') return handleTopicAdd(req)
  if (part === 'paper') return handlePaperAdd(req)
  return handleSubjectAdd(req)
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const part = new URL(req.url).searchParams.get('part')
  if (part === 'topic') return handleTopicEdit(req)
  if (part === 'paper') return handlePaperEdit(req)
  return handleSubjectEdit(req)
}
