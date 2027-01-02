export const dynamic = "force-dynamic"
// force-dynamic alone does NOT stop Next caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). Do not remove.
export const fetchCache = "force-no-store"

import { NextRequest, NextResponse } from "next/server"
import { mailDoor } from "@/lib/mail-door"
import { getServerSupabase } from "@/lib/supabase-server"
import { checkEmailSend } from "@/lib/email-check"
import { escapeHtml, withoutLineBreaks } from "@/lib/html-escape"
import { getAdminPath } from "@/lib/middleware-logic"
import { hashConfirmationToken, isConfirmationFresh, isConfirmationTokenShape } from "@/lib/newsletter-tokens"
import { errorCode, newsletterBrand } from "@/lib/newsletter-signup"
import { sendWelcome } from "@/lib/newsletter-welcome"
import { OWNER_STATEMENT_AT } from "@/lib/newsletter-send"
import { goldOn } from '@/lib/email-colours'
import { PRESS_WORDS, pressPage, pressedFields } from "@/lib/link-press-page"

type SubscriberRow = {
  id: string
  email: string
  platform: string
  status: string | null
  source: string | null
  last_confirmation_sent_at: string | null
  updated_at: string | null
  subscribed_at?: string | null
}

const ROW_COLUMNS = "id, email, platform, status, source, last_confirmation_sent_at, updated_at, subscribed_at"

// 303: the browser fetches the landing page with GET after the button's POST.
const go = (url: string) => NextResponse.redirect(url, 303)
const invalid = () => go("https://accountingbody.com/?confirmed=invalid")

type Found = { to: NextResponse } | { row: SubscriberRow; brand: ReturnType<typeof newsletterBrand> }

async function find(token: string | null): Promise<Found> {
  // The link holds a random token; the row holds only its hash. Any other
  // token is invalid at once, with no database read.
  if (!token || !isConfirmationTokenShape(token)) return { to: invalid() }
  const found: { data: SubscriberRow | null; error: unknown } = await getServerSupabase("publicWrite")
    .from("email_subscribers")
    .select(ROW_COLUMNS)
    .eq("confirmation_token", hashConfirmationToken(token))
    .maybeSingle()

  if (found.error) {
    console.error("confirm subscription: lookup failed", errorCode(found.error))
    return { to: go("https://accountingbody.com/?confirmed=error") }
  }
  const row = found.data
  if (!row) return { to: invalid() }

  const brand = newsletterBrand(row.platform === "et" ? "et" : "ab")
  if (row.status === "subscribed") {
    // NL4: the way back on. A row can say 'subscribed' with no confirmation on record (the column's own default; rows from
    // before the double opt-in). No issue is sent to it. When its owner signs up again, the sign-up sends the confirmation
    // e-mail and stores its token on the row, leaving the row as it is; the press of the button then puts the proof on
    // record. TB1: one whose confirmation IS on record may press again as well: the newer yes counts against an older e-mail
    // that failed or was marked as spam by mistake (lib/newsletter-returns.ts). The link lives 7 days like every other: the row's own time of last change is the time the token was stored.
    if (!isConfirmationFresh(row.updated_at, new Date())) return { to: row.last_confirmation_sent_at !== null ? go("https://" + brand.domain + "/?confirmed=already") : invalid() }
    return { row, brand }
  }
  if (!isConfirmationFresh(row.last_confirmation_sent_at, new Date())) return { to: invalid() }
  return { row, brand }
}

// LK1: opening the link changes nothing. It shows a page with ONE button: a mail service that opens links by machine
// can no longer subscribe a person who did not press anything, and the consent is the person's own.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token")
  const found = await find(token)
  if ("to" in found) return found.to
  return pressPage({ name: found.brand.name, color: found.brand.color }, { ...PRESS_WORDS.newsletter, fields: { token: token as string } })
}

// The button of that page.
export async function POST(req: NextRequest) {
  const resend = mailDoor("team")
  const supabase = getServerSupabase("publicWrite")
  const { token } = await pressedFields(req, ["token"])
  const found = await find(token)
  if ("to" in found) return found.to
  const { row, brand } = found
  const platform = row.platform === "et" ? "et" : "ab"

  const pressedAt = new Date().toISOString()
  // TB1: a confirmed reader who confirms once more: the press is kept, and nothing else about the subscription changes.
  const again = row.status === "subscribed" && row.last_confirmation_sent_at !== null
  // An update of the row that was found: a link can never create a row. The
  // place the person signed up is kept; 'footer' only when none was recorded.
  const { data: updated, error: updateError } = await supabase
    .from("email_subscribers")
    .update({
      status: "subscribed",
      // NL7: a confirmed subscriber keeps the time they joined the list (the press has its own time below): an issue that is
      // going out over several days goes to those who were on the list when it began, by this time. NL8: only a row that the
      // owner's statement covers was a confirmed subscriber before this press; a later one joins now, and gets the next issue.
      ...(again || (row.status === "subscribed" && Date.parse(row.subscribed_at ?? "") < Date.parse(OWNER_STATEMENT_AT)) ? {} : { subscribed_at: pressedAt }),
      // NL4: the time of the press itself. It is the person's own consent; the time the confirmation e-mail was sent is not.
      confirmed_at: pressedAt,
      // A row that said 'subscribed' with no confirmation on record has no time of a confirmation e-mail: the press stands
      // for it, so that the row counts as confirmed from now on.
      ...(row.last_confirmation_sent_at === null ? { last_confirmation_sent_at: pressedAt } : {}),
      unsubscribed_at: null,
      confirmation_token: null,
      source: row.source || "footer",
    })
    .eq("id", row.id)
    // Two presses at once: only the first still finds its token, saves, and tells the team.
    .eq("confirmation_token", hashConfirmationToken(token as string))
    .select("id")

  if (!updateError && updated?.length === 0) {
    const now = await supabase.from("email_subscribers").select("status").eq("id", row.id).maybeSingle()
    if (!now.error && now.data?.status === "subscribed") return go("https://" + brand.domain + "/?confirmed=already")
  }
  if (updateError || !updated || updated.length !== 1) {
    console.error("confirm subscription: save failed", updateError ? errorCode(updateError) : "no-row")
    return go("https://" + brand.domain + "/?confirmed=error")
  }

  if (again) return go("https://" + brand.domain + "/?confirmed=already")

  const email = row.email

  // WL1: the letter of welcome. It and the notice to the team go side by side, so the reader waits for neither longer than for one.
  const welcome = sendWelcome(mailDoor("newsletter"), { id: row.id, email, platform })

  // The subscription is saved, so a failed team notification is logged and
  // the visitor still sees the confirmed page.
  try {
    const notifyResult = await resend.emails.send({
      from: brand.name + " <noreply@accountingbody.com>",
      to: "info@accountingbody.com",
      subject: "New subscriber - " + withoutLineBreaks(email),
      html: "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;\"><div style=\"max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;\"><div style=\"background:" + brand.color + ";padding:32px 40px;\"><p style=\"color:" + goldOn(brand.color) + ";font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;\">" + brand.name + " - Admin</p><h1 style=\"color:#fff;font-size:24px;margin:0;line-height:1.3;\">New confirmed subscriber.</h1></div><div style=\"padding:32px 40px;\"><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 8px;\"><strong>Email:</strong> " + escapeHtml(email) + "</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 8px;\"><strong>Platform:</strong> " + platform.toUpperCase() + "</p><p style=\"color:#475569;font-size:15px;line-height:1.7;margin:0 0 28px;\"><strong>Time:</strong> " + new Date().toUTCString() + "</p><a href=\"https://accountingbody.com/" + getAdminPath() + "\" style=\"display:inline-block;background:#C9982A;color:#0a0f2e;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;\">View subscribers</a></div><div style=\"background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;\"><p style=\"color:#64748b;font-size:12px;margin:0;\">" + brand.name + " - Expert accounting and finance services. <a href=\"https://" + brand.domain + "\" style=\"color:#64748b;\">" + brand.domain + "</a></p></div></div></body></html>",
    })
    checkEmailSend(notifyResult, "subscription team notification")
  } catch (emailError) {
    console.error("Admin notification error:", errorCode(emailError))
  }

  await welcome
  return go("https://" + brand.domain + "/?confirmed=true")
}
