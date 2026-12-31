import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SIGNED_OUT_BODY,
  ADMIN_SIGNED_OUT_INIT,
  decideRequest,
  getAdminPath,
  isTeamPage,
} from "./lib/middleware-logic"
import { TEAM_FRAME_HEADER } from "./lib/team-frame"

export default async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  const adminPath = getAdminPath()
  const decision = await decideRequest({
    pathname,
    adminPath,
    adminToken: req.cookies.get(ADMIN_SESSION_COOKIE)?.value,
    adminSessionSecret: process.env.ADMIN_SESSION_SECRET,
    adminSecret: process.env.ADMIN_SECRET,
    headers: req.headers,
  })

  if (decision.action === "redirect-home") {
    return NextResponse.redirect(new URL('/', req.url))
  }

  if (decision.action === "redirect-permanent") {
    const url = req.nextUrl.clone()
    url.pathname = decision.pathname
    return NextResponse.redirect(url, 301)
  }

  if (decision.action === "redirect-external") {
    return NextResponse.redirect(decision.url, 301)
  }

  if (decision.action === "redirect-admin-login") {
    const loginUrl = req.nextUrl.clone()
    loginUrl.pathname = decision.pathname
    return NextResponse.redirect(loginUrl)
  }

  if (decision.action === "admin-api-signed-out") {
    return NextResponse.json(ADMIN_SIGNED_OUT_BODY, ADMIN_SIGNED_OUT_INIT)
  }

  const requestHeaders = new Headers(req.headers)
  if (decision.platform === 'ethiotax') {
    requestHeaders.set('x-et-platform', 'ethiotax')
  }
  requestHeaders.delete(TEAM_FRAME_HEADER)
  if (isTeamPage(pathname, adminPath)) requestHeaders.set(TEAM_FRAME_HEADER, '1')
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.cookies.set('x-et-platform', decision.platform, {
    path: '/',
    sameSite: 'lax',
    httpOnly: false,
  })
  return response
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|txt)).*)",
    "/(api|trpc)(.*)",
  ],
}
