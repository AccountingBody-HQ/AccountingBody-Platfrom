import type { NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { handlePodcast } from '@/lib/podcast/admin'

// The podcast's desk (release C4), behind "Your podcast" in the Studio's Video tab. All logic lives in lib/podcast/admin.ts.
export const runtime = 'nodejs'
// A sound file passes through here on its way into our store.
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handlePodcast(req)
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return handlePodcast(req)
}
