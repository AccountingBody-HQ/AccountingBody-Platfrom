import { NextRequest, NextResponse } from "next/server"
import { getServerSupabase } from "@/lib/supabase-server"
import { checkRead } from "@/lib/db-check"
import { SERVER_PROBLEM_TEXT } from "@/lib/message-rules"
import { reportServerError } from "@/lib/report-error"
import { errorCode } from "@/lib/recycle-bin"
import { briefLinkFresh } from "@/lib/link-press-page"

export async function GET(req: NextRequest) {
  try {
    const supabase = getServerSupabase("publicRead")
    const token = req.nextUrl.searchParams.get("token")
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 })

    const lookup = checkRead(
      await supabase
        .from("employer_briefs")
        // Only what the form shows again: never the tokens or the team's own notes.
        .select("company_name, contact_name, contact_email, contact_phone, role_title, contract_type, location, salary_budget, start_date, must_haves, nice_to_haves, role_description, jurisdiction, created_at")
        .eq("confirmation_token", token)
        .eq("status", "pending_confirmation")
        .single(),
      "fetch-brief lookup",
      { noRowsIsEmpty: true },
    )

    if (!lookup.ok) return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    if (!lookup.data || !briefLinkFresh(lookup.data.created_at)) return NextResponse.json({ error: "Not found" }, { status: 404 })

    return NextResponse.json({ data: lookup.data })
  } catch (err) {
    console.error("fetch-brief error:", errorCode(err))
    reportServerError("hiring brief lookup failed", err, { area: "public" })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }
}
