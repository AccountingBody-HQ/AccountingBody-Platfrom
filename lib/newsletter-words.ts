// W2-1: what an issue's words may be and how its text falls into parts. No server code: the admin's page shows its preview with
// the same rule that the e-mail is made with (lib/newsletter-send.ts).

export const ISSUE_SUBJECT_MOST = 150
export const ISSUE_TEXT_MOST = 20_000
/** What the mail service's plan lets through in a day (Resend's free plan: about 100), less room for the site's own e-mails. */
export const ISSUE_DAY_ALLOWANCE = 80

const OWN_LINK = /^https:\/\/(?:www\.)?(?:accountingbody\.com|ethiotax\.com)(?:\/[A-Za-z0-9\-._~%\/?#=&+]*)?$/

/** The text's paragraphs: a line that is only an address of one of our two sites is a button; every other block is words. */
export function issueParts(text: string): { kind: 'words' | 'button'; value: string }[] {
  return text.split(/\n{2,}/).map(block => block.trim()).filter(block => block.length > 0)
    .map(block => (OWN_LINK.test(block) ? { kind: 'button' as const, value: block } : { kind: 'words' as const, value: block }))
}


/** The two sites by the names the admin uses. It stands here, not in the screen's file: a server page that takes a value from a
 * file of the browser gets nothing (the walk of the local copy showed the list's Site column empty). */
export const SITE_NAMES = { ab: 'AccountingBody', et: 'EthioTax' } as const

/** How the admin's list names the state of an issue. */
export const STATE_WORDS = { draft: 'Draft', tested: 'Tested, not sent', sending: 'Being sent', sent: 'Sent' } as const
/** NL4: a send that the team stopped is not called sent. */
export const stateWords = (issue: { state: keyof typeof STATE_WORDS; stopped_at?: string | null }): string => (issue.state === 'sent' && issue.stopped_at ? 'Stopped' : STATE_WORDS[issue.state])

/** PV1: what came of an issue, in words. Numbers of the mail service; of opening and reading nothing is asked. */
export const cameWords = (r: { came: { delivered: number; bounced: number; complained: number; waiting: number; failed: number }; off: { bounced: number; complained: number }; whole: boolean }): string => {
  const { delivered, bounced, complained, waiting, failed } = r.came, n = (k: number) => k.toLocaleString('en-GB'), gone = r.off.bounced + r.off.complained
  if (delivered + bounced + complained + waiting + failed === 0) return 'The mail service names no e-mail of this issue (it keeps its record for a limited time).'
  const parts = [`${n(delivered)} delivered`, ...(bounced ? [`${n(bounced)} could not be delivered`] : []), ...(complained ? [`${n(complained)} marked it as spam`] : []), ...(failed ? [`${n(failed)} not sent by the mail service`] : []), ...(waiting ? [`${n(waiting)} still on the way`] : [])]
  return `${parts.join(' · ')}.${gone ? ` ${n(gone)} ${gone === 1 ? 'address was' : 'addresses were'} taken off the list just now.` : ''}${r.whole ? '' : ' Only the newest thousand e-mails were looked at.'}`
}
export const CAME_WORDS = {
  late: 'There was no time left to ask the mail service. Nothing was changed. Try again.',
  key: 'Our key of the mail service may only send, so it cannot be asked what came of an e-mail. The numbers stand on the mail service’s own pages.',
  failed: 'The mail service gave no answer just now. Nothing was changed. Try again in a minute.',
  database: 'The mail service answered, but the list could not be changed just now. Try again in a minute: nothing is done twice.',
} as const
