import { HELP_FIELDS, UNREADABLE_BODY_TEXT, cleanFields, postedBody } from '@/lib/form-body'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkEmailSend } from '@/lib/email-check'
import { EMAIL_NOT_ACCEPTED_TEXT, HUMAN_CHECK_FAILED_TEXT, MESSAGE_NOT_IN_WORDS_TEXT, SERVER_PROBLEM_TEXT, isMessageInWords, isMessageTooShort, messageTooShortText } from '@/lib/message-rules'
import { verifyHumanCheck } from '@/lib/turnstile-verify'
import { escapeHtml, withoutLineBreaks } from '@/lib/html-escape'
import { reportServerError } from '@/lib/report-error'
import { isEthioTaxHeader } from '@/lib/brand'
import { contactPlatformValue } from '@/lib/contact-brand'
import { errorCode } from '@/lib/recycle-bin'
import { MATCH_WORDS, cleanCountry, cleanLanguage, requestText } from '@/lib/network-match'
import { CONSENT_REFUSED_TEXT, CONSENT_TERMS_ADDRESS, checkConsent, consentTimeText } from '@/lib/consent-rules'
import { goldOn } from '@/lib/email-colours'

export async function POST(req: NextRequest) {
  const resend = new Resend(process.env.RESEND_API_KEY)
  const supabase = getServerSupabase('publicWrite')

  try {
    const body = await postedBody(req)
    if (!body) return NextResponse.json({ error: UNREADABLE_BODY_TEXT }, { status: 400 })

    // The site is the one the request came through (the brand header),
    // never a value the browser sends.
    const isEthioTax = isEthioTaxHeader(req.headers)
    const brand = isEthioTax
      ? { name: 'EthioTax', domain: 'ethiotax.com', email: 'info@accountingbody.com', color: '#1A4731' }
      : { name: 'Accounting Body', domain: 'accountingbody.com', email: 'info@accountingbody.com', color: '#0C1A3D' }

    // The EthioTax request forms also ask for a country and a preferred language (VP-2).
    // Only a plain country name and one of the form's own languages are kept.
    const country = cleanCountry(body.country)
    const language = cleanLanguage(body.language)
    const turnstileToken = body['cf-turnstile-response'] ?? ''

    // Person check (Cloudflare Turnstile), verified on the server first.
    // Nothing is saved or sent unless it passed.
    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? ''
    const humanCheck = await verifyHumanCheck(turnstileToken, ip, isEthioTax, 'help request')
    if (!humanCheck.ok) {
      return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })
    }

    // Honeypot
    if (body._h) return NextResponse.json({ success: true })

    const read = cleanFields(body, HELP_FIELDS)
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })
    const { name, email, phone, service_type, message } = read.body

    // Spam filters
    const BLOCKED_DOMAINS = ['hardfer.com', 'mailinator.com', 'guerrillamail.com', 'trashmail.com', 'tempmail.com', 'yopmail.com', 'sharklasers.com', 'dispostable.com', 'maildrop.cc']
    const emailDomain = email?.split('@')[1]?.toLowerCase() ?? ''
    if (BLOCKED_DOMAINS.includes(emailDomain)) return NextResponse.json({ error: EMAIL_NOT_ACCEPTED_TEXT }, { status: 400 })
    if (message && isMessageTooShort(message)) {
      return NextResponse.json({ error: messageTooShortText() }, { status: 400 })
    }
    if (message && !isMessageInWords(message)) {
      return NextResponse.json({ error: MESSAGE_NOT_IN_WORDS_TEXT }, { status: 400 })
    }

    if (!name || !email || !message || !service_type) {
      return NextResponse.json({ error: 'Name, email, service and message are required.' }, { status: 400 })
    }

    // A request for an introduction is accepted only with both confirmations for the current wording of the
    // notice. Decided here, never by the browser; the time kept is this server's. For our own services
    // nothing is asked and nothing is kept.
    const consent = checkConsent(body, service_type, new Date())
    if (!consent.ok) {
      return NextResponse.json({ error: CONSENT_REFUSED_TEXT }, { status: 400 })
    }
    const consentLine = consent.record ? `Both confirmations, ${consentTimeText(consent.record.consent_at)}, ${consent.record.consent_code}` : ''

    // Save to Supabase. The country and language are the first lines of the saved text.
    const savedText = requestText(message, country, language)
    const { error: dbError } = await supabase
      .from('help_requests')
      .insert([{
        name,
        email,
        phone: phone || null,
        service_type,
        message: savedText,
        platform: contactPlatformValue(isEthioTax),
        title: service_type,
        description: savedText,
        ...(consent.record ?? {}),
      }])

    if (dbError) {
      console.error('help request: save failed', dbError.code || 'no-code')
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }

    // Send notification to team. The request is saved, so a failed send is
    // logged and the visitor still sees success.
    const teamResult = await resend.emails.send({
      from: `${brand.name} <${brand.email}>`,
      to: 'info@accountingbody.com',
      subject: `${consent.record ? 'New Introduction Request' : 'New Service Brief'} — ${withoutLineBreaks(service_type)}`,
      html: `
        <!DOCTYPE html>
        <html>
        <body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
          <div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
            <div style="background:${brand.color};padding:32px 40px;">
              <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${brand.name}</p>
              <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${consent.record ? 'New Introduction Request Received' : 'New Service Brief Received'}</h1>
            </div>
            <div style="padding:32px 40px;">
              <table style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;width:35%;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Service</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#0C1A3D;font-size:14px;font-weight:600;">${escapeHtml(service_type)}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Name</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#0C1A3D;font-size:14px;">${escapeHtml(name)}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Email</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <a href="mailto:${escapeHtml(email)}" style="color:#0C1A3D;font-size:14px;">${escapeHtml(email)}</a>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Phone</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#0C1A3D;font-size:14px;">${escapeHtml(phone || 'Not provided')}</span>
                  </td>
                </tr>${[[MATCH_WORDS.country, country], [MATCH_WORDS.language, language]].filter(([, value]) => value).map(([label, value]) => `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">${escapeHtml(label)}</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#0C1A3D;font-size:14px;">${escapeHtml(value)}</span>
                  </td>
                </tr>`).join('')}${consent.record ? `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Consent</span>
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;">
                    <span style="color:#0C1A3D;font-size:14px;">${escapeHtml(consentLine)}</span>
                  </td>
                </tr>` : ''}
                <tr>
                  <td style="padding:10px 0;vertical-align:top;">
                    <span style="color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Brief</span>
                  </td>
                  <td style="padding:10px 0;">
                    <span style="color:#0C1A3D;font-size:14px;line-height:1.6;">${escapeHtml(message).split('\n').join('<br>')}</span>
                  </td>
                </tr>
              </table>
              <div style="margin-top:32px;padding:16px;background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;">
                <p style="margin:0;color:#475569;font-size:13px;">${consent.record ? 'Reply directly to this email to respond, or log in to the admin panel. Pass this customer&#39;s details to a member only if the Consent row above is present.' : 'Reply directly to this email to respond to the enquiry, or log in to the admin panel to manage this brief.'}</p>
              </div>
            </div>
          </div>
        </body>
        </html>
      `,
      replyTo: email,
    })
    checkEmailSend(teamResult, 'help request team notification')

    // Send acknowledgment to client (logged on failure, as above)
    const ackResult = await resend.emails.send({
      from: `${brand.name} <${brand.email}>`,
      to: email,
      subject: `We have received your ${consent.record ? 'request' : 'enquiry'} — ${withoutLineBreaks(service_type)}`,
      html: `
        <!DOCTYPE html>
        <html>
        <body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
          <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
            <div style="background:${brand.color};padding:32px 40px;">
              <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${brand.name}</p>
              <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">We have received your ${consent.record ? 'request' : 'enquiry'}.</h1>
            </div>
            <div style="padding:32px 40px;">
              <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Dear ${escapeHtml(name)},</p>
              <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">${consent.record
                ? `Thank you for getting in touch. We have received your request to be introduced to an independent professional for <strong style="color:#0C1A3D;">${escapeHtml(service_type)}</strong>. We aim to reply within one working day.`
                : `Thank you for getting in touch. We have received your brief for <strong style="color:#0C1A3D;">${escapeHtml(service_type)}</strong>. We aim to reply within one working day. Nothing starts without a signed agreement.`}</p>
              <div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;padding:16px 20px;margin:0 0 24px;">
                <p style="margin:0;color:#475569;font-size:13px;line-height:1.6;"><strong style="color:#0C1A3D;">Your message:</strong><br>${escapeHtml(message).split('\n').join('<br>')}</p>
              </div>${consent.record ? `
              <div style="background:#f8fafc;border-radius:8px;border-left:3px solid ${brand.color};padding:16px 20px;margin:0 0 24px;">
                <p style="margin:0 0 8px;color:#475569;font-size:13px;line-height:1.6;"><strong style="color:#0C1A3D;">What you confirmed</strong> on ${escapeHtml(consentTimeText(consent.record.consent_at))}:</p>
                <p style="margin:0 0 6px;color:#475569;font-size:13px;line-height:1.6;">1. You have read our notice and the Introduction Terms, and you understand that ${brand.name} is an introducer and not your adviser.</p>
                <p style="margin:0 0 8px;color:#475569;font-size:13px;line-height:1.6;">2. You agree that we may pass your name, contact details and request to the professional or professionals we select for you, so that they can contact you.</p>
                <p style="margin:0 0 8px;color:#475569;font-size:13px;line-height:1.6;">You can withdraw your request at any time before we pass your details on: reply to this e-mail.</p>
                <p style="margin:0;color:#475569;font-size:13px;line-height:1.6;"><a href="https://${brand.domain}${CONSENT_TERMS_ADDRESS}" style="color:#0C1A3D;">Introduction Terms</a>. Version of the notice: ${escapeHtml(consent.record.consent_code)}.</p>
              </div>` : ''}
              <p style="color:#475569;font-size:14px;line-height:1.7;margin:0 0 28px;">If you have any additional information to add, simply reply to this email.</p>
              <a href="https://${brand.domain}/get-help"
                style="display:inline-block;background:#C9982A;color:#0a0f2e;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">
                View our services \u2192
              </a>
            </div>
            <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
              <p style="margin:0;color:#64748b;font-size:12px;">${consent.record ? `${brand.name} \u00b7 Professional Services Network` : brand.name}</p>
            </div>
          </div>
        </body>
        </html>
      `,
    })
    checkEmailSend(ackResult, 'help request acknowledgement')

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Help request error:', errorCode(error))
    reportServerError('help request submit failed', error, { area: 'public' })
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
