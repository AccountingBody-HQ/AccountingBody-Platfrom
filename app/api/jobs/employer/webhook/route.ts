import { timingSafeEqual } from 'node:crypto'
import { ERASED_EMAIL } from '@/lib/erased-person'
import { NextRequest, NextResponse } from 'next/server'
import { getWaitingJobOfOrder, isOrderOf, markJobPaid, refundJob, waitsForPayment } from '@/lib/jobs'
import { sendJobConfirmationEmail, sendAdminJobNotificationEmail, sendPaymentQuestionEmail } from '@/lib/jobEmails'
import { mailDoor } from '@/lib/mail-door'
import { reportServerError } from '@/lib/report-error'
import { brandName, isEthioTaxJobPlatform } from '@/lib/brand'
import { checkEmailSend } from '@/lib/email-check'
import { errorCode } from '@/lib/recycle-bin'
import { escapeHtml } from '@/lib/html-escape'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function getResend() {
  return mailDoor('waited')
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

// Web Crypto (crypto.subtle) — not Node's `crypto` module — matching the
// sha256Hex pattern already used in lib/jobs.ts, but keyed (HMAC) since
// Lemon Squeezy signs the raw body with the webhook signing secret.
async function verifyLemonSqueezySignature(rawBody: string, signature: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const keyData = encoder.encode(secret)
  const messageData = encoder.encode(rawBody)
  const cryptoKey = await crypto.subtle.importKey(
    'raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, messageData)
  const computedSignature = Array.from(new Uint8Array(signatureBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
  const ours = Buffer.from(computedSignature), theirs = Buffer.from(signature)
  return ours.length === theirs.length && timingSafeEqual(ours, theirs)
}

function extractCustomData(payload: unknown): { jobId: string | null; manageToken: string | null } {
  if (!isRecord(payload)) return { jobId: null, manageToken: null }
  const meta = payload.meta
  if (!isRecord(meta)) return { jobId: null, manageToken: null }
  const customData = meta.custom_data
  if (!isRecord(customData)) return { jobId: null, manageToken: null }
  const jobId = customData.job_id
  const manageToken = customData.manage_token
  return {
    jobId: typeof jobId === 'string' ? jobId : null,
    manageToken: typeof manageToken === 'string' ? manageToken : null,
  }
}

// What the answer means to the payment service (PW1). 200: the message was worked through, or there is nothing we could do
// with it; it is not sent again. 500: our database or the mail service did not answer, so the message is wanted again (the
// service tries a few times within minutes). Sending it again is safe:
// - a listing is marked paid once, and a refund closes it once (the writes ask for the state they change);
// - each e-mail goes out under a key made of the order, and the mail service sends one key once in 24 hours. A message that
//   comes later than that writes to nobody again.
const received = () => NextResponse.json({ received: true })
const again = () => NextResponse.json({ error: 'Please send this again' }, { status: 500 })

/** How long after the order a repeated message may still write its e-mails: well inside the 24 hours of the mail service's keys. */
const KEYS_HOLD_MS = 20 * 60 * 60 * 1000
const stillHeld = (at: unknown): boolean => typeof at === 'string' && Math.abs(Date.now() - Date.parse(at)) < KEYS_HOLD_MS

/** Runs one e-mail; false when it did not go. An e-mail that cannot be made or sent never undoes what was paid. */
async function mailed(what: string, send: () => Promise<boolean>): Promise<boolean> {
  try { return await send() } catch (err: unknown) {
    console.error(`jobs/employer/webhook: ${what} failed:`, errorCode(err))
    reportServerError('payment email failed', err, { area: 'public', code: errorCode(err) })
    return false
  }
}

/** Money that fits no listing: a person looks. The report names the order and the listing's first signs, and nobody. FN1: the reports are
 * held to one a label in ten minutes, so a letter to the team names each order; one that did not go has the message sent again. */
async function tellAPerson(label: string, what: string, orderId: string, jobId: string, which = ''): Promise<boolean> {
  const orderAndListing = `${orderId}.${jobId.slice(0, 8)}`
  reportServerError(label, new Error(label), { area: 'public', code: orderAndListing })
  return mailed('team payment question', () => sendPaymentQuestionEmail(what, orderId, jobId, `money/${label.replace(/\s+/g, '-')}/${orderId}${which ? `/${which}` : ''}`))
}

export async function POST(req: NextRequest) {
  const signature = req.headers.get('X-Signature')
  const webhookSecret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET

  if (!signature || !webhookSecret) {
    console.error('jobs/employer/webhook: missing signature or webhook secret')
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 400 })
  }

  const rawBody = await req.text()

  const valid = await verifyLemonSqueezySignature(rawBody, signature, webhookSecret)
  if (!valid) {
    console.error('jobs/employer/webhook: signature verification failed')
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const eventName = req.headers.get('X-Event-Name')
  if (eventName !== 'order_created' && eventName !== 'order_refunded') return received()

  let unread = true   // signed, and still not readable: it would be the same the next time
  let order = '', listing = ''
  try {
    const payload: unknown = JSON.parse(rawBody)
    unread = false
    const data = isRecord(payload) ? payload.data : null
    const attributes = isRecord(data) ? data.attributes : null
    if (!isRecord(data) || !isRecord(attributes)) return received()
    const orderId = order = String(data.id)
    const { jobId, manageToken } = extractCustomData(payload)
    listing = jobId ?? ''

    if (eventName === 'order_created') {
      if (attributes.status !== 'paid') {
        // SM1: an order that failed took no money. Any other state (the service holds it, or calls it a fraud) is for a person: no later message of it is asked for here.
        const state = typeof attributes.status === 'string' ? attributes.status.replace(/[^a-z_]/g, '').slice(0, 30) : ''
        if (state === 'failed') return received()
        return (await tellAPerson('order that is not paid', `An order came in that is not paid${state ? ` (the payment service calls it "${state}")` : ''}. The listing stays as it is.`, orderId, jobId ?? '', state)) ? received() : again()
      }
      if (!jobId) {
        return (await tellAPerson('payment that names no listing', 'An order was paid and its message names no listing.', orderId, '')) ? received() : again()
      }
      const amount = typeof attributes.total === 'number' ? attributes.total : 0
      // The order's number stands in both columns that name a payment.
      const first = await markJobPaid(jobId, orderId, orderId, amount)
      const job = first ?? await getWaitingJobOfOrder(jobId, orderId)
      if (!job) {
        // Decided since, and paid by this order: nothing is left to do. Anything else is money for a listing that does not
        // wait for it: nothing is changed by itself (E1G).
        if (await isOrderOf(jobId, orderId)) return received()
        return (await tellAPerson('payment for a listing that waits for none', 'An order was paid for a listing that waits for no payment: it was decided, or paid by another order.', orderId, jobId)) ? received() : again()
      }
      if (!first && !stillHeld(attributes.created_at)) return received()
      const told = [
        await mailed('confirmation email', () => sendJobConfirmationEmail(job, manageToken ?? job.manage_token ?? '', `paid/${orderId}/employer`)),
        await mailed('admin notification email', () => sendAdminJobNotificationEmail(job, `paid/${orderId}/team`)),
      ]
      return told.every(Boolean) ? received() : again()
    }

    // order_refunded
    if (!jobId) {
      return (await tellAPerson('refund that names no listing', 'An order was refunded and its message names no listing.', orderId, '')) ? received() : again()
    }
    if (attributes.status === 'partial_refund') {
      // A part of the money went back: whether the listing stays is a person's decision.
      return (await tellAPerson('part of a payment refunded', 'A part of this order was refunded. The listing stays as it is: whether it goes is for you to say.', orderId, jobId,
        // SM1: a second part is another letter.
        typeof attributes.refunded_amount === 'number' ? String(attributes.refunded_amount) : '')) ? received() : again()
    }
    let refund = await refundJob(jobId, orderId)
    if (!refund) {
      // FN1: a refund may overtake the message of its own payment. It is asked for again until the payment is in, and then closes the listing.
      if (await waitsForPayment(jobId)) {
        await tellAPerson('refund before its payment', 'An order was refunded before the message of its payment had come. It is asked for again by itself; if this listing stands as paid tomorrow, close it.', orderId, jobId)
        return again()
      }
      // SM1: the payment may have been written between the two questions above: then the refund finds its listing now.
      refund = await refundJob(jobId, orderId)
    }
    if (!refund) {
      return (await tellAPerson('refund for a listing that does not carry its order', 'An order was refunded, and the listing it names was paid by another order or by none.', orderId, jobId)) ? received() : again()
    }
    const { job } = refund
    if (job.employer_email === ERASED_EMAIL || (refund.kind === 'again' && !stillHeld(attributes.refunded_at))) return received()
    const told = await mailed('refund email', async () => checkEmailSend(await getResend().emails.send({
      from: `${brandName(isEthioTaxJobPlatform(job.platform))} <noreply@accountingbody.com>`,
      to: job.employer_email,
      subject: 'Your job listing has been refunded',
      html: `<p>Dear ${escapeHtml(job.employer_name.split(' ')[0])},</p><p>Your payment for the listing "${escapeHtml(job.title)}" at ${escapeHtml(job.company_name)} has been refunded, and the listing has been closed.</p><p>If you believe this is an error, please contact us.</p>`,
    }, { idempotencyKey: `refund/${orderId}/employer` }), 'employer refund', true))
    return told ? received() : again()
  } catch (err: unknown) {
    // Otherwise the database did not answer: nothing, or not everything, was done. The message is wanted again.
    console.error('jobs/employer/webhook processing error:', errorCode(err))
    reportServerError('payment notice failed', err, { area: 'public', ...(order ? { code: order } : {}) })
    if (unread) return received()
    // SM1: the service asks a few times and then stops, so the order is named in a letter, which needs no database.
    if (order) await mailed('team payment question', () => sendPaymentQuestionEmail((eventName === 'order_refunded' ? 'This order was REFUNDED, and the message of it could not be worked through, because our database did not answer. The payment service sends it again a few times. If the listing is not closed within the hour, close it by hand.' : 'This order came in, and the message of it could not be worked through, because our database did not answer. The payment service sends it again a few times. If the listing does not stand as paid within the hour, look at the order and mark it by hand.'), order, listing, `money/message-not-worked-through/${order}/${eventName}`))
    return again()
  }
}
