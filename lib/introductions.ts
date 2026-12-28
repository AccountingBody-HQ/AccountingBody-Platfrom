// lib/introductions.ts — the record of an introduction (IR-1): which member a customer was introduced to, when, on what terms, and
// the customer's agreement copied beside it. The admin records it BEFORE passing any details: the rules below say when that may be
// done (the company's operating rules, part A). Nothing here is shown publicly and nothing is sent by the site: the admin copies
// the two texts and sends them. Pure and browser-safe.
import { CONSENT_TERMS_ADDRESS, consentAdminLine, consentTimeText } from './consent-rules'
import { isOwnService, requestFacts } from './network-match'
import { dayLabel, londonDay, realDay, recheckDay, verificationState } from './network-verification'

export type YearlyState = 'none' | 'current' | 'due'
type Text = unknown
export interface IntroMember { id?: Text; status?: Text; firm_name?: Text; contact_name?: Text; contact_email?: Text; verified_on?: Text; confirmed_at?: Text; yearly_confirmed_on?: Text; platform?: Text }
export interface IntroRequest { id?: Text; platform?: Text; name?: Text; email?: Text; phone?: Text; service_type?: Text; message?: Text; created_at?: Text; withdrawn_at?: Text; consent_read?: Text; consent_share?: Text; consent_at?: Text; consent_code?: Text }
export interface IntroductionRow {
  id: string; request_id: string | null; member_id: string | null; platform: string; service_type: string
  customer_name: string; customer_email: string; member_name: string; member_email: string; passed: string
  commission_kind: 'standard' | 'other' | 'none'; commission: string; offer_accepted_on: string
  consent_source: 'form' | 'writing'; consent_at: string; consent_code: string
  introduced_at: string; customer_told_on: string | null; struck_at: string | null; struck_reason: string | null
}

export const SERVICE_MAX = 200, COMMISSION_MAX = 200, REASON_MAX = 200, REASON_MIN = 5
/** The code kept when the customer gave both confirmations in writing and not on the form. */
export const IN_WRITING = 'IN-WRITING'
export const PASSED = 'Name, contact details and request'
export const COMMISSION_TEXT = {
  standard: '10% of your fees for services you begin for the customer within 12 months of this introduction (our standard commission)',
  none: 'No commission: your professional rules or your law do not allow one',
} as const

export const INTRO_WORDS = {
  heading: 'Introductions', record: 'Record an introduction', help: 'Record it here first, then pass the details the same day. Never for investment, pension, insurance, mortgage or credit advice, reserved legal work or immigration advice (operating rule A9).',
  member: 'Member', choose: 'Choose a member', accepted: 'Offer accepted in writing on', commission: 'Commission in the offer', standard: 'Standard: 10% for 12 months', other: 'Other, as written in the offer', none: 'None: their rules do not allow it', otherText: 'The commission, as written in the offer',
  writing: 'Both confirmations given in writing on', save: 'Record the introduction', saving: 'Saving…', failed: 'Saving failed. Nothing was changed. Try again.', noMembers: 'No member can be introduced for this service now.', readFailed: 'The introductions could not be read. Refresh the page.',
  withdraw: 'The customer withdrew', withdrawSure: 'Mark this request as withdrawn?', yes: 'Yes', no: 'No', undo: 'Not withdrawn after all',
  withdrawnAfter: 'The customer withdrew after this was recorded. If no details were passed, strike it out; if they were, tell the customer who has them.',
  withdrawn: (day: string) => `Withdrawn on ${day}. Do not pass any details.`,
  line: (member: string, day: string) => `Introduced to ${member} on ${day}`,
  told: (day: string) => `The customer was told on ${day}.`, notTold: 'The customer has not been told who yet.', tell: 'The customer was told today',
  copyMember: 'Copy the text for the member', copyCustomer: 'Copy the text for the customer', copied: 'Copied. Paste it into your e-mail.', copyFailed: 'Copying failed. Try again.', saved: 'Saved.', noService: 'Not named', newest: (n: number) => `Only the newest ${n.toLocaleString('en-GB')} records are read here; an older one may stand in the database.`,
  strike: 'Recorded by mistake', strikeReason: 'What was wrong', strikeSave: 'Strike it out', struck: (day: string, why: string) => `Struck out on ${day}: ${why}`,
  listHeading: 'Introductions Made', listNone: 'No introduction recorded yet.', export: 'Export Introductions', kept: 'Kept for 6 years.',
  yearlyHeading: 'Yearly confirmation', yearlyNone: 'No confirmation of their qualifications on record.', yearlyOn: (day: string) => `Confirmed on ${day}`, yearlyDue: (day: string) => `Next one due ${day}`, yearlyMark: 'They confirmed in writing today',
  notFound: 'Not found. Nothing was changed.', already: 'This customer was already introduced to this member.',
} as const

/** Why an introduction may not be made. Each is a whole sentence for the screen. */
export const INTRO_REFUSED = {
  own: 'This is one of our own services: it is delivered by us, never introduced.',
  withdrawn: 'The customer withdrew this request. Do not pass any details.',
  noAddress: 'This request has no name or e-mail address to pass on.',
  consent: 'The customer has not given both confirmations. Get them in writing first, and enter the day.',
  noMemberAddress: 'This member’s record has no e-mail address. Add it first (Jobs & Firms).',
  notApproved: 'Only an approved member can be introduced.',
  notVerified: 'Check this member against their register first (Jobs & Firms, Verification).',
  recheck: 'The check of this member is more than 12 months old. Check them again first.',
  yearlyNone: 'This member has not confirmed their qualifications to us. Ask them in writing first.',
  yearlyDue: 'This member’s yearly confirmation is out of date. Ask them in writing first.',
  offer: 'Enter the day the member accepted the offer in writing: not before the request, not in the future, and at most 12 months ago.',
  commission: `Say the commission as the offer does, in at most ${COMMISSION_MAX} characters.`,
  writing: 'Enter the day the customer gave both confirmations in writing: not before the request, not in the future, and at most 24 months ago.',
  reason: `Say in ${REASON_MIN} to ${REASON_MAX} characters what was wrong.`,
} as const

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const oneLine = (v: unknown): string => text(v).replace(/\s+/g, ' ')
const dayOf = (iso: unknown): string | null => { const d = new Date(text(iso) || NaN); return Number.isNaN(d.getTime()) ? null : londonDay(d) }
/** The same day `months` earlier, as a plain text comparison needs it. */
function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number), total = y * 12 + (m - 1) - months, year = Math.floor(total / 12), month = total % 12
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())).padStart(2, '0')}`
}
/** The start of a day, never after this moment: in summer a London day begins an hour before the same day of the database's clock. */
const startOf = (day: string, now: Date): string => { const start = new Date(`${day}T00:00:00Z`); return (start > now ? now : start).toISOString() }
/** A day that is not in the future, not older than so many months and, where one is given, not before `first`. */
const pastDay = (v: unknown, today: string, months: number, first: string | null): string | null => { const day = realDay(text(v)); return day && day <= today && day >= monthsBefore(today, months) && (!first || day >= first) ? day : null }

/** The last day the member confirmed what our terms ask: when they joined through the confirmed form, or a later yearly word in writing. */
export function yearlyDay(m: IntroMember): string | null {
  const joined = dayOf(m.confirmed_at), later = realDay(m.yearly_confirmed_on)
  return joined && later ? (later > joined ? later : joined) : later ?? joined
}
export function yearlyState(m: IntroMember, today: string): YearlyState {
  const day = yearlyDay(m), due = day ? recheckDay(day) : null
  return !due ? 'none' : today >= due ? 'due' : 'current'
}

/** What stands in the way of introducing this member to anybody, or null. */
export function memberStop(m: IntroMember, today: string): string | null {
  // The screen does not read the member's address; the server does, and asks for one.
  if (m.status !== 'approved') return INTRO_REFUSED.notApproved
  if (m.contact_email !== undefined && !text(m.contact_email)) return INTRO_REFUSED.noMemberAddress
  const checked = verificationState({ status: 'approved', verified_on: text(m.verified_on) || null }, today)
  if (checked !== 'verified') return checked === 'due' ? INTRO_REFUSED.recheck : INTRO_REFUSED.notVerified
  const yearly = yearlyState(m, today)
  return yearly === 'current' ? null : yearly === 'due' ? INTRO_REFUSED.yearlyDue : INTRO_REFUSED.yearlyNone
}
/** What stands in the way of passing this request to anybody, or null. A missing consent is asked for on the form itself. */
export function requestStop(r: IntroRequest): string | null {
  if (isOwnService(r.service_type)) return INTRO_REFUSED.own
  if (text(r.withdrawn_at)) return INTRO_REFUSED.withdrawn
  return text(r.name) && text(r.email) ? null : INTRO_REFUSED.noAddress
}
export const hasFormConsent = (r: IntroRequest): boolean => consentAdminLine(r)?.recorded === true
export const memberName = (m: IntroMember): string => oneLine(m.firm_name) || oneLine(m.contact_name) || 'Unnamed member'

export type NewIntroduction = Omit<IntroductionRow, 'id' | 'introduced_at' | 'customer_told_on' | 'struck_at' | 'struck_reason'>
/** The server's decision on one introduction: the row to keep, or the sentence that says why not. */
export function introductionOf(payload: unknown, r: IntroRequest, m: IntroMember, now: Date): { ok: true; row: NewIntroduction } | { ok: false; error: string } {
  const p = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>, today = londonDay(now), no = (error: string) => ({ ok: false as const, error })
  const stop = requestStop(r) ?? memberStop(m, today)
  if (stop) return no(stop)
  const asked = dayOf(r.created_at), accepted = pastDay(p.offerAcceptedOn, today, 12, asked)
  if (!accepted) return no(INTRO_REFUSED.offer)
  const kind = p.commissionKind, other = oneLine(p.commission)
  if (kind !== 'standard' && kind !== 'other' && kind !== 'none') return no(INTRO_REFUSED.commission)
  if (kind === 'other' && (!other || other.length > COMMISSION_MAX)) return no(INTRO_REFUSED.commission)
  const form = hasFormConsent(r), wrote = form ? null : pastDay(p.consentInWritingOn, today, 24, asked)
  if (!form && !wrote) return no(text(p.consentInWritingOn) ? INTRO_REFUSED.writing : INTRO_REFUSED.consent)
  return { ok: true, row: {
    request_id: String(r.id), member_id: String(m.id), platform: r.platform === 'et' ? 'et' : 'ab', service_type: oneLine(r.service_type).slice(0, SERVICE_MAX) || INTRO_WORDS.noService,
    customer_name: oneLine(r.name), customer_email: text(r.email), member_name: memberName(m), member_email: text(m.contact_email), passed: PASSED,
    commission_kind: kind, commission: kind === 'other' ? other : COMMISSION_TEXT[kind], offer_accepted_on: accepted,
    ...(wrote ? { consent_source: 'writing' as const, consent_at: startOf(wrote, now), consent_code: IN_WRITING } : { consent_source: 'form' as const, consent_at: text(r.consent_at), consent_code: text(r.consent_code) }),
  } }
}
/** The words that strike a record out, or null when they say too little or too much. */
export const strikeReason = (v: unknown): string | null => { const why = oneLine(v); return why.length >= REASON_MIN && why.length <= REASON_MAX ? why : null }

const brandOf = (platform: string) => platform === 'et' ? { name: 'EthioTax', full: 'EthioTax (operated by Accounting Body Ltd)', site: 'https://ethiotax.com' } : { name: 'Accounting Body', full: 'Accounting Body Ltd', site: 'https://accountingbody.com' }

/** What the admin sends to the member after recording the introduction: the customer's details, and what the terms ask of the member. */
export function textForMember(i: IntroductionRow, r: IntroRequest): string {
  const b = brandOf(i.platform), f = requestFacts(r.message)
  return [`Hello ${i.member_name},`, `Thank you for accepting this introduction on ${dayLabel(i.offer_accepted_on)}. The customer agreed that we pass you these details so that you can contact them:`,
    [`Name: ${i.customer_name}`, `E-mail: ${i.customer_email}`, text(r.phone) ? `Phone: ${oneLine(r.phone)}` : '', f.country ? `Country: ${f.country}` : '', f.language ? `Preferred language: ${f.language}` : '', `Service: ${i.service_type}`, `Request: ${f.text.trim()}`].filter(Boolean).join('\n'),
    'Please use these details only to answer this request, and keep them secure.',
    i.commission_kind === 'none' ? 'As you told us, no commission is payable on this introduction.' : `The commission you accepted: ${i.commission}. Before the customer engages you, please tell them in writing that you will pay us a commission, and its amount or how it is worked out.`,
    b.full].join('\n\n')
}
/** What the admin sends to the customer: who has their details, and that the professional is independent. */
export function textForCustomer(i: IntroductionRow): string {
  const b = brandOf(i.platform)
  return [`Hello ${i.customer_name},`, `You asked ${b.name} for help with: ${i.service_type}. With your agreement, we have passed your name, contact details and request to ${i.member_name}, so that they can contact you directly.`,
    `${i.member_name} is independent of us. If you choose to engage them, your agreement is with them, and they alone are responsible for their work and their fee.${i.commission_kind === 'none' ? '' : ' They may pay us a commission for this introduction, and they must tell you about it in writing before you engage them.'}`,
    `Our Introduction Terms: ${b.site}${CONSENT_TERMS_ADDRESS}`, b.full].join('\n\n')
}

/** The day of a record as the admin reads it. */
export const introDay = (iso: string): string => { const day = dayOf(iso); return day ? dayLabel(day) : '' }
export const consentLineOf = (i: IntroductionRow): string => i.consent_source === 'writing' ? `Both confirmations in writing on ${introDay(i.consent_at)}` : `Both confirmations on the form, ${consentTimeText(i.consent_at)}, ${i.consent_code}`
