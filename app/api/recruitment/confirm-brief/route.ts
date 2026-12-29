import { NextRequest, NextResponse } from "next/server"
import { getServerSupabase } from "@/lib/supabase-server"
import { Resend } from "resend"
import { generateReferenceNumber, generateProfileToken } from "@/lib/profileUtils"
import { checkRead } from "@/lib/db-check"
import { checkEmailSend } from "@/lib/email-check"
import { escapeHtml, withoutLineBreaks } from "@/lib/html-escape"
import { reportServerError } from "@/lib/report-error"
import { getAdminPath } from "@/lib/middleware-logic"
import { errorCode } from "@/lib/recycle-bin"
import { goldOn } from '@/lib/email-colours'
import { PRESS_WORDS, briefLinkFresh, pressPage, pressedFields } from "@/lib/link-press-page"

// Every answer depends on the link's token, so this route must never be
// pre-built: a build without the e-mail key would otherwise freeze the
// "invalid" answer for every link.
export const dynamic = "force-dynamic"
// force-dynamic alone does NOT stop Next 14.2 caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). Do not remove.
export const fetchCache = "force-no-store"

type Action = "confirm" | "cancel"
const actionOf = (value: string | null): Action | null => (value === "confirm" || value === "cancel" ? value : null)
// 303: the browser fetches the landing page with GET after the button's POST.
const go = (url: string) => NextResponse.redirect(url, 303)
const HOME = "https://accountingbody.com/jobs/hire-talent"

// No matching brief is an invalid or used link. A lookup that did not
// work is a temporary problem: the same link can be tried again.
function findBrief(token: string) {
  return getServerSupabase("publicWrite")
    .from("employer_briefs")
    .select("*")
    .eq("confirmation_token", token)
    .eq("status", "pending_confirmation")
    .single()
}

// LK1: opening the link changes nothing. It shows the brief's name and ONE button: a mail service that opens
// links by machine can no longer confirm a brief, or cancel and delete it.
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token")
    const action = actionOf(req.nextUrl.searchParams.get("action"))
    if (!token || !action) return go(HOME + "?brief=invalid")
    const lookup = checkRead(await findBrief(token), "confirm brief lookup", { noRowsIsEmpty: true })
    if (!lookup.ok) return go(HOME + "?brief=error")
    if (!lookup.data || (action === "confirm" && !briefLinkFresh(lookup.data.created_at))) return go(HOME + "?brief=invalid")
    const isET = lookup.data.platform === "et"
    return pressPage(
      { name: isET ? "EthioTax" : "Accounting Body", color: isET ? "#1A4731" : "#0C1A3D" },
      { ...PRESS_WORDS.brief[action], about: [lookup.data.role_title, lookup.data.company_name].filter(Boolean).join(", "), fields: { token, action } },
    )
  } catch (err) {
    console.error("confirm-brief page error:", errorCode(err))
    reportServerError("hiring brief page failed", err, { area: "public" })
    return go(HOME + "?brief=error")
  }
}

// What another press, a moment earlier, made of this brief: the person is told what is true now, not what was pressed.
async function becameOf(id: string): Promise<"confirmed" | "cancelled" | "error"> {
  const now = checkRead(await getServerSupabase("publicWrite").from("employer_briefs").select("id, status").eq("id", id).maybeSingle(), "confirm brief lookup after another press", { noRowsIsEmpty: true })
  if (!now.ok) return "error"
  if (!now.data) return "cancelled"
  return now.data.status === "pending_confirmation" ? "error" : "confirmed"
}

// The button of that page.
export async function POST(req: NextRequest) {
  try {
    const supabase = getServerSupabase("publicWrite")
    const resend = new Resend(process.env.RESEND_API_KEY)

    const pressed = await pressedFields(req, ["token", "action"])
    const token = pressed.token
    const action = actionOf(pressed.action)
    if (!token || !action) return go(HOME + "?brief=invalid")

    const lookup = checkRead(await findBrief(token), "confirm brief lookup", { noRowsIsEmpty: true })
    if (!lookup.ok) return go(HOME + "?brief=error")
    const data = lookup.data
    if (!data || (action === "confirm" && !briefLinkFresh(data.created_at))) return go(HOME + "?brief=invalid")

    const isET = data.platform === "et"
    const platformName = isET ? "EthioTax" : "Accounting Body"
    const brandColor = isET ? "#1A4731" : "#0C1A3D"
    const baseUrl = isET ? "https://ethiotax.com" : "https://accountingbody.com"
    const baseDomain = isET ? "ethiotax.com" : "accountingbody.com"
    const footer = "<div style=\"background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;\"><p style=\"color:#64748b;font-size:12px;margin:0;\">" + platformName + " - Expert accounting and finance recruitment. <a href=\"" + baseUrl + "\" style=\"color:#64748b;\">" + baseDomain + "</a></p></div>"

    if (action === "cancel") {
      const { data: removed, error: cancelError } = await supabase.from("employer_briefs").delete().eq("id", data.id).eq("status", "pending_confirmation").select("id")
      if (cancelError) {
        console.error("confirm brief: cancel failed", cancelError.code || "no-code")
        return go(baseUrl + "/jobs/hire-talent?brief=error")
      }
      if (!Array.isArray(removed) || removed.length !== 1) return go(baseUrl + "/jobs/hire-talent?brief=" + (await becameOf(data.id)))
      return go(baseUrl + "/jobs/hire-talent?brief=cancelled")
    }

    if (action === "confirm") {
      const referenceNumber = generateReferenceNumber(data.platform, "E")
      const profileToken = generateProfileToken()

      const { data: changed, error: confirmError } = await supabase
        .from("employer_briefs")
        .update({
          status: "pending",
          confirmation_token: null,
          reference_number: referenceNumber,
          update_token: profileToken,
          reviewed_at: new Date().toISOString()
        })
        .eq("id", data.id)
        .eq("status", "pending_confirmation")
        .select("id")

      // Not saved: the brief is still unconfirmed and the link still works,
      // so no "confirmed" email goes out and the visitor is asked to retry.
      if (confirmError) {
        console.error("confirm brief: confirm failed", confirmError.code || "no-code")
        return go(baseUrl + "/jobs/hire-talent?brief=error")
      }
      // Another press was quicker: one of "confirm" sends the two emails itself, one of "cancel" took the brief away.
      if (!Array.isArray(changed) || changed.length !== 1) return go(baseUrl + "/jobs/hire-talent?brief=" + (await becameOf(data.id)))

      // The brief is confirmed, so the two emails below only acknowledge it;
      // a failed send is logged and the visitor still sees success.
      const firstName = data.contact_name.split(" ")[0]
      const manageUrl = baseUrl + "/jobs/hire-talent/manage?token=" + profileToken

      const employerResult = await resend.emails.send({
        from: platformName + " <noreply@accountingbody.com>",
        to:   data.contact_email,
        subject: "Brief confirmed - we are on it - " + platformName,
        html: "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;\"><div style=\"max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;\"><div style=\"background:" + brandColor + ";padding:32px 40px;\"><p style=\"color:" + goldOn(brandColor) + ";font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;\">" + platformName + " - Recruitment</p><h1 style=\"color:#fff;font-size:24px;margin:0;line-height:1.3;\">Brief confirmed. We are on it.</h1></div><div style=\"padding:32px 40px;\"><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;\">Dear " + escapeHtml(firstName) + ",</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;\">Your hiring brief for <strong>" + escapeHtml(data.role_title) + "</strong> at " + escapeHtml(data.company_name) + " has been confirmed and is now with our team.</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;\">We will be in touch within 2 working days with a Fee Agreement Letter. No search begins until you have approved the fee.</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;\">You will only be introduced to candidates we have personally selected and vetted for your requirement.</p><div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin-bottom:24px;\"><p style=\"color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 4px;\">Your Reference Number</p><p style=\"color:#1e293b;font-size:18px;font-weight:700;margin:0 0 4px;\">" + referenceNumber + "</p><p style=\"color:#64748b;font-size:12px;margin:0;\">Quote this reference in all correspondence with us.</p></div><a href=\"" + manageUrl + "\" style=\"display:block;background:" + brandColor + ";color:#fff;font-weight:700;font-size:14px;padding:14px 24px;border-radius:8px;text-decoration:none;text-align:center;margin-bottom:12px;\">Manage my brief &#8594;</a><p style=\"color:#64748b;font-size:12px;text-align:center;margin:0;\">Use this link anytime to update your brief details. Keep this email safe.</p></div>" + footer + "</div></body></html>",
      })
      checkEmailSend(employerResult, "hiring brief confirmed acknowledgement")

      const teamResult = await resend.emails.send({
        from: platformName + " <noreply@accountingbody.com>",
        to:   "info@accountingbody.com",
        subject: "[" + withoutLineBreaks(data.platform.toUpperCase()) + "] Employer confirmed brief - " + withoutLineBreaks(data.role_title) + " at " + withoutLineBreaks(data.company_name),
        html: "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;\"><div style=\"max-width:620px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;\"><div style=\"background:" + brandColor + ";padding:32px 40px;\"><p style=\"color:" + goldOn(brandColor) + ";font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;\">" + platformName + " - Admin</p><h1 style=\"color:#fff;font-size:24px;margin:0;line-height:1.3;\">New employer brief confirmed.</h1></div><div style=\"padding:32px 40px;\"><table style=\"width:100%;border-collapse:collapse;font-size:14px;\"><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;width:160px;\">Platform</td><td style=\"padding:10px 12px;color:#1e293b;font-weight:700;\">" + escapeHtml(data.platform.toUpperCase()) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Company</td><td style=\"padding:10px 12px;color:#1e293b;font-weight:700;\">" + escapeHtml(data.company_name) + "</td></tr><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Contact</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.contact_name) + " - " + escapeHtml(data.contact_email) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Phone</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.contact_phone || "Not provided") + "</td></tr><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Role</td><td style=\"padding:10px 12px;color:#1e293b;font-weight:700;\">" + escapeHtml(data.role_title) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Type</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.contract_type) + "</td></tr><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Location</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.location) + "</td></tr><tr><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Budget</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.salary_budget || "Not specified") + "</td></tr><tr style=\"background:#f8fafc;\"><td style=\"padding:10px 12px;color:#64748b;font-weight:600;\">Start Date</td><td style=\"padding:10px 12px;color:#1e293b;\">" + escapeHtml(data.start_date || "Not specified") + "</td></tr></table><div style=\"margin-top:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;\"><p style=\"color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 8px;\">Role Description</p><p style=\"color:#1e293b;font-size:14px;line-height:1.7;margin:0;\">" + escapeHtml(data.role_description) + "</p></div><div style=\"margin-top:28px;\"><a href=\"https://accountingbody.com/" + getAdminPath() + "/employers\" style=\"display:inline-block;background:" + brandColor + ";color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;\">Review in admin panel</a></div></div>" + footer + "</div></body></html>",
      })
      checkEmailSend(teamResult, "hiring brief confirmed team notification")

      return go(baseUrl + "/jobs/hire-talent?brief=confirmed")
    }

    return go(baseUrl + "/jobs/hire-talent?brief=invalid")

  } catch (err) {
    console.error("confirm-brief error:", errorCode(err))
    reportServerError("hiring brief confirm failed", err, { area: "public" })
    return go(HOME + "?brief=error")
  }
}
