// W2-1: what the admin's newsletter screen shows before anything was pressed, and the words it asks with.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import NewsletterIssue, { askToSend } from '@/components/roodber8/NewsletterIssue'
import { ISSUE_DAY_ALLOWANCE, SITE_NAMES, STATE_WORDS, issueParts } from './newsletter-words'

const show = (props: Parameters<typeof NewsletterIssue>[0]) => renderToStaticMarkup(<NewsletterIssue {...props} />)
const button = (html: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).exec(html)?.[0] ?? ''

describe('the newsletter screen', () => {
  it('offers the send only after a test: at first all three buttons are off, and the screen says why', () => {
    const html = show({ confirmed: { ab: 12, et: 3 }, sentToday: 0, running: null })
    for (const label of ['Save the draft', 'Send a test to the team', 'Send to the subscribers']) expect(button(html, label)).toContain('disabled=""')
    expect(html).toContain('The send is offered once a test of exactly these words has gone out.')
    expect(html).toContain(`12 confirmed subscribers of AccountingBody. 0 newsletter e-mails went out in the last 24 hours; the mail service&#x27;s plan lets ${ISSUE_DAY_ALLOWANCE} through in a day.`)
    expect(html).not.toContain('does not fit today')
    expect(html).toContain('The unsubscribe link is added to every e-mail by itself.')
    // W2-2: the week's jobs can be asked for before a word is written.
    expect(button(html, 'Add this week&#x27;s new jobs')).not.toContain('disabled=""')
    expect(button(html, 'Add this week&#x27;s new jobs')).toContain('type="button"')
  })
  it('says when an issue does not fit the day, with one subscriber, and when the numbers could not be read', () => {
    expect(show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 4, et: 0 }, sentToday: 5, running: null })).toContain('This issue does not fit today. A larger plan costs money: ask the owner.')
    expect(show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 5, et: 0 }, sentToday: 5, running: null })).not.toContain('does not fit today')
    expect(show({ confirmed: { ab: 1, et: 0 }, sentToday: 0, running: null })).toContain('1 confirmed subscriber of AccountingBody.')
    for (const props of [{ confirmed: { ab: null, et: 3 }, sentToday: 0 }, { confirmed: { ab: 4, et: 3 }, sentToday: null }]) expect(show({ ...props, running: null })).toContain('The number of confirmed subscribers could not be read just now. Load the page again before you send.')
  })
  it('a send that was broken off is shown with its numbers and the two ways on, and the form is not', () => {
    const html = show({ confirmed: { ab: 60, et: 3 }, sentToday: 20, running: { id: 'x', platform: 'et', subject: 'This <week>', total: 60, sent: 20, failed: 1 } })
    expect(html).toContain('20 of 60 sent')
    expect(html).toContain(`${String.fromCharCode(0x201c)}This &lt;week&gt;${String.fromCharCode(0x201d)} to EthioTax`)
    expect(button(html, 'Go on')).not.toContain('disabled')
    expect(button(html, 'Step over this address')).not.toContain('disabled')
    expect(html).not.toContain('Send to the subscribers')
    expect(html).not.toContain('<textarea')
  })
  it('every field has its name, and what the screen says is read out', () => {
    const html = show({ confirmed: { ab: 1, et: 1 }, sentToday: 0, running: null })
    for (const name of ['Site', 'Subject', 'Text']) expect(html).toMatch(new RegExp(`<label[^>]*>${name}<(select|input|textarea)`))
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-describedby="issue-rules"')
    expect(html).not.toMatch(/<button(?![^>]*type="button")/)
  })
  it('asks with the subject, the number and the site, and says that it cannot be taken back', () => {
    expect(askToSend('This week', 1234, 'et')).toBe('Send "This week" to 1,234 confirmed subscribers of EthioTax?\n\nIt cannot be taken back once it has begun.')
    expect(askToSend('S', 1, 'ab')).toContain('to 1 confirmed subscriber of AccountingBody?')
    expect(SITE_NAMES).toEqual({ ab: 'AccountingBody', et: 'EthioTax' })
    expect(STATE_WORDS).toEqual({ draft: 'Draft', tested: 'Tested, not sent', sending: 'Being sent', sent: 'Sent' })
  })
  it('the preview and the e-mail fall into parts by one rule, and the page file gives Next only what a page may give', () => {
    expect(issueParts('a\n\nhttps://ethiotax.com/x')).toEqual([{ kind: 'words', value: 'a' }, { kind: 'button', value: 'https://ethiotax.com/x' }])
    const page = readFileSync('app/roodber8/newsletter/page.tsx', 'utf8'), screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8'), words = readFileSync('lib/newsletter-words.ts', 'utf8')
    expect(page.match(/^export (?!default async function |const dynamic = )/gm)).toBeNull()
    expect(page).toContain('await requireAdmin()')
    expect(screen).toContain("from '@/lib/newsletter-words'")
    expect(screen).not.toContain('newsletter-send')
    expect(words).not.toMatch(/^import /m)
    expect(page).not.toMatch(/email\b(?!s)/)
    // A server page takes only the screen itself and types from the screen's file: a value taken from it arrives empty.
    expect(page.match(/^import .* from '@\/components\/[^']*NewsletterIssue'$/gm)).toEqual(["import NewsletterIssue, { type Running } from '@/components/" + page.split("from '@/components/")[1].split('/')[0] + "/NewsletterIssue'"])
  })
})
