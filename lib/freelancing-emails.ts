// The e-mails of a Freelancing Pathways registration (see lib/freelancing-pathway.ts).
// They say what the page says: we read every registration and may contact the
// person; nothing is promised. A job seeker's e-mails are not made here.

import { escapeHtml, withoutLineBreaks } from '@/lib/html-escape'
import { getAdminPath } from '@/lib/middleware-logic'
import { goldOn } from '@/lib/email-colours'

export interface FreelancingBrand {
  platformName: string
  brandColor: string
  baseUrl: string
}

export interface FreelancingMail {
  from: string
  to: string
  subject: string
  html: string
}

const P = 'color:#475569;font-size:15px;line-height:1.7;'
const SENDER = 'noreply@accountingbody.com'
const TEAM = 'info@accountingbody.com'

function head(b: FreelancingBrand, title: string, width = 560): string {
  return [
    '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">',
    `<div style="max-width:${width}px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">`,
    `<div style="background:${b.brandColor};padding:32px 40px;">`,
    `<p style="color:${goldOn(b.brandColor)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">`,
    `${b.platformName} — Freelancing Pathways</p>`,
    `<h1 style="color:#fff;font-size:24px;margin:0;line-height:1.3;">${title}</h1></div>`,
  ].join('')
}

function foot(b: FreelancingBrand): string {
  return [
    '<div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;"><p style="color:#64748b;font-size:12px;margin:0;">',
    `${b.platformName} &mdash; Freelancing Pathways. `,
    `<a href="${b.baseUrl}" style="color:#64748b;">${b.baseUrl.replace('https://', '')}</a></p></div></div></body></html>`,
  ].join('')
}

// 1. Sent at once: it carries the confirmation link.
export function freelancingVerifyEmailHtml(b: FreelancingBrand, firstName: string, verifyUrl: string): string {
  return [
    head(b, 'Confirm your email address.'),
    '<div style="padding:32px 40px;">',
    `<p style="${P}margin:0 0 16px;">Thank you for registering your interest in freelancing, ${escapeHtml(firstName)}.</p>`,
    `<p style="${P}margin:0 0 28px;">Please confirm your email address: click the button below, then press the button on the page that opens. `,
    'Your registration of interest is complete only once you do. We read every registration and may contact you. ',
    'Registering your interest does not guarantee work or income.</p>',
    `<a href="${verifyUrl}" style="display:inline-block;background:${b.brandColor};color:#fff;font-weight:700;font-size:14px;`,
    'padding:14px 28px;border-radius:8px;text-decoration:none;">Confirm my email address &rarr;</a>',
    '<p style="color:#64748b;font-size:13px;margin-top:32px;">',
    `If you did not register with ${b.platformName}, you can safely ignore this email.</p></div>`,
    foot(b),
  ].join('')
}

// 2. Sent when the link is clicked.
export function freelancingConfirmedEmailHtml(b: FreelancingBrand, firstName: string): string {
  return [
    head(b, 'Email confirmed.'),
    '<div style="padding:32px 40px;">',
    `<p style="${P}margin:0 0 16px;">Thank you, ${escapeHtml(firstName)}. Your email address has been confirmed.</p>`,
    `<p style="${P}margin:0 0 16px;">Your registration of interest is complete. We read every registration and may contact you.</p>`,
    `<p style="${P}margin:0 0 28px;">Registering your interest does not guarantee work or income. `,
    'We use your details only to read your registration and to contact you about freelancing and our network.</p>',
    `<div style="background:#f0f4ff;border-left:4px solid ${b.brandColor};padding:16px 20px;border-radius:4px;margin-bottom:28px;">`,
    '<p style="color:#475569;font-size:14px;margin:0;line-height:1.6;"><strong>When you are ready to take on customers</strong><br/>',
    'You can apply to join our network. We introduce customers who ask us for help to independent members; ',
    'you agree the work and your fee with each customer directly. Membership is free and brings no promise of introductions.<br/>',
    `<a href="${b.baseUrl}/firms-freelancers/join" style="color:${b.brandColor};font-weight:700;">Apply to join our network &rarr;</a>`,
    '</p></div></div>',
    foot(b),
  ].join('')
}

export interface FreelancingRegistration {
  platform: string
  full_name: string
  email: string
  phone: string | null
  location_city: string
  location_country: string | null
  linkedin_url: string | null
  professional_role: string
  qualification: string
  years_experience: string
  employment_status: string
  biography: string
  created_at: string
}

// 3. The notice to the team: only the rows this form asks for. It is the only
// e-mail here that carries the admin link; the two above go to the visitor.
export function freelancingTeamNotice(b: FreelancingBrand, d: FreelancingRegistration): { subject: string; html: string } {
  const linkedin = d.linkedin_url
    ? `<a href="${escapeHtml(d.linkedin_url)}" style="color:${b.brandColor};">${escapeHtml(d.linkedin_url)}</a>`
    : 'Not provided'
  const rows: [string, string][] = [
    ['Full Name', `<strong>${escapeHtml(d.full_name)}</strong>`],
    ['Email', escapeHtml(d.email)],
    ['Phone', escapeHtml(d.phone ?? 'Not provided')],
    ['Location', escapeHtml(d.location_city) + (d.location_country ? ', ' + escapeHtml(d.location_country) : '')],
    ['LinkedIn', linkedin],
    ['Professional Role', escapeHtml(d.professional_role)],
    ['Qualification', escapeHtml(d.qualification)],
    ['Experience', escapeHtml(d.years_experience)],
    ['Current Situation', escapeHtml(d.employment_status)],
    ['Platform', escapeHtml(d.platform.toUpperCase())],
    ['Submitted', new Date(d.created_at).toUTCString()],
  ]
  const table = rows.map(([k, v], i) => [
    `<tr${i % 2 === 0 ? ' style="background:#f8fafc;"' : ''}>`,
    `<td style="padding:10px 12px;color:#64748b;font-weight:600;width:160px;">${k}</td>`,
    `<td style="padding:10px 12px;color:#1e293b;">${v}</td></tr>`,
  ].join('')).join('')
  const adminUrl = `https://accountingbody.com/${getAdminPath()}/candidates`
  const tag = withoutLineBreaks(d.platform.toUpperCase())
  return {
    subject: `[${tag}] New Freelancing Pathways registration — ${withoutLineBreaks(d.full_name)} — ${withoutLineBreaks(d.professional_role)}`,
    html: [
      head(b, 'New Freelancing Pathways registration, email confirmed.', 620),
      `<div style="padding:32px 40px;"><table style="width:100%;border-collapse:collapse;font-size:14px;">${table}</table>`,
      '<div style="margin-top:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;">',
      '<p style="color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 8px;">Statement</p>',
      `<p style="color:#1e293b;font-size:14px;line-height:1.7;margin:0;">${escapeHtml(d.biography)}</p></div>`,
      `<div style="margin-top:28px;"><a href="${adminUrl}" style="display:inline-block;background:${b.brandColor};color:#fff;`,
      'font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Open in admin panel &rarr;</a></div></div>',
      foot(b),
    ].join(''),
  }
}

// The three e-mails as the routes send them. Each is the whole message, so a
// route passes it on as it is and its own job-seeker message stays untouched.
export function freelancingVerifyMail(b: FreelancingBrand, to: string, firstName: string, verifyUrl: string): FreelancingMail {
  return {
    from: `${b.platformName} <${SENDER}>`,
    to,
    subject: `Confirm your email address — ${b.platformName}`,
    html: freelancingVerifyEmailHtml(b, firstName, verifyUrl),
  }
}

export function freelancingConfirmedMail(b: FreelancingBrand, to: string, firstName: string): FreelancingMail {
  return {
    from: `${b.platformName} <${SENDER}>`,
    to,
    subject: `Registration confirmed — ${b.platformName}`,
    html: freelancingConfirmedEmailHtml(b, firstName),
  }
}

export function freelancingTeamMail(b: FreelancingBrand, d: FreelancingRegistration): FreelancingMail {
  return { from: `${b.platformName} <${SENDER}>`, to: TEAM, ...freelancingTeamNotice(b, d) }
}
