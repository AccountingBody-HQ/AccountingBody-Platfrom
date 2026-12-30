import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { Resend } from 'resend'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { checkEmailSend } from '@/lib/email-check'
import { escapeHtml } from '@/lib/html-escape'
import { applicationKindOf, kindGetsDecisionEmail } from '@/lib/network-application'
import { isNotYetConfirmed } from '@/lib/network-confirm'
import { INTRODUCTION_TERMS, MEMBERSHIP_TERMS, termsAddress } from '@/lib/network-terms'
import { NETWORK_TEAM_ADDRESS, networkDecisionMail } from '@/lib/network-emails'
import { goldOn } from '@/lib/email-colours'
import { DECISION_WORDS } from '@/lib/admin-records'
import { TOLD_WORDS, mailRefused } from '@/lib/decision-told'

export const runtime = 'nodejs'

// The short code of a caught value, for log lines.
function shortCode(v: unknown): string {
  const code = typeof v === 'object' && v !== null ? (v as { code?: unknown }).code : undefined
  return typeof code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? code : 'no-code'
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  try {
    const { id, status } = await req.json()

    if (!id || !status) {
      return NextResponse.json({ error: 'id and status are required' }, { status: 400 })
    }

    if (status !== 'approved' && status !== 'rejected') {
      return NextResponse.json({ success: true, skipped: true })
    }

    const supabase = getServerSupabase('admin')

    const { data: app, error: fetchError } = await supabase
      .from('firms_applications')
      .select('contact_name, contact_email, firm_name, platform, message, member_kind, confirm_token, confirmed_at, status, reviewed_at, decision_emailed_at')
      .eq('id', id)
      .single()

    if (fetchError || !app) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 })
    }

    // PA1: only the decision that stands on the record is told, once within a day however often it is asked.
    if (app.status !== status) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
    if (app.decision_emailed_at) return NextResponse.json({ error: TOLD_WORDS.already }, { status: 409 }) // an old tab, or a colleague was faster
    const once = { idempotencyKey: `network-decision/${id}/${status}/${Date.parse(app.reviewed_at ?? '') || 0}` }

    const { contact_email, platform, message: applicationText } = app
    // Typed by the applicant on the public form: shown as plain text.
    const contact_name = escapeHtml(app.contact_name ?? '')
    const firm_name = escapeHtml(app.firm_name ?? '')

    if (!contact_email) {
      return NextResponse.json({ error: 'No email address on record' }, { status: 400 })
    }

    const isEthioTax = platform === 'et'
    const brand = isEthioTax
      ? { name: 'EthioTax', domain: 'ethiotax.com', color: '#1A4731' }
      : { name: 'Accounting Body', domain: 'accountingbody.com', color: '#0C1A3D' }

    const displayName = firm_name || contact_name || 'Applicant'
    const resend = new Resend(process.env.RESEND_API_KEY)

    // A1-1: the application's own text says what kind it is. A payroll
    // specialist registered an interest and gets no decision e-mail; a student
    // contributor and a contributor get the Contributor Network's own words.
    // Accounting Body only: an EthioTax application keeps the messages below.
    const kind = applicationKindOf({ member_kind: app.member_kind, message: applicationText })
    // A1-2: no e-mail goes to an address that was never confirmed.
    if (isNotYetConfirmed(app)) return NextResponse.json({ success: true, emailed: false, reason: 'unconfirmed' })
    const termsLinks = [MEMBERSHIP_TERMS, INTRODUCTION_TERMS].map(d =>
      `<a href="https://${brand.domain}${termsAddress(d)}" style="color:#166534;">${d.title.split(' — ')[1]}</a>`).join(' &middot; ')
    // A1-3: on both brands (a payroll registration on EthioTax got the network's decision e-mail before).
    if (!kindGetsDecisionEmail(kind)) {
      return NextResponse.json({ success: true, emailed: false, reason: 'payroll' })
    }
    const plainName = app.contact_name || app.firm_name || 'Applicant'
    const kindMail = isEthioTax ? null : networkDecisionMail(kind, status, brand, contact_email, plainName)

    if (status === 'approved') {
      const sendResult = await resend.emails.send(kindMail ?? {
        from: `${brand.name} <noreply@accountingbody.com>`,
        to: contact_email,
        replyTo: NETWORK_TEAM_ADDRESS,
        subject: `Your application has been approved — ${brand.name}`,
        html: `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:${brand.color};padding:32px 40px;">
      <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${brand.name}</p>
      <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">Application approved.</h1>
    </div>
    <div style="padding:32px 40px;">
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Dear ${contact_name || displayName},</p>
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">We are pleased to confirm that your application to join the ${brand.name} professional network has been approved.</p>
      <div style="background:#f0fdf4;border-radius:8px;border-left:3px solid #16a34a;padding:16px 20px;margin:0 0 24px;">
        <p style="margin:0;color:#166534;font-size:14px;line-height:1.6;font-weight:600;">Welcome to the network.</p>
        <p style="margin:8px 0 0;color:#166534;font-size:13px;line-height:1.6;">Your membership is free and starts when you confirm the points in our Membership Terms;
        we will write to you about that. Membership brings no promise of introductions, work or income.</p>
        <p style="margin:8px 0 0;color:#166534;font-size:13px;line-height:1.6;">${termsLinks}</p>
      </div>
      <p style="color:#475569;font-size:14px;line-height:1.7;margin:0 0 28px;">If you have any questions in the meantime, simply reply to this email and we will be happy to help.</p>
      <p style="color:#475569;font-size:14px;line-height:1.7;margin:0;">We look forward to having you in the network.</p>
      <p style="color:#475569;font-size:14px;line-height:1.7;margin:4px 0 0;font-weight:600;">The ${brand.name} Team</p>
    </div>
    <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
      <p style="margin:0;color:#64748b;font-size:12px;">${brand.name} &middot; Professional Services Network &middot; <a href="https://${brand.domain}" style="color:#64748b;">${brand.domain}</a></p>
    </div>
  </div>
</body>
</html>`,
      }, once)
      if (!checkEmailSend(sendResult, 'admin firm approval')) {
        return NextResponse.json({ error: mailRefused(sendResult) ? TOLD_WORDS.refused : TOLD_WORDS.unsure }, { status: 502 })
      }
    }

    if (status === 'rejected') {
      const sendResult = await resend.emails.send(kindMail ?? {
        from: `${brand.name} <noreply@accountingbody.com>`,
        to: contact_email,
        replyTo: NETWORK_TEAM_ADDRESS,
        subject: `Update on your application — ${brand.name}`,
        html: `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:${brand.color};padding:32px 40px;">
      <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${brand.name}</p>
      <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">Application update.</h1>
    </div>
    <div style="padding:32px 40px;">
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Dear ${contact_name || displayName},</p>
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Thank you for taking the time to apply to join the ${brand.name} professional network. We have carefully reviewed your application.</p>
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">After consideration, we are unable to proceed with your application at this time. This decision is not a reflection of your professional standing.</p>
      <div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;padding:16px 20px;margin:0 0 24px;">
        <p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">You are welcome to reapply in the future if circumstances change. If you would like feedback on your application, please reply to this email.</p>
      </div>
      <p style="color:#475569;font-size:14px;line-height:1.7;margin:0;">Thank you again for your interest in ${brand.name}.</p>
      <p style="color:#475569;font-size:14px;line-height:1.7;margin:4px 0 0;font-weight:600;">The ${brand.name} Team</p>
    </div>
    <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
      <p style="margin:0;color:#64748b;font-size:12px;">${brand.name} &middot; Professional Services Network &middot; <a href="https://${brand.domain}" style="color:#64748b;">${brand.domain}</a></p>
    </div>
  </div>
</body>
</html>`,
      }, once)
      if (!checkEmailSend(sendResult, 'admin firm decision')) {
        return NextResponse.json({ error: mailRefused(sendResult) ? TOLD_WORDS.refused : TOLD_WORDS.unsure }, { status: 502 })
      }
    }

    const emailedAt = new Date().toISOString()
    // The day belongs to the decision that was told: beside another one, made meanwhile, it is not written.
    const note = supabase.from('firms_applications').update({ decision_emailed_at: emailedAt }).eq('id', id).eq('status', status)
    const { error } = await (app.reviewed_at ? note.eq('reviewed_at', app.reviewed_at) : note.is('reviewed_at', null)).select('id')
    if (error) reportServerError('admin firm decision not noted', error, { area: 'admin' })
    return NextResponse.json({ success: true, emailedAt })
  } catch (err: unknown) {
    console.error('notify-firm error:', shortCode(err))
    reportServerError('admin firm email failed', err, { area: 'admin' })
    return NextResponse.json({ error: TOLD_WORDS.unsure }, { status: 500 })
  }
}
