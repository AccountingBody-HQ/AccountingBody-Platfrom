export const dynamic = "force-dynamic"
// force-dynamic alone does NOT stop Next caching fetch() calls in route
// handlers. Do not remove.
export const fetchCache = "force-no-store"

import { NextRequest, NextResponse } from "next/server"
import { postedBody } from "@/lib/form-body"
import { getServerSupabase } from "@/lib/supabase-server"
import { saveChoices } from "@/lib/newsletter-choices"
import { topicsSaid } from "@/lib/newsletter-topics"
import { SERVER_PROBLEM_TEXT } from "@/lib/message-rules"
import { reportServerError } from "@/lib/report-error"

// MK1: keeps what a reader wants the newsletter to be about. POST only, so a
// link scanner opening an address changes nothing. The signed link of our own
// e-mail is the proof, so there is no person check, as with /api/unsubscribe.
export async function POST(req: NextRequest) {
  try {
    const body = (await postedBody(req)) ?? {}
    const result = await saveChoices(() => getServerSupabase("publicWrite"), body.token, body.topics)
    if (result.kind === "saved") return NextResponse.json({ success: true, said: topicsSaid(result.topics) })
    if (result.kind === "server-error") return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    if (result.kind === "left") return NextResponse.json({ error: "not-on-the-list" }, { status: 409 })
    return NextResponse.json({ error: result.kind === "invalid" ? "invalid-link" : "nothing-chosen" }, { status: 400 })
  } catch (error) {
    reportServerError("newsletter choices failed", error, { area: "public" })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }
}
