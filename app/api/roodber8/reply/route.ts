import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { Resend } from 'resend'
import { getContactBrand, isEthioTaxPlatformValue } from '@/lib/contact-brand'
import { reportServerError } from '@/lib/report-error'
import { checkEmailSend } from '@/lib/email-check'
import { escapeHtml } from '@/lib/html-escape'
import { getServerSupabase } from '@/lib/supabase-server'
import { RECORD_WORDS, REPLY_FIELDS, REPLY_WORDS, isPersonTable, statusAfterReply } from '@/lib/admin-records'
import { errorCode } from '@/lib/recycle-bin'
import { mailRefused } from '@/lib/decision-told'

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }
  const resend = new Resend(process.env.RESEND_API_KEY)
  try {
    // PA1: the page names the record; who is written to, the name and the site are read from it here. `key` is made once
    // for each written reply: with it the mail service sends the same reply once, however often the button is pressed.
    const body = await req.json() as { table?: unknown; id?: unknown; subject?: unknown; message?: unknown; key?: unknown }
    const { table, id } = body
    const subject = typeof body.subject === 'string' ? body.subject.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!isPersonTable(table) || typeof id !== 'string' || !subject || !message || message.length > 20000 || typeof body.key !== 'string' || !/^[\w-]{8,64}$/.test(body.key)) {
      return NextResponse.json({ error: REPLY_WORDS.missing }, { status: 400 })
    }
    const supabase = getServerSupabase('admin'), fields = REPLY_FIELDS[table]
    const { data: row, error: readError } = await supabase.from(table).select(`${fields.email}, ${fields.name}, platform, status`).eq('id', id).maybeSingle()
    if (readError) throw readError
    const person = row as unknown as Record<string, string | null> | null
    if (!person) return NextResponse.json({ error: RECORD_WORDS.gone }, { status: 404 })
    const to = person[fields.email], name = person[fields.name]?.trim(), platform = person.platform
    if (!to) return NextResponse.json({ error: REPLY_WORDS.noAddress }, { status: 409 })

    // The site is the record's own; isEthioTaxPlatformValue also accepts the header's 'ethiotax' spelling.
    const isET = isEthioTaxPlatformValue(platform)
    const brand = getContactBrand(isET)

    // Resend's free plan has exactly one verified sending domain
    // (accountingbody.com) — an EthioTax From/Reply-To on ethiotax.com
    // would silently fail to send. brand.email is always the verified
    // domain; only the display name changes. Matches the proven-good
    // pattern already used by the ET acknowledgement email in
    // app/api/contact/route.ts, which also sets no custom Reply-To.
    const fromAddress    = `${brand.name} <${brand.email}>`
    const replyToAddress = isET ? undefined : 'info@accountingbody.com'
    const brandName      = brand.name
    const primaryColour  = brand.color
    const accentColour   = isET ? '#C9982A' : '#C9982A'
    const disclaimer     = isET
      ? 'EthioTax · ethiotax.com. We are not affiliated with any government tax authority.'
      : 'Accounting Body · accountingbody.com'

    const sendResult = await resend.emails.send({
      from: fromAddress,
      to,
      subject,
      ...(replyToAddress ? { replyTo: replyToAddress } : {}),
      html: `
        <!DOCTYPE html>
        <html>
        <body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
          <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
            <div style="background:${primaryColour};padding:32px 40px;">
              <p style="color:${accentColour};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${brandName}</p>
              <h1 style="color:#fff;font-size:20px;margin:0;line-height:1.3;">${escapeHtml(subject)}</h1>
            </div>
            <div style="padding:32px 40px;">
              <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Dear ${escapeHtml(name || 'there')},</p>
              <div style="color:#475569;font-size:15px;line-height:1.8;margin:0 0 28px;white-space:pre-line;">${escapeHtml(message)}</div>
              <p style="color:#475569;font-size:14px;line-height:1.7;margin:0;">Kind regards,<br/><strong>${brandName} Team</strong></p>
            </div>
            <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p style="margin:0;color:#64748b;font-size:12px;">${disclaimer}</p>
            </div>
          </div>
        </body>
        </html>
      `,
    }, { idempotencyKey: `admin-reply/${id}/${body.key}` })
    if (!checkEmailSend(sendResult, 'admin reply')) {
      // A refusal carries the service's own number; with none, no answer came and the reply may have gone.
      return NextResponse.json({ error: mailRefused(sendResult) ? REPLY_WORDS.refused : REPLY_WORDS.maybe }, { status: 502 })
    }
    // The day of the reply is noted on the record (never its words), and an untouched one is now being worked on.
    const repliedAt = new Date().toISOString()
    let kept = false, next = statusAfterReply(table, person.status)
    try {
      const { data: noted, error: noteError } = await supabase.from(table).update({ last_reply_at: repliedAt }).eq('id', id).select('id')
      if (noteError) throw noteError
      kept = Array.isArray(noted) && noted.length === 1
      if (kept && next) {
        // Only while it stands as it was read: a colleague who resolved it meanwhile is not overruled.
        const move = supabase.from(table).update({ status: next }).eq('id', id)
        const { data: moved, error: moveError } = await (person.status === null ? move.is('status', null) : move.eq('status', person.status)).select('id')
        if (moveError) throw moveError
        next = Array.isArray(moved) && moved.length === 1 ? next : null
      }
    } catch (noteError) { reportServerError('admin reply not noted', noteError, { area: 'admin' }) } // the reply has gone: never "not sent"
    return NextResponse.json({ success: true, repliedAt, status: kept ? next : null, noted: kept })
  } catch (error) {
    console.error('Reply error:', errorCode(error))
    reportServerError('admin reply email failed', error, { area: 'admin' })
    return NextResponse.json({ error: REPLY_WORDS.notSent }, { status: 500 })
  }
}
