// lib/network-emails.ts — the e-mails of the network's applications, each returned as the whole message
// so that a route passes it on as it is. Both brands: the first e-mail with the confirmation link
// (networkConfirmMail) and a firm's or an independent professional's acknowledgement (memberReceivedMail).
// By kind: a student contributor's, a contributor's and a payroll specialist's acknowledgement and decision
// e-mails (A1-1); the payroll acknowledgement is sent on EthioTax too (A1-3). Each says what its own page
// says and promises nothing more. A firm's and an independent professional's DECISION e-mails stay in the
// admin decision route.

import { escapeHtml } from '@/lib/html-escape'
import type { ApplicationKind } from '@/lib/network-application'
import { goldOn } from '@/lib/email-colours'

export interface NetworkMail {
  from: string
  to: string
  subject: string
  html: string
  replyTo?: string
}

export interface NetworkBrand {
  name: string
  domain: string
  color: string
}

/** The address a person's reply reaches. */
export const NETWORK_TEAM_ADDRESS = 'info@accountingbody.com'
const DECISION_SENDER = 'noreply@accountingbody.com'

const P15 = 'color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;'
const P14 = 'color:#475569;font-size:14px;line-height:1.7;'
const GOLD = 'display:inline-block;background:#C9982A;color:#0a0f2e;font-weight:700;font-size:14px;'

function top(b: NetworkBrand, title: string): string {
  return [
    '<!DOCTYPE html><html>',
    '<body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">',
    '<div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;',
    'border:1px solid #e2e8f0;overflow:hidden;">',
    `<div style="background:${b.color};padding:32px 40px;">`,
    `<p style="color:${goldOn(b.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;`,
    `text-transform:uppercase;margin:0 0 8px;">${b.name}</p>`,
    `<h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${title}</h1></div>`,
    '<div style="padding:32px 40px;">',
  ].join('')
}

function bottom(b: NetworkBrand, area: string, withLink: boolean): string {
  const link = withLink
    ? ` &middot; <a href="https://${b.domain}" style="color:#64748b;">${b.domain}</a>`
    : ''
  return [
    '</div><div style="padding:20px 40px;border-top:1px solid #e2e8f0;">',
    `<p style="margin:0;color:#64748b;font-size:12px;">${b.name} &middot; ${area}${link}</p>`,
    '</div></div></body></html>',
  ].join('')
}

function dear(name: string): string {
  return `<p style="${P15}">Dear ${escapeHtml(name)},</p>`
}

function button(href: string, text: string): string {
  return `<a href="${href}" style="${GOLD}padding:12px 24px;border-radius:8px;text-decoration:none;">${text} &rarr;</a>`
}

function signed(b: NetworkBrand): string {
  return `<p style="${P14}margin:4px 0 0;font-weight:600;">The ${b.name} Team</p>`
}

const CONTRIBUTOR_AS: Record<'student' | 'contributor', string> = {
  student: 'as a student contributor',
  contributor: 'as a contributor',
}

// 1. Sent at once to a student contributor or a contributor.
function contributorReceived(b: NetworkBrand, to: string, name: string, kind: 'student' | 'contributor'): NetworkMail {
  return {
    from: `${b.name} <${NETWORK_TEAM_ADDRESS}>`,
    to,
    subject: `We have received your application — ${b.name}`,
    html: [
      top(b, 'Application received.'),
      dear(name),
      `<p style="${P15}">Thank you for applying to the Contributor Network ${CONTRIBUTOR_AS[kind]}. `,
      'We have received your application.</p>',
      '<div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;',
      'padding:16px 20px;margin:0 0 24px;">',
      '<p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">',
      'We read every application and will reply by email.</p></div>',
      `<p style="${P14}margin:0 0 28px;">`,
      'If you have any questions in the meantime, simply reply to this email.</p>',
      button(`https://${b.domain}/contributors`, 'About the Contributor Network'),
      bottom(b, 'Contributor Network', false),
    ].join(''),
  }
}

// 2. Sent at once to a payroll specialist who registered an interest.
function payrollReceived(b: NetworkBrand, to: string, name: string): NetworkMail {
  return {
    from: `${b.name} <${NETWORK_TEAM_ADDRESS}>`,
    to,
    subject: `We have received your registration — ${b.name}`,
    html: [
      top(b, 'Registration received.'),
      dear(name),
      `<p style="${P15}">Thank you for registering your interest in working with us on payroll `,
      'and Employer of Record (EOR) in your country. We have received your details.</p>',
      '<div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;',
      'padding:16px 20px;margin:0 0 24px;">',
      '<p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">',
      'We read every registration and may contact you.</p></div>',
      `<p style="${P14}margin:0 0 28px;">`,
      'If you have any questions, simply reply to this email.</p>',
      button(`https://${b.domain}/global-payroll`, 'About Global Payroll'),
      bottom(b, 'Global Payroll', false),
    ].join(''),
  }
}

const CONFIRM_THANKS: Record<ApplicationKind, (b: NetworkBrand) => string> = {
  student: () => 'Thank you for applying to the Contributor Network',
  contributor: () => 'Thank you for applying to the Contributor Network',
  payroll: () => 'Thank you for registering your interest in working with us on payroll',
  firm: b => `Thank you for applying to join the ${b.name} network`,
  independent: b => `Thank you for applying to join the ${b.name} network`,
}

/**
 * A1-2: the FIRST e-mail of every application, on both brands. It carries the link that confirms the
 * address; nothing else is sent, and the team is not told, until the button on the page the link opens
 * is pressed (A1-3).
 */
export function networkConfirmMail(
  kind: ApplicationKind, b: NetworkBrand, to: string, firstName: string, confirmUrl: string,
): NetworkMail {
  const done = kind === 'payroll' ? 'Your registration is complete only once you do. A registration that is not confirmed is deleted after 30 days.'
    : 'Your application is complete only once you do. An application that is not confirmed is deleted after 30 days.'
  return {
    from: `${b.name} <${DECISION_SENDER}>`,
    to,
    subject: `Confirm your email address — ${b.name}`,
    html: [
      top(b, 'Confirm your email address.'),
      `<p style="${P15}">${CONFIRM_THANKS[kind](b)}, ${escapeHtml(firstName)}.</p>`,
      `<p style="${P15}">Please confirm your email address: click the button below, then press the button on the page that opens. ${done}</p>`,
      `<a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:${b.color};color:#fff;font-weight:700;`,
      'font-size:14px;padding:14px 28px;border-radius:8px;text-decoration:none;">Open the confirmation page &rarr;</a>',
      '<p style="color:#64748b;font-size:13px;margin:32px 0 0;">',
      `If you did not apply to ${b.name}, you can safely ignore this email.</p>`,
      bottom(b, kind === 'student' || kind === 'contributor' ? 'Contributor Network' : kind === 'payroll' ? 'Global Payroll' : 'Professional Services Network', false),
    ].join(''),
  }
}

/** The e-mail sent when the form is received, or null for a firm or an independent professional. */
export function networkReceivedMail(kind: ApplicationKind, b: NetworkBrand, to: string, name: string): NetworkMail | null {
  if (kind === 'student' || kind === 'contributor') return contributorReceived(b, to, name, kind)
  if (kind === 'payroll') return payrollReceived(b, to, name)
  return null
}

// A1-2: the acknowledgement of a firm and of an independent professional, and of every EthioTax application.
// The words are the ones the public route sent before A1-2 (the owner's decisions D913 and D806), built here
// because it is now sent when the address is confirmed.
export function memberReceivedMail(b: NetworkBrand, to: string, name: string): NetworkMail {
  return {
    from: `${b.name} <${NETWORK_TEAM_ADDRESS}>`,
    to,
    subject: `We have received your application — ${b.name}`,
    html: [
      top(b, 'Application received.'),
      dear(name),
      `<p style="${P15}">Thank you for applying to join the ${b.name} professional network. `,
      'We have received your application and our team will review it carefully.</p>',
      '<div style="background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;',
      'padding:16px 20px;margin:0 0 24px;">',
      '<p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">',
      'We aim to review all applications within 5 working days. ',
      'You will hear from us once your application has been assessed.</p></div>',
      `<p style="${P14}margin:0 0 28px;">`,
      'If you have any questions in the meantime, simply reply to this email.</p>',
      button(`https://${b.domain}/firms-freelancers`, 'Learn more'),
      bottom(b, 'Professional Services Network', false),
    ].join(''),
  }
}

// 3. The admin accepted a student contributor or a contributor.
function contributorAccepted(b: NetworkBrand, to: string, name: string): NetworkMail {
  return {
    from: `${b.name} <${DECISION_SENDER}>`,
    to,
    replyTo: NETWORK_TEAM_ADDRESS,
    subject: `Your application has been accepted — ${b.name}`,
    html: [
      top(b, 'Application accepted.'),
      dear(name),
      `<p style="${P15}">We are pleased to tell you that your application `,
      'to the Contributor Network has been accepted.</p>',
      '<div style="background:#f0fdf4;border-radius:8px;border-left:3px solid #16a34a;',
      'padding:16px 20px;margin:0 0 24px;">',
      '<p style="margin:0;color:#166534;font-size:14px;line-height:1.6;font-weight:600;">',
      'Welcome to the Contributor Network.</p>',
      '<p style="margin:8px 0 0;color:#166534;font-size:13px;line-height:1.6;">',
      'We will send you short tasks for your country by email, with clear instructions.</p></div>',
      `<p style="${P14}margin:0 0 28px;">We check every contribution before it is published, `,
      'and credit the people whose work we use. If you have any questions, reply to this email.</p>',
      signed(b),
      bottom(b, 'Contributor Network', true),
    ].join(''),
  }
}

// 4. The admin did not accept a student contributor or a contributor.
function contributorNotAccepted(b: NetworkBrand, to: string, name: string): NetworkMail {
  return {
    from: `${b.name} <${DECISION_SENDER}>`,
    to,
    replyTo: NETWORK_TEAM_ADDRESS,
    subject: `Update on your application — ${b.name}`,
    html: [
      top(b, 'Application update.'),
      dear(name),
      `<p style="${P15}">Thank you for applying to the Contributor Network. `,
      'We have read your application and are not able to take it forward at this time.</p>',
      `<p style="${P15}">You are welcome to apply again in the future.</p>`,
      `<p style="${P14}margin:0;">Thank you for your interest in ${b.name}.</p>`,
      signed(b),
      bottom(b, 'Contributor Network', true),
    ].join(''),
  }
}

/** The decision e-mail for a student contributor or a contributor, or null for every other kind. */
export function networkDecisionMail(
  kind: ApplicationKind, status: 'approved' | 'rejected', b: NetworkBrand, to: string, name: string,
): NetworkMail | null {
  if (kind !== 'student' && kind !== 'contributor') return null
  return status === 'approved' ? contributorAccepted(b, to, name) : contributorNotAccepted(b, to, name)
}
