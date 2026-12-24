import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkRead } from '@/lib/db-check'
import { checkEmailSend } from '@/lib/email-check'
import { reportServerError } from '@/lib/report-error'
import { errorCode } from '@/lib/recycle-bin'
import { applicationKindOf, storedMemberKind } from '@/lib/network-application'
import { CONTRIBUTOR_DOOR, confirmLandingPath } from '@/lib/network-confirm'
import { memberReceivedMail, networkReceivedMail } from '@/lib/network-emails'
import { networkTeamNotice } from '@/lib/network-notice'

export const runtime = 'nodejs'

// A1-2: the link in the first e-mail of an application. A click marks the address as confirmed; only then
// is the team told and the acknowledgement sent. The token is kept, so a second click finds the application
// and says "already confirmed"; nothing is written or sent twice. Every answer lands on the form the
// application was made on (the link names the contributor form, for a link that is no longer known).
export async function GET(req: NextRequest) {
  const named = req.nextUrl.searchParams.get('door') === CONTRIBUTOR_DOOR ? 'student' : null
  try {
    const supabase = getServerSupabase('publicWrite')
    const token = req.nextUrl.searchParams.get('token')
    if (!token) return NextResponse.redirect(new URL(confirmLandingPath(named, 'invalid'), req.url))

    const lookup = checkRead(
      await supabase.from('firms_applications').select('*').eq('confirm_token', token).single(),
      'network application confirm lookup',
      { noRowsIsEmpty: true },
    )
    // Not looked up: the applicant is asked to try the same link again.
    if (!lookup.ok) return NextResponse.redirect(new URL(confirmLandingPath(named, 'error'), req.url))
    const row = lookup.data
    if (!row) return NextResponse.redirect(new URL(confirmLandingPath(named, 'invalid'), req.url))

    const stored = storedMemberKind(row.member_kind)
    const isET = row.platform === 'et'
    const brand = isET
      ? { name: 'EthioTax', domain: 'ethiotax.com', color: '#1A4731' }
      : { name: 'Accounting Body', domain: 'accountingbody.com', color: '#0C1A3D' }
    const site = `https://${brand.domain}`
    if (row.confirmed_at) return NextResponse.redirect(new URL(confirmLandingPath(stored, 'already'), site))

    const { error: updateError } = await supabase
      .from('firms_applications')
      .update({ confirmed_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('confirmed_at', null)

    // Not saved: the link still works, so the applicant is asked to try it again, and nothing is sent.
    if (updateError) {
      console.error('network application confirm: update failed', updateError.code || 'no-code')
      return NextResponse.redirect(new URL(confirmLandingPath(stored, 'error'), site))
    }

    // The address is confirmed, so the two e-mails below only tell the team and acknowledge; a failed
    // send is logged and the applicant still sees the confirmed message.
    const resend = new Resend(process.env.RESEND_API_KEY)
    const name = row.contact_name || row.firm_name || 'Applicant'
    try {
      checkEmailSend(await resend.emails.send(networkTeamNotice(brand, row)), 'network application team notification')
    } catch (emailErr) {
      console.error('Notification email error:', errorCode(emailErr))
    }
    try {
      // Accounting Body: each kind has its own acknowledgement; EthioTax keeps the professional network's.
      const own = isET ? null : networkReceivedMail(applicationKindOf(row), brand, row.contact_email, name)
      const mail = own ?? memberReceivedMail(brand, row.contact_email, name)
      checkEmailSend(await resend.emails.send(mail), 'network application acknowledgement')
    } catch (emailErr) {
      console.error('Acknowledgment email error:', errorCode(emailErr))
    }

    return NextResponse.redirect(new URL(confirmLandingPath(stored, 'true'), site))
  } catch (err) {
    console.error('Network application confirm error:', errorCode(err))
    reportServerError('network application confirm failed', err, { area: 'public' })
    return NextResponse.redirect(new URL(confirmLandingPath(named, 'error'), req.url))
  }
}
