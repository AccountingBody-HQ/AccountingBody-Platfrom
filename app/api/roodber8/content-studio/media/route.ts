import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handleMedia } from '@/lib/media-admin'

// The record of a note's video (release C1), behind the Studio's Video tab. All logic lives in lib/media-admin.ts.
export const runtime = 'nodejs'
// A video of the maker passes through here (C2), and whole on its way into our own store (YL1).
export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleMedia(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handleMedia(req)
}
