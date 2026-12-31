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
