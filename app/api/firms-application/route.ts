import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkEmailSend } from '@/lib/email-check'
import { HUMAN_CHECK_FAILED_TEXT, SERVER_PROBLEM_TEXT } from '@/lib/message-rules'
import { verifyHumanCheck } from '@/lib/turnstile-verify'
import { reportServerError } from '@/lib/report-error'
import { errorCode } from '@/lib/recycle-bin'
import { applicationKindOf } from '@/lib/network-application'
import { confirmLinkFor, doorOf } from '@/lib/network-confirm'
import { networkConfirmMail } from '@/lib/network-emails'
import { readApplication } from '@/lib/network-form'
import { UNREADABLE_BODY_TEXT, postedBody } from '@/lib/form-body'

export const runtime = 'nodejs'

// A1-2: an application from either door (the member form, the contributor form) is checked, saved with a
// random token and answered with ONE e-mail: the link that confirms the address. The team is told and
// the acknowledgement is sent by the link's own route, once the button on the link's page is pressed.
export async function POST(req: NextRequest) {
  const resend = new Resend(process.env.RESEND_API_KEY)
  const supabase = getServerSupabase('publicWrite')

  try {
    const body = await postedBody(req)
    if (!body) return NextResponse.json({ error: UNREADABLE_BODY_TEXT }, { status: 400 })

    // The site is the one the request came through (the brand header), never a value the browser sends.
    const isEthioTax = req.headers.get('x-et-platform') === 'ethiotax'
    const brand = isEthioTax
      ? { name: 'EthioTax', domain: 'ethiotax.com', color: '#1A4731' }
      : { name: 'Accounting Body', domain: 'accountingbody.com', color: '#0C1A3D' }
    const turnstileToken = body['cf-turnstile-response'] ?? ''
    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? ''
    const humanCheck = await verifyHumanCheck(turnstileToken, ip, isEthioTax, 'firms application')

    // Nothing is saved or sent unless the person check passed.
    if (!humanCheck.ok) {
      return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })
    }

    // Honeypot — bots fill this, real users never do
    if (body._h) return NextResponse.json({ success: true })

    const read = readApplication(body)
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })

    const token = randomBytes(32).toString('hex')
    const { error: dbError } = await supabase
      .from('firms_applications')
      .insert([{ ...read.row, platform: isEthioTax ? 'et' : 'ab', confirm_token: token }])

    if (dbError) {
      console.error('firms application: save failed', dbError.code || 'no-code')
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }

    const link = confirmLinkFor(`https://${brand.domain}`, token, doorOf(read.row.member_kind))
    const sendResult = await resend.emails.send(
      networkConfirmMail(applicationKindOf(read.row), brand, read.row.contact_email, read.firstName, link),
    )

    // Without the first e-mail the applicant cannot finish, so they are asked to try again. The application
    // saved above in this request is removed first, matched by the token made in this request and only
    // while it is unconfirmed, so a second attempt does not leave two.
    if (!checkEmailSend(sendResult, 'network application confirmation')) {
      const { error: removeError, count } = await supabase
        .from('firms_applications')
        .delete({ count: 'exact' })
        .eq('confirm_token', token)
        .is('confirmed_at', null)
      if (removeError || count !== 1) {
        console.error(
          'firms application: unsent application not removed',
          removeError ? removeError.code || 'no-code' : `count ${count}`,
        )
      }
      return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Firms application error:', errorCode(error))
    reportServerError('firms application submit failed', error, { area: 'public' })
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
