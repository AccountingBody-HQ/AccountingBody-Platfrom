import { checkEmailSend } from '@/lib/email-check'
import type { CreateEmailResponse } from 'resend'
import { mailDoor } from '@/lib/mail-door'
import type { Job } from '@/lib/jobs'
import { AB_BRAND_NAME, ET_BRAND_NAME, isEthioTaxJobPlatform } from '@/lib/brand'
import { getAdminPath } from '@/lib/middleware-logic'
import { escapeHtml, withoutLineBreaks } from '@/lib/html-escape'
import { goldOn } from '@/lib/email-colours'

// Shared transactional email templates for the direct-employer jobs flow.
//
// Deviation from spec: the brief asked for these templates "inline in the
// webhook" (checkout.session.completed handler), but approval/rejection
// emails are sent from the admin API route and the expiry warning from the
// cron route — three separate files. Duplicating ~150 lines of near-
// identical branded HTML three times over would fight the "world-class,
// maintainable" brief, so these live in one shared module instead, in the
// same navy/gold/Georgia-serif inline-CSS style already used by
// notify-firm/route.ts and employer-brief/route.ts. Every route that sends
// a job email imports from here.

interface Brand {
  name: string
  domain: string
  color: string
}

const AB_BRAND: Brand = { name: AB_BRAND_NAME, domain: 'accountingbody.com', color: '#0C1A3D' }
const ET_BRAND: Brand = { name: ET_BRAND_NAME, domain: 'ethiotax.com', color: '#1A4731' }

function brandFor(platform: string[]): Brand {
  return isEthioTaxJobPlatform(platform) ? ET_BRAND : AB_BRAND
}

function siteUrl(brand: Brand): string {
  return `https://${brand.domain}`
}

function getResend() {
  return mailDoor('waited')
}

function adminEmail(): string {
  return process.env.ADMIN_EMAIL || 'info@accountingbody.com'
}

function wrapEmail(brand: Brand, eyebrow: string, heading: string, bodyHtml: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
<div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
  <div style="background:${brand.color};padding:32px 40px;">
    <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${eyebrow}</p>
    <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${heading}</h1>
  </div>
  <div style="padding:32px 40px;">${bodyHtml}</div>
  <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
    <p style="margin:0;color:#64748b;font-size:12px;">${brand.name} &middot; <a href="${siteUrl(brand)}" style="color:#64748b;">${brand.domain}</a></p>
  </div>
</div>
</body></html>`
}

function manageListingButton(brand: Brand, manageToken: string): string {
  if (!manageToken) return ''
  const manageUrl = `${siteUrl(brand)}/jobs/manage-listing?token=${manageToken}`
  return `<a href="${manageUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:14px 28px;border-radius:8px;text-decoration:none;margin-bottom:12px;">Manage your listing &rarr;</a>
     <p style="color:#64748b;font-size:13px;line-height:1.6;margin:0 0 24px;">Use this link to view or withdraw your listing at any time. Keep this email safe — the link is unique to your listing.</p>`
}

function jobSummaryTable(job: Pick<Job, 'title' | 'company_name' | 'location_text' | 'employment_type'>): string {
  return `<table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:24px;">
    <tr style="background:#f8fafc;"><td style="padding:10px 12px;color:#64748b;font-weight:600;width:140px;">Role</td><td style="padding:10px 12px;color:#1e293b;font-weight:700;">${escapeHtml(job.title)}</td></tr>
    <tr><td style="padding:10px 12px;color:#64748b;font-weight:600;">Company</td><td style="padding:10px 12px;color:#1e293b;">${escapeHtml(job.company_name)}</td></tr>
    <tr style="background:#f8fafc;"><td style="padding:10px 12px;color:#64748b;font-weight:600;">Location</td><td style="padding:10px 12px;color:#1e293b;">${escapeHtml(job.location_text)}</td></tr>
    ${job.employment_type ? `<tr><td style="padding:10px 12px;color:#64748b;font-weight:600;">Type</td><td style="padding:10px 12px;color:#1e293b;">${escapeHtml(job.employment_type)}</td></tr>` : ''}
  </table>`
}

// ── Employer: listing received, under review ──────────────────────────

export async function sendJobConfirmationEmail(job: Job, manageToken: string, once?: string): Promise<boolean> {
  const brand = brandFor(job.platform)
  const firstName = job.employer_name.split(' ')[0]
  const html = wrapEmail(
    brand,
    `${brand.name} — Job Listings`,
    'Your job listing is being reviewed.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${escapeHtml(firstName)},</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Thank you. Your job listing has been received and is now with our team for review.</p>
     ${jobSummaryTable(job)}
     <div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;padding:16px 20px;margin:0 0 24px;">
       <p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">Our team will review your listing within 24 hours. You'll receive a confirmation email as soon as it goes live.</p>
     </div>
     ${manageListingButton(brand, manageToken)}
     <p style="color:#475569;font-size:14px;line-height:1.7;margin:0;">If you have any questions in the meantime, simply reply to this email.</p>`
  )

  return checkEmailSend(await getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: job.employer_email,
    subject: 'Your job listing is being reviewed — ' + brand.name,
    html,
  }, once ? { idempotencyKey: once } : undefined), 'employer listing received', Boolean(once))
}

// ── Admin: new listing pending approval ───────────────────────────────────

export async function sendAdminJobNotificationEmail(job: Job, once?: string): Promise<boolean> {
  const brand = brandFor(job.platform)
  const reviewUrl = `${siteUrl(brand)}/${getAdminPath()}/jobs?status=pending_approval`
  const html = wrapEmail(
    brand,
    `${brand.name} — Admin`,
    'New job listing pending approval.',
    `${jobSummaryTable(job)}
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">Submitted by ${escapeHtml(job.employer_name)} (${escapeHtml(job.employer_email)}) for ${escapeHtml(job.employer_company)}.</p>
     <a href="${reviewUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Review in admin panel</a>`
  )

  return checkEmailSend(await getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: adminEmail(),
    subject: `New job listing pending approval — ${withoutLineBreaks(job.title)} at ${withoutLineBreaks(job.company_name)}`,
    html,
  }, once ? { idempotencyKey: once } : undefined), 'team listing received', Boolean(once))
}

// ── Employer: listing approved and live ────────────────────────────────────────

export async function sendJobApprovalEmail(job: Job, manageToken: string, once?: string): Promise<CreateEmailResponse> {
  const brand = brandFor(job.platform)
  const firstName = job.employer_name.split(' ')[0]
  const liveUrl = `${siteUrl(brand)}/jobs/listings`
  const html = wrapEmail(
    brand,
    `${brand.name} — Job Listings`,
    'Your job listing is now live.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${escapeHtml(firstName)},</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Congratulations — your listing for <strong>${escapeHtml(job.title)}</strong> at ${escapeHtml(job.company_name)} is now live and visible to candidates.</p>
     ${jobSummaryTable(job)}
     <div style="background:#f0fdf4;border-radius:8px;border-left:3px solid #16a34a;padding:16px 20px;margin:0 0 24px;">
       <p style="margin:0;color:#166534;font-size:13px;line-height:1.6;">Your listing runs for 60 days from today and will automatically expire after that.</p>
     </div>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Your listing is now live. Use the link below to view or manage it.</p>
     ${manageListingButton(brand, manageToken)}
     <a href="${liveUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">View live listings</a>`
  )

  return getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: job.employer_email,
    subject: 'Your job listing is now live — ' + brand.name,
    html,
  }, once ? { idempotencyKey: once } : undefined)
}

// ── Team: money that a person has to look at (FN1) ──────────────────────────────

/** A payment or a refund that fits no listing by itself. The reports are limited by label and by hour; money is not: each order gets its letter. */
export async function sendPaymentQuestionEmail(what: string, orderId: string, jobId: string, once: string): Promise<boolean> {
  const html = wrapEmail(
    brandFor(['ab']),
    'Payments',
    'A payment needs a look.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">${escapeHtml(what)}</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Order: ${escapeHtml(orderId)}<br>Listing: ${escapeHtml(jobId || 'none is named')}</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0;">Nothing was changed by itself. Open the order at the payment service, and compare it with the listing. Refund it there only if it was paid, is not refunded yet, and the money is not ours.</p>`
  )
  return checkEmailSend(await getResend().emails.send({
    from: 'Accounting Body <noreply@accountingbody.com>',
    to: adminEmail(),
    subject: `A payment needs a look: order ${withoutLineBreaks(orderId)}`,
    html,
  }, { idempotencyKey: once }), 'team payment question', true)
}

// ── Employer: listing rejected ──────────────────────────────────────────────────

export async function sendJobRejectionEmail(job: Job, once?: string): Promise<CreateEmailResponse> {
  const brand = brandFor(job.platform)
  const firstName = job.employer_name.split(' ')[0]
  const postUrl = `${siteUrl(brand)}/jobs/post-a-job`
  const html = wrapEmail(
    brand,
    `${brand.name} — Job Listings`,
    'Update on your job listing.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${escapeHtml(firstName)},</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Thank you for submitting your listing for <strong>${escapeHtml(job.title)}</strong> at ${escapeHtml(job.company_name)}. After review, we were unable to publish it as submitted.</p>
     ${job.rejection_reason ? `<div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;padding:16px 20px;margin:0 0 24px;"><p style="margin:0;color:#475569;font-size:13px;line-height:1.6;"><strong>Reason:</strong> ${escapeHtml(job.rejection_reason)}</p></div>` : ''}
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">You're welcome to submit a new listing at any time — we're happy to review a revised version.</p>
     <a href="${postUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Post a new listing</a>`
  )

  return getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: job.employer_email,
    subject: 'Update on your job listing — ' + brand.name,
    html,
  }, once ? { idempotencyKey: once } : undefined)
}

// ── Employer: listing expiring in 7 days ───────────────────────────────────────

export async function sendJobExpiryWarningEmail(job: Job, manageToken: string): Promise<CreateEmailResponse> {
  const brand = brandFor(job.platform)
  const firstName = job.employer_name.split(' ')[0]
  const postUrl = `${siteUrl(brand)}/jobs/post-a-job`
  const html = wrapEmail(
    brand,
    `${brand.name} — Job Listings`,
    'Your job listing expires in 7 days.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${escapeHtml(firstName)},</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Your listing for <strong>${escapeHtml(job.title)}</strong> at ${escapeHtml(job.company_name)} expires in 7 days. After that, it will come down from ${brand.name} and no longer be visible to candidates.</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Click below to view your listing details.</p>
     ${manageListingButton(brand, manageToken)}
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">If the role is still open, repost it to keep it visible.</p>
     <a href="${postUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Repost this listing</a>`
  )

  return getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: job.employer_email,
    subject: 'Your job listing expires in 7 days — ' + brand.name,
    html,
  })
}

// ── Employer: listing has expired ──────────────────────────────────────────────

export async function sendJobExpiredEmail(job: Job): Promise<CreateEmailResponse> {
  const brand = brandFor(job.platform)
  const firstName = job.employer_name.split(' ')[0]
  const postUrl = `${siteUrl(brand)}/jobs/post-a-job`
  const html = wrapEmail(
    brand,
    `${brand.name} — Job Listings`,
    'Your job listing has expired.',
    `<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 16px;">Dear ${escapeHtml(firstName)},</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">Your listing for <strong>${escapeHtml(job.title)}</strong> at ${escapeHtml(job.company_name)} has reached its 60-day expiry and has come down from ${brand.name}.</p>
     <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">If the role is still open, you can post a new listing at any time.</p>
     <a href="${postUrl}" style="display:inline-block;background:${brand.color};color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Post a new listing</a>`
  )

  return getResend().emails.send({
    from: `${brand.name} <noreply@accountingbody.com>`,
    to: job.employer_email,
    subject: 'Your job listing has expired — ' + brand.name,
    html,
  })
}
