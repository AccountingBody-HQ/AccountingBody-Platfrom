import { NextRequest, NextResponse } from "next/server"
import { getServerSupabase } from "@/lib/supabase-server"
import { checkRead } from "@/lib/db-check"
import { SERVER_PROBLEM_TEXT } from "@/lib/message-rules"
import { reportServerError } from "@/lib/report-error"
import { errorCode } from "@/lib/recycle-bin"

export async function GET(req: NextRequest) {
  try {
    const supabase = getServerSupabase("publicRead")
    const token = req.nextUrl.searchParams.get("token")
    const type = req.nextUrl.searchParams.get("type") // "candidate" or "employer"

    if (!token || !type) {
      return NextResponse.json({ error: "Missing token or type" }, { status: 400 })
    }

    // Only what the page draws is read: a link can be passed on, so it gives no name and no e-mail address.
    if (type === "candidate") {
      const lookup = checkRead(
        await supabase
          .from("job_seeker_registrations")
          .select("reference_number, phone, location_city, location_country, linkedin_url, employment_status, salary_expectation, role_types, jurisdictions, languages, biography")
          .eq("update_token", token)
          .eq("status", "active")
          .single(),
        "get-profile candidate lookup",
        { noRowsIsEmpty: true },
      )

      if (!lookup.ok) {
        return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
      }
      const data = lookup.data

      if (!data) {
        return NextResponse.json({ error: "Invalid or expired link" }, { status: 404 })
      }

      return NextResponse.json({ data, type: "candidate" })
    }

    if (type === "employer") {
      const lookup = checkRead(
        await supabase
          .from("employer_briefs")
          .select("reference_number, company_name, contact_phone, role_title, contract_type, salary_budget, start_date, jurisdiction, role_description, must_haves, nice_to_haves")
          .eq("update_token", token)
          .in("status", ["pending", "reviewing"])
          .single(),
        "get-profile employer lookup",
        { noRowsIsEmpty: true },
      )

      if (!lookup.ok) {
        return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
      }
      const data = lookup.data

      if (!data) {
        return NextResponse.json({ error: "Invalid or expired link" }, { status: 404 })
      }

      return NextResponse.json({ data, type: "employer" })
    }

    return NextResponse.json({ error: "Invalid type" }, { status: 400 })

  } catch (err) {
    console.error("get-profile error:", errorCode(err))
    reportServerError("profile lookup failed", err, { area: "public" })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }
}
