import { NextRequest, NextResponse } from "next/server"
import { getServerSupabase } from "@/lib/supabase-server"
import { Resend } from "resend"
import { randomUUID } from "crypto"
import { checkEmailSend } from "@/lib/email-check"
import { CONFIRMATION_EMAIL_FAILED_TEXT, HUMAN_CHECK_FAILED_TEXT, SERVER_PROBLEM_TEXT } from "@/lib/message-rules"
import { verifyHumanCheck } from "@/lib/turnstile-verify"
import { escapeHtml } from "@/lib/html-escape"
import { reportServerError } from "@/lib/report-error"
import { goldOn } from '@/lib/email-colours'
import { BRIEF_FIELDS, UNREADABLE_BODY_TEXT, cleanFields, postedBody } from "@/lib/form-body"

export async function POST(req: NextRequest) {
  try {
    const supabase = getServerSupabase("publicWrite")
    const resend = new Resend(process.env.RESEND_API_KEY)
    const posted = await postedBody(req)
    if (!posted) return NextResponse.json({ error: UNREADABLE_BODY_TEXT }, { status: 400 })

    // Person check (Cloudflare Turnstile), verified on the server first.
    // Nothing is saved or sent unless it passed. The site is the one the
    // request came through, as for the widget's site key.
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? ""
    const onSecondSite = req.headers.get("x-et-platform") === "ethiotax"
    const humanCheck = await verifyHumanCheck(posted["cf-turnstile-response"], ip, onSecondSite, "hiring brief")
    if (!humanCheck.ok) {
      return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })
    }

    if (posted._h) return NextResponse.json({ error: "Invalid submission" }, { status: 400 })

    const read = cleanFields(posted, BRIEF_FIELDS)
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })
    const body = read.body

    const required = ["company_name", "contact_name", "contact_email", "role_title", "contract_type", "location", "role_description"]
    for (const field of required) {
      if (!body[field]?.trim()) {
        return NextResponse.json({ error: "Missing required field: " + field }, { status: 400 })
      }
    }

    // The site is the one the request came through, never a value the browser sends.
    const isET = onSecondSite
    const platform = isET ? "et" : "ab"
    const platformName = isET ? "EthioTax" : "Accounting Body"
    const brandColor = isET ? "#1A4731" : "#0C1A3D"
    const baseUrl = isET ? "https://ethiotax.com" : "https://accountingbody.com"
    const baseDomain = isET ? "ethiotax.com" : "accountingbody.com"
    const firstName = body.contact_name.trim().split(" ")[0]
    const confirmToken = randomUUID()
    const contactEmail = body.contact_email.trim().toLowerCase()

    // When editing, the earlier brief is removed only at the end, after the
    // new brief is saved and its confirmation email is sent, so the visitor
    // always holds one brief whose links work.
    const { error: dbError } = await supabase
      .from("employer_briefs")
      .insert({
        platform,
        company_name:     body.company_name.trim(),
        contact_name:     body.contact_name.trim(),
        contact_email:    contactEmail,
        contact_phone:    body.contact_phone?.trim() || null,
        role_title:       body.role_title.trim(),
        contract_type:    body.contract_type,
        location:         body.location.trim(),
        salary_budget:    body.salary_budget?.trim() || null,
        start_date:       body.start_date?.trim() || null,
        jurisdiction:     body.jurisdiction || null,
        role_description: body.role_description.trim(),
        must_haves:       body.must_haves?.trim() || null,
        nice_to_haves:    body.nice_to_haves?.trim() || null,
        status:           "pending_confirmation",
        confirmation_token: confirmToken,
      })

    if (dbError) {
      console.error("employer brief: save failed", dbError.code || "no-code")
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }

    const confirmUrl = baseUrl + "/api/recruitment/confirm-brief?token=" + confirmToken + "&action=confirm"
    const editUrl    = baseUrl + "/jobs/hire-talent?edit=" + confirmToken
    const cancelUrl  = baseUrl + "/api/recruitment/confirm-brief?token=" + confirmToken + "&action=cancel"

    const footer = "<div style=\"background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;\"><p style=\"color:#64748b;font-size:12px;margin:0;\">" + platformName + " - Expert accounting and finance recruitment. <a href=\"" + baseUrl + "\" style=\"color:#64748b;\">" + baseDomain + "</a></p></div>"

    const briefTable = "<table style=\"width:100%;border-collapse:collapse;font-size:14px;margin-bottom:24px;\"><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;width:140px;\">Role</td><td style=\"padding:10px 12px;color:#1e293b;font-weight:700;\">" + escapeHtml(body.role_title) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Company</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(body.company_name) + "</td></tr><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Type</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(body.contract_type) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Location</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(body.location) + "</td></tr>" + (body.salary_budget ? "<tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Budget</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(body.salary_budget) + "</td></tr>" : "") + (body.start_date ? "<tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Start Date</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(body.start_date) + "</td></tr>" : "") + "</table><div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin-bottom:24px;\"><p style=\"color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 8px;\">Role Description</p><p style=\"color:#1e293b;font-size:14px;line-height:1.7;margin:0;\">" + escapeHtml(body.role_description) + "</p></div>" + (body.must_haves ? "<div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin-bottom:24px;\"><p style=\"color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 8px;\">Must-Haves</p><p style=\"color:#1e293b;font-size:14px;line-height:1.7;margin:0;\">" + escapeHtml(body.must_haves) + "</p></div>" : "")

    const sendResult = await resend.emails.send({
      from: platformName + " <noreply@accountingbody.com>",
      to:   body.contact_email.trim(),
      subject: "Please confirm your hiring brief - " + platformName,
      html: "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;\"><div style=\"max-width:620px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;\"><div style=\"background:" + brandColor + ";padding:32px 40px;\"><p style=\"color:" + goldOn(brandColor) + ";font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;\">" + platformName + " - Recruitment</p><h1 style=\"color:#fff;font-size:24px;margin:0;line-height:1.3;\">Please confirm your hiring brief.</h1></div><div style=\"padding:32px 40px;\"><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;\">Dear " + escapeHtml(firstName) + ",</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;\">Thank you for submitting your hiring brief. Please review the details below and confirm, edit, or cancel. To confirm or cancel, press the button on the page that opens.</p>" + briefTable + "<div style=\"margin-top:8px;\"><a href=\"" + confirmUrl + "\" style=\"display:block;background:" + brandColor + ";color:#fff;font-weight:700;font-size:15px;padding:16px 24px;border-radius:8px;text-decoration:none;text-align:center;margin-bottom:12px;\">Confirm my brief &rarr;</a><a href=\"" + editUrl + "\" style=\"display:block;background:#f1f5f9;color:#1e293b;font-weight:600;font-size:14px;padding:14px 24px;border-radius:8px;text-decoration:none;text-align:center;margin-bottom:20px;border:1px solid #e2e8f0;\">Edit my brief</a><div style=\"text-align:center;\"><a href=\"" + cancelUrl + "\" style=\"color:#64748b;font-size:13px;text-decoration:underline;\">Cancel this brief</a></div></div><p style=\"color:#64748b;font-size:13px;margin-top:24px;\">The links to confirm and to edit work for 7 days. If you did not submit this brief, you can ignore this email.</p></div>" + footer + "</div></body></html>",
    })

    // Without the confirmation email the visitor cannot confirm, edit or
    // cancel, so they are asked to try again. The brief saved above in this
    // request is removed first, matched by the token made in this request
    // (plus its email and unconfirmed status). When editing, the earlier
    // brief has not been touched.
    if (!checkEmailSend(sendResult, "hiring brief confirmation")) {
      const { error: removeError, count } = await supabase
        .from("employer_briefs")
        .delete({ count: "exact" })
        .eq("confirmation_token", confirmToken)
        .eq("contact_email", contactEmail)
        .eq("status", "pending_confirmation")
      if (removeError || count !== 1) {
        console.error(
          "employer brief: unsent brief not removed",
          removeError ? removeError.code || "no-code" : `count ${count}`
        )
      }
      return NextResponse.json({ error: CONFIRMATION_EMAIL_FAILED_TEXT }, { status: 502 })
    }

    // The new brief is saved and its email sent, so the earlier one can go.
    // If that fails the visitor still has the new brief, so the answer stays
    // success and one line is logged.
    if (body.edit_token) {
      const { error: oldRemoveError } = await supabase
        .from("employer_briefs")
        .delete()
        .eq("confirmation_token", body.edit_token)
        .eq("status", "pending_confirmation")
      if (oldRemoveError) {
        console.error("employer brief: earlier brief not removed", oldRemoveError.code || "no-code")
      }
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("employer-brief error:", shortPart(err, "name"), shortPart(err, "code"))
    reportServerError("hiring brief submit failed", err, { area: "public" })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }
}

// A short name or code from a caught value, or "-".
function shortPart(value: unknown, key: "name" | "code"): string {
  const part = typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined
  return typeof part === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(part) ? part : "-"
}
