import { NextRequest, NextResponse } from "next/server"
import { isAuthenticated, signedOutResponse } from "@/lib/admin-auth"
import { Resend } from "resend"
import { getServerSupabase } from "@/lib/supabase-server"
import { generateReferenceNumber, generateProfileToken } from "@/lib/profileUtils"
import { reportServerError } from "@/lib/report-error"
import { checkEmailSend } from "@/lib/email-check"
import { escapeHtml } from "@/lib/html-escape"
import { isFreelancingPathway } from "@/lib/freelancing-pathway"
import { goldOn } from '@/lib/email-colours'
import { DECISION_WORDS, RECORD_WORDS, statusChange } from '@/lib/admin-records'
import { TOLD_WORDS, mailRefused } from '@/lib/decision-told'

// The short code of a caught value, for log lines.
function shortCode(v: unknown): string {
  const code = typeof v === "object" && v !== null ? (v as { code?: unknown }).code : undefined
  return typeof code === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? code : "no-code"
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }
  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    // PA1: one press, one call. The state is saved and the person is told here; who is told is read from the record.
    // `again` sends the e-mail of a decision once more (it had failed): the state, the number and the link stay.
    const { id, status, again } = await req.json() as { id?: unknown; status?: unknown; again?: unknown }
    if (typeof id !== "string" || (status !== "active" && status !== "rejected")) return NextResponse.json({ error: RECORD_WORDS.unknownStatus }, { status: 400 })
    const supabase = getServerSupabase("admin")
    const { data, error: readError } = await supabase.from("job_seeker_registrations")
      .select("status, email, full_name, platform, pathway, reference_number, update_token, reviewed_at, decision_emailed_at").eq("id", id).maybeSingle()
    if (readError) throw readError
    const person = data as Record<"status" | "email" | "full_name" | "platform" | "pathway" | "reference_number" | "update_token" | "reviewed_at" | "decision_emailed_at", string | null> | null
    if (!person) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
    const { email, platform } = person, name = person.full_name
    // A Freelancing Pathways registration is a registration of interest, not an application: no decision e-mail exists for it.
    const silent = isFreelancingPathway(person.pathway)
    let decidedAt = person.reviewed_at
    // The number and the link of the first approval stay for good, so that an older e-mail's link goes on working.
    const referenceNumber = person.reference_number ?? generateReferenceNumber(platform ?? "ab", "C")
    const profileToken = person.update_token ?? generateProfileToken()
    if (again === true) {
      if (person.status !== status) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      if (person.decision_emailed_at) return NextResponse.json({ error: TOLD_WORDS.already }, { status: 409 }) // an old tab, or a colleague was faster
      // An approval that never got its number or link gets them before the e-mail that carries them.
      if (status === "active" && !silent && (!person.reference_number || !person.update_token)) {
        const { error: linkError } = await supabase.from("job_seeker_registrations").update({ reference_number: referenceNumber, update_token: profileToken }).eq("id", id).select("id")
        if (linkError) throw linkError
      }
    } else {
      const now = new Date().toISOString(), change = statusChange("job_seeker_registrations", person.status, status, now)
      if (!change.ok) return NextResponse.json({ error: change.error }, { status: change.status })
      if (person.status === status) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      const { data: saved, error: saveError } = await supabase.from("job_seeker_registrations")
        .update({ ...change.update, decision_emailed_at: null, ...(status === "active" && !silent ? { reference_number: referenceNumber, update_token: profileToken } : {}) })
        .eq("id", id).eq("status", person.status ?? "").select("id")
      if (saveError) throw saveError
      if (!Array.isArray(saved) || saved.length !== 1) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      decidedAt = now
    }
    if (silent) return NextResponse.json({ success: true, status, emailed: false, silent: true })
    if (!email) return NextResponse.json({ success: true, status, emailed: false })
    // The same decision is never told twice within a day, however often the button is pressed.
    const once = { idempotencyKey: `candidate-decision/${id}/${status}/${Date.parse(decidedAt ?? "") || 0}` }

    const isET = platform === "et"
    const platformName = isET ? "EthioTax" : "Accounting Body"
    const brandColor = isET ? "#1A4731" : "#0C1A3D"
    const baseUrl = isET ? "https://ethiotax.com" : "https://accountingbody.com"
    const baseDomain = isET ? "ethiotax.com" : "accountingbody.com"
    const firstName = escapeHtml((name ?? "").split(" ")[0])

    const footer = `<div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;"><p style="color:#64748b;font-size:12px;margin:0;">${platformName} &mdash; Expert accounting &amp; finance recruitment. <a href="${baseUrl}" style="color:#64748b;">${baseDomain}</a></p></div>`

    let emailed = false, refused = false
    if (status === "active") {
      const manageUrl = baseUrl + "/jobs/find-work/manage?token=" + profileToken

      const sendResult = await resend.emails.send({
        from: `${platformName} <noreply@accountingbody.com>`,
        to:   email,
        subject: `Your candidate profile is active \u2014 ${platformName}`,
        html: `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;"><div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"><div style="background:${brandColor};padding:32px 40px;"><p style="color:${goldOn(brandColor)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${platformName} \u2014 Candidate Update</p><h1 style="color:#fff;font-size:24px;margin:0;line-height:1.3;">Your profile has been approved.</h1></div><div style="padding:32px 40px;"><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${firstName},</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">We are pleased to confirm that your candidate profile has been reviewed and approved. Your profile is now active in our system.</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">We will contact you directly when a role that matches your profile becomes available. You do not need to do anything further at this stage.</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">Your details will never be shared with any employer without your prior knowledge.</p><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin-bottom:24px;"><p style="color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 4px;">Your Reference Number</p><p style="color:#1e293b;font-size:18px;font-weight:700;margin:0 0 4px;">${referenceNumber}</p><p style="color:#64748b;font-size:12px;margin:0;">Quote this reference in all correspondence with us.</p></div><a href="${manageUrl}" style="display:block;background:${brandColor};color:#fff;font-weight:700;font-size:14px;padding:14px 24px;border-radius:8px;text-decoration:none;text-align:center;margin-bottom:12px;">Manage my profile \u2192</a><p style="color:#64748b;font-size:12px;text-align:center;margin:0;">Use this link anytime to update your details. Keep this email safe.</p></div>${footer}</div></body></html>`,
      }, once)
      emailed = checkEmailSend(sendResult, "admin candidate approval")
      refused = mailRefused(sendResult)
    } else {
      const sendResult = await resend.emails.send({
        from: `${platformName} <noreply@accountingbody.com>`,
        to:   email,
        subject: `Your candidate registration \u2014 ${platformName}`,
        html: `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;"><div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"><div style="background:${brandColor};padding:32px 40px;"><p style="color:${goldOn(brandColor)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${platformName} \u2014 Candidate Update</p><h1 style="color:#fff;font-size:24px;margin:0;line-height:1.3;">Thank you for your registration.</h1></div><div style="padding:32px 40px;"><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${firstName},</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Thank you for registering with ${platformName}. After carefully reviewing your profile, we are unable to proceed with your registration at this time.</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">This may be because your profile does not currently match the roles we are actively filling. We encourage you to reapply in the future if your circumstances change.</p><p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 0;">We wish you well in your career search.</p></div>${footer}</div></body></html>`,
      }, once)
      emailed = checkEmailSend(sendResult, "admin candidate decision")
      refused = mailRefused(sendResult)
    }
    const emailedAt = emailed ? new Date().toISOString() : null
    if (emailedAt) {
      // The day belongs to the decision that was told: beside another one, made meanwhile, it is not written.
      const note = supabase.from("job_seeker_registrations").update({ decision_emailed_at: emailedAt }).eq("id", id).eq("status", status)
      const { error } = await (decidedAt ? note.eq("reviewed_at", decidedAt) : note.is("reviewed_at", null)).select("id")
      if (error) reportServerError("admin candidate decision not noted", error, { area: "admin" })
    }
    return NextResponse.json({ success: true, status, emailed, emailedAt, ...(emailed ? {} : { why: refused ? TOLD_WORDS.refused : TOLD_WORDS.unsure }) })
  } catch (err) {
    console.error("notify-candidate error:", shortCode(err))
    reportServerError("admin candidate email failed", err, { area: "admin" })
    return NextResponse.json({ error: RECORD_WORDS.notSaved }, { status: 500 })
  }
}
