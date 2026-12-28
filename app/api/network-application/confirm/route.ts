import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkRead } from '@/lib/db-check'
import { checkEmailSend } from '@/lib/email-check'
import { reportServerError } from '@/lib/report-error'
import { errorCode } from '@/lib/recycle-bin'
import { applicationKindOf, storedMemberKind } from '@/lib/network-application'
import { CONTRIBUTOR_DOOR, confirmLandingPath } from '@/lib/network-confirm'
import { confirmPageHtml } from '@/lib/network-confirm-page'
import { memberReceivedMail, networkReceivedMail } from '@/lib/network-emails'
import { networkTeamNotice } from '@/lib/network-notice'

export const runtime = 'nodejs'

// A1-2, A1-3: the link in the first e-mail of an application. Opening it (GET) changes nothing: it shows a
// small page with ONE button, so a mail service that opens links by machine cannot confirm an address.
// Pressing the button (POST) marks the address as confirmed; only then is the team told and the
// acknowledgement sent, and only when this request is the one that changed the row. The token is kept, so
// a later visit finds the application and says "already confirmed"; nothing is written or sent twice.
// Every answer lands on the form the application was made on (the link names the contributor form, for a
// link that is no longer known).
// The row is what the database client returns (untyped), as before A1-3.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ApplicationRecord = Record<string, any>
type Found =
  | { state: 'go'; to: URL }
  | { state: 'row'; row: ApplicationRecord; site: string; brand: { name: string; domain: string; color: string } }

async function find(req: NextRequest, token: string | null, named: 'student' | null): Promise<Found> {
  const here = (answer: 'invalid' | 'error') => ({ state: 'go' as const, to: new URL(confirmLandingPath(named, answer), req.url) })
  if (!token) return here('invalid')
  const supabase = getServerSupabase('publicWrite')
  const lookup = checkRead(
    await supabase.from('firms_applications').select('*').eq('confirm_token', token).single(),
    'network application confirm lookup',
    { noRowsIsEmpty: true },
  )
  // Not looked up: the applicant is asked to try the same link again.
  if (!lookup.ok) return here('error')
  const row = lookup.data
  if (!row) return here('invalid')
  const brand = row.platform === 'et'
    ? { name: 'EthioTax', domain: 'ethiotax.com', color: '#1A4731' }
    : { name: 'Accounting Body', domain: 'accountingbody.com', color: '#0C1A3D' }
  const site = `https://${brand.domain}`
  if (row.confirmed_at) return { state: 'go', to: new URL(confirmLandingPath(storedMemberKind(row.member_kind), 'already'), site) }
  return { state: 'row', row, site, brand }
}

const namedDoor = (value: unknown): 'student' | null => (value === CONTRIBUTOR_DOOR ? 'student' : null)

export async function GET(req: NextRequest) {
  const named = namedDoor(req.nextUrl.searchParams.get('door'))
  try {
    const token = req.nextUrl.searchParams.get('token')
    const found = await find(req, token, named)
    if (found.state === 'go') return NextResponse.redirect(found.to)
    const page = confirmPageHtml(found.brand, {
      token: token as string,
      door: named ? CONTRIBUTOR_DOOR : null,
      payroll: storedMemberKind(found.row.member_kind) === 'payroll',
    })
    return new NextResponse(page, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  } catch (err) {
    console.error('Network application confirm page error:', errorCode(err))
    reportServerError('network application confirm page failed', err, { area: 'public' })
    return NextResponse.redirect(new URL(confirmLandingPath(named, 'error'), req.url))
  }
}

export async function POST(req: NextRequest) {
  // The address names the contributor form too, for a body that is no form.
  let named = namedDoor(req.nextUrl.searchParams.get('door'))
  // 303: the browser fetches the landing page with GET after this POST.
  const go = (to: URL) => NextResponse.redirect(to, 303)
  try {
    // A body that is not a form (or no body) was not sent by the page's button: an invalid link, nothing more.
    const form = await req.formData().catch(() => null)
    if (!form) return go(new URL(confirmLandingPath(named, 'invalid'), req.url))
    named = namedDoor(form.get('door')) ?? named
    const posted = form.get('token')
    const found = await find(req, typeof posted === 'string' ? posted : null, named)
    if (found.state === 'go') return go(found.to)
    const { row, site, brand } = found
    const stored = storedMemberKind(row.member_kind)
    const isET = row.platform === 'et'

    const supabase = getServerSupabase('publicWrite')
    const { data: changed, error: updateError } = await supabase
      .from('firms_applications')
      .update({ confirmed_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('confirmed_at', null)
      .select('id')

    // Not saved: the link still works, so the applicant is asked to try it again, and nothing is sent.
    if (updateError) {
      console.error('network application confirm: update failed', updateError.code || 'no-code')
      return go(new URL(confirmLandingPath(stored, 'error'), site))
    }
    // Another request confirmed it a moment ago: that request tells the team; this one sends nothing.
    if (!Array.isArray(changed) || changed.length !== 1) {
      return go(new URL(confirmLandingPath(stored, 'already'), site))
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
      // Accounting Body: each kind has its own acknowledgement. EthioTax keeps the professional network's,
      // except for a payroll registration, which gets the payroll words on both brands (A1-3).
      const kind = applicationKindOf(row)
      const own = isET && kind !== 'payroll' ? null : networkReceivedMail(kind, brand, row.contact_email, name)
      const mail = own ?? memberReceivedMail(brand, row.contact_email, name)
      checkEmailSend(await resend.emails.send(mail), 'network application acknowledgement')
    } catch (emailErr) {
      console.error('Acknowledgment email error:', errorCode(emailErr))
    }

    return go(new URL(confirmLandingPath(stored, 'true'), site))
  } catch (err) {
    console.error('Network application confirm error:', errorCode(err))
    reportServerError('network application confirm failed', err, { area: 'public' })
    return go(new URL(confirmLandingPath(named, 'error'), req.url))
  }
}
