// lib/introduction-consent.ts — the notice shown before every introduction and its two confirmations (the consent
// release), WORD FOR WORD from the company's document 4, "Disclosure and consent", Version 1.1 of 25 December 2026.
// This file is WRITTEN BY A PROGRAM from that document (ab-control prework/s87/area2/consent/gen/make-consent.py;
// store revision 6e434d46ce3f): never edit a sentence here — a change is a new version of the document with a new
// wording code, then this file is made again. A test pins the fingerprint. Pure and browser-safe.

/** The code of this wording. The form posts it, the server compares it and keeps it with the request. */
export const CONSENT_CODE = 'INTRO-CONSENT-1.1'

export const CONSENT_HEADING = 'Before we introduce you — please read'

/** The points of the notice, as the document writes them (the name is the Accounting Body name). */
export const CONSENT_POINTS: readonly string[] = [
  [
    'Accounting Body introduces you to independent professionals. We do not provide professional ',
    'advice or services ourselves.',
  ].join(''),
  [
    'If you choose a professional, your agreement is with them. They alone are responsible for their ',
    'work and their fee.',
  ].join(''),
  [
    'A professional you engage may pay us a commission for the introduction. They must tell you about ',
    'it in writing before you engage them.',
  ].join(''),
  [
    'Professionals confirm their qualifications and registrations to us when they join and each year. ',
    'We do not check or guarantee their work.',
  ].join(''),
  [
    'The professional we introduce may be in another country, where data protection law may differ ',
    'from the law where you live. We pass on only your name, contact details and request.',
  ].join(''),
]

/** The first confirmation: that the notice and the Introduction Terms were read. */
export const CONSENT_READ = [
  'I have read this notice and the Introduction Terms. I understand that Accounting Body is an ',
  'introducer and not my adviser.',
].join('')

/** The second confirmation: that the details may be passed on. */
export const CONSENT_SHARE = [
  'I agree that Accounting Body may pass my name, contact details and request to the professional ',
  'or professionals it selects for me, so that they can contact me.',
].join('')

/** The words of the first confirmation that are the link to the Introduction Terms. */
export const CONSENT_LINK_WORDS = 'Introduction Terms'

/** The document's rule for the EthioTax website: its name in place of the Accounting Body name, followed once by this. */
export const CONSENT_OPERATED_BY = '(operated by Accounting Body Ltd)'

/** The whole notice, one line per part: what the fingerprint is taken of. */
export function consentText(): string {
  return [CONSENT_HEADING, ...CONSENT_POINTS, CONSENT_READ, CONSENT_SHARE].join('\n')
}
