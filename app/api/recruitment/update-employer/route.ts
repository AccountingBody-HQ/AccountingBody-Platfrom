import { NextRequest, NextResponse } from "next/server"
import { getServerSupabase } from "@/lib/supabase-server"
import { Resend } from "resend"
import { escapeHtml, withoutLineBreaks } from "@/lib/html-escape"
import { changedFields as listChangedFields } from "@/lib/changed-fields"
import { checkRead } from "@/lib/db-check"
import { checkEmailSend } from "@/lib/email-check"
import { BRIEF_LINK_ENDED_TEXT, HUMAN_CHECK_FAILED_TEXT, SERVER_PROBLEM_TEXT } from "@/lib/message-rules"
import { isEthioTaxHeader } from "@/lib/brand"
import { verifyHumanCheck } from "@/lib/turnstile-verify"
import { reportServerError } from "@/lib/report-error"
import { getAdminPath } from "@/lib/middleware-logic"
import { goldOn } from '@/lib/email-colours'
import { BRIEF_FIELDS, UNREADABLE_BODY_TEXT, cleanFields, postedBody } from "@/lib/form-body"

export async function POST(req: NextRequest) {
  try {
    const supabase = getServerSupabase("publicWrite")
    const resend = new Resend(process.env.RESEND_API_KEY)
    const posted = await postedBody(req)
    if (!posted) return NextResponse.json({ error: UNREADABLE_BODY_TEXT }, { status: 400 })
    const { token } = posted

    if (typeof token !== "string" || !token) return NextResponse.json({ error: "Missing token" }, { status: 400 })

    // Person check (Cloudflare Turnstile), verified on the server before anything is read or saved.
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? ""
    const humanCheck = await verifyHumanCheck(posted["cf-turnstile-response"] ?? "", ip, isEthioTaxHeader(req.headers), "hiring brief update")
    if (!humanCheck.ok) return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })

    const read = cleanFields(posted, BRIEF_FIELDS)
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })
    const body = read.body

    // Also reads the editable details, so the changes can be listed from the
    // saved values before they are overwritten.
    const lookup = checkRead(
      await supabase
        .from("employer_briefs")
        .select("id, company_name, contact_name, contact_email, reference_number, platform, status, contact_phone, salary_budget, start_date, jurisdiction, role_description, must_haves, nice_to_haves")
        .eq("update_token", token)
        .in("status", ["pending", "reviewing"])
        .single(),
      "update-employer lookup",
      { noRowsIsEmpty: true },
    )

    if (!lookup.ok) {
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }
    const existing = lookup.data

    if (!existing) {
      return NextResponse.json({ error: BRIEF_LINK_ENDED_TEXT }, { status: 404 })
    }

    const isET = existing.platform === "et"
    const platformName = isET ? "EthioTax" : "Accounting Body"
    const brandColor = isET ? "#1A4731" : "#0C1A3D"
    const baseUrl = isET ? "https://ethiotax.com" : "https://accountingbody.com"
    const baseDomain = isET ? "ethiotax.com" : "accountingbody.com"

    // Only update allowed fields — locked fields are ignored
    const allowedFields: Record<string, unknown> = {}
    if (body.contact_phone !== undefined)    allowedFields.contact_phone = body.contact_phone?.trim() || null
    if (body.salary_budget !== undefined)    allowedFields.salary_budget = body.salary_budget?.trim() || null
    if (body.start_date !== undefined)       allowedFields.start_date = body.start_date?.trim() || null
    if (body.jurisdiction !== undefined)     allowedFields.jurisdiction = body.jurisdiction || null
    if (body.role_description !== undefined) allowedFields.role_description = body.role_description?.trim() || null
    if (body.must_haves !== undefined)       allowedFields.must_haves = body.must_haves?.trim() || null
    if (body.nice_to_haves !== undefined)    allowedFields.nice_to_haves = body.nice_to_haves?.trim() || null

    if (Object.keys(allowedFields).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 })
    }

    // The details this update changes, from the values read above.
    const changedFields = listChangedFields(existing, allowedFields).join(", ")

    const { error: updateError } = await supabase
      .from("employer_briefs")
      .update({ ...allowedFields, reviewed_at: new Date().toISOString() })   // the last activity on this brief: its keeping period counts from it
      .eq("id", existing.id)

    if (updateError) {
      console.error("Update error:", updateError.code || "no-code")
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }

    const footer = "<div style=\"background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;\"><p style=\"color:#64748b;font-size:12px;margin:0;\">" + platformName + " - Expert accounting and finance recruitment. <a href=\"" + baseUrl + "\" style=\"color:#64748b;\">" + baseDomain + "</a></p></div>"

    // The team is told only when something changed.
    if (!changedFields) return NextResponse.json({ success: true })

    // The update is saved, so the notification result is logged only.
    const sendResult = await resend.emails.send({
      from: platformName + " <noreply@accountingbody.com>",
      to: "info@accountingbody.com",
      subject: "[" + withoutLineBreaks(existing.platform.toUpperCase()) + "] Employer brief updated - " + existing.reference_number,
      html: "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;\"><div style=\"max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;\"><div style=\"background:" + brandColor + ";padding:32px 40px;\"><p style=\"color:" + goldOn(brandColor) + ";font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;\">" + platformName + " - Admin</p><h1 style=\"color:#fff;font-size:24px;margin:0;line-height:1.3;\">Employer brief updated.</h1></div><div style=\"padding:32px 40px;\"><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;\"><strong>" + escapeHtml(existing.company_name) + "</strong> (" + existing.reference_number + ") has updated their hiring brief.</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 28px;\">Fields updated: " + changedFields + "</p><a href=\"https://accountingbody.com/" + getAdminPath() + "/employers\" style=\"display:inline-block;background:" + brandColor + ";color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;\">View in admin panel</a></div>" + footer + "</div></body></html>",
    })
    checkEmailSend(sendResult, "update-employer notification")

    return NextResponse.json({ success: true })

  } catch (err) {
    console.error("update-employer error:", String((err as { code?: unknown } | null)?.code ?? "no-code"))
    reportServerError("hiring brief update failed", err, { area: "public" })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }
}
