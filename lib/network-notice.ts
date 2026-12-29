// lib/network-notice.ts — the notice to the team about an application whose e-mail address has just been
// confirmed (A1-2). Built from the stored application, in labelled rows; every value typed by the applicant
// is written as plain text, and a web address is a link only when it is one. It carries no admin address.
import { escapeHtml, withoutLineBreaks } from '@/lib/html-escape'
import { applicationLabelOf, isWebAddress } from '@/lib/network-application'
import { NETWORK_TEAM_ADDRESS, type NetworkBrand, type NetworkMail } from '@/lib/network-emails'
import { goldOn } from '@/lib/email-colours'

export interface StoredApplication {
  firm_name?: string | null
  contact_name?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  website?: string | null
  firm_type?: string | null
  years_of_experience?: string | null
  languages?: string | null
  message?: string | null
  member_kind?: string | null
  country?: string | null
  city?: string | null
  whatsapp?: string | null
  linkedin_url?: string | null
  qualifications?: string[] | null
  expertise?: string[] | null
  current_work?: string | null
  availability?: string | null
}

const LABEL = 'color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;'
const VALUE = 'color:#0C1A3D;font-size:14px;'
const CELL = 'padding:10px 0;border-bottom:1px solid #f1f5f9;vertical-align:top;'

function link(value: string): string {
  const shown = escapeHtml(value)
  return isWebAddress(value) ? `<a href="${shown}" style="${VALUE}">${shown}</a>` : `<span style="${VALUE}">${shown}</span>`
}

function plain(value: string): string {
  return `<span style="${VALUE}line-height:1.6;">${escapeHtml(value).split('\n').join('<br>')}</span>`
}

/** The rows of the notice: a label and its HTML; a row without a value is left out. */
export function noticeRows(a: StoredApplication): [string, string][] {
  const kind = applicationLabelOf(a)
  const rows: [string, string | null][] = [
    ['Type', `<span style="${VALUE}font-weight:600;">${escapeHtml(kind)}</span>`],
    ['Name', a.firm_name && a.firm_name !== a.contact_name ? plain(a.firm_name) : null],
    ['Contact', plain(a.contact_name ?? '')],
    ['Email', `<a href="mailto:${escapeHtml(a.contact_email ?? '')}" style="${VALUE}">${escapeHtml(a.contact_email ?? '')}</a>`],
    ['Phone', a.contact_phone ? plain(a.contact_phone) : null],
    ['WhatsApp', a.whatsapp ? plain(a.whatsapp) : null],
    ['Role / Type', a.firm_type ? plain(a.firm_type) : null],
    ['Country', a.country ? plain(a.country) : null],
    ['City', a.city ? plain(a.city) : null],
    ['LinkedIn', a.linkedin_url ? link(a.linkedin_url) : null],
    ['Website', a.website ? link(a.website) : null],
    ['Experience', a.years_of_experience ? plain(a.years_of_experience) : null],
    ['Languages', a.languages ? plain(a.languages) : null],
    ['Qualifications', a.qualifications?.length ? plain(a.qualifications.join(', ')) : null],
    ['Topics / Specialisms', a.expertise?.length ? plain(a.expertise.join(', ')) : null],
    ['Studies or work', a.current_work ? plain(a.current_work) : null],
    ['Time', a.availability ? plain(a.availability) : null],
    ['Application', a.message ? plain(a.message) : null],
  ]
  return rows.filter((r): r is [string, string] => r[1] !== null)
}

/** The whole notice. A reply to it goes to the applicant. */
export function networkTeamNotice(b: NetworkBrand, a: StoredApplication): NetworkMail {
  const table = noticeRows(a).map(([label, value]) => [
    `<tr><td style="${CELL}width:35%;"><span style="${LABEL}">${label}</span></td>`,
    `<td style="${CELL}">${value}</td></tr>`,
  ].join('')).join('')
  const who = withoutLineBreaks(a.firm_name || a.contact_name || '')
  return {
    from: `${b.name} <${NETWORK_TEAM_ADDRESS}>`,
    to: NETWORK_TEAM_ADDRESS,
    replyTo: a.contact_email ?? undefined,
    subject: `New Network Application — ${applicationLabelOf(a)}: ${who}`,
    html: [
      '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">',
      '<div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">',
      `<div style="background:${b.color};padding:32px 40px;">`,
      `<p style="color:${goldOn(b.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">`,
      `${b.name}</p><h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">New Network Application</h1></div>`,
      `<div style="padding:32px 40px;"><table style="width:100%;border-collapse:collapse;">${table}</table>`,
      '<div style="margin-top:32px;padding:16px;background:#f8fafc;border-radius:8px;border-left:3px solid #C9982A;">',
      '<p style="margin:0;color:#475569;font-size:13px;">The applicant has confirmed this email address. ',
      'Reply directly to this email to respond to the applicant, or log in to the admin panel to manage this application.</p>',
      '</div></div></div></body></html>',
    ].join(''),
  }
}
