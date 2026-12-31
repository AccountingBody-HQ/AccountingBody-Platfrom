// W2-1, W2-2, nl3: what the admin's newsletter screen shows before anything was pressed, and the words it asks and answers with.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import NewsletterIssue, { askToSend, stopWords } from '@/components/roodber8/NewsletterIssue'
import { ISSUE_DAY_ALLOWANCE, SITE_NAMES, STATE_WORDS, issueParts, stateWords } from './newsletter-words'
import { ISSUE_WORDS } from './newsletter-send'

type Props = Parameters<typeof NewsletterIssue>[0]
const show = (props: Partial<Props>) => renderToStaticMarkup(<NewsletterIssue confirmed={{ ab: 12, et: 3 }} pressed={{ ab: null, et: null }} unproven={{ ab: 0, et: 0 }} sentToday={0} running={null} opened={null} {...props} />)
const button = (html: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).exec(html)?.[0] ?? ''

describe('the newsletter screen', () => {
  it('offers the send only after a test: at first all three buttons are off, and the screen says why', () => {
    const html = show({})
    for (const label of ['Save the draft', 'Send a test to the team', 'Send to the subscribers']) expect(button(html, label)).toContain('disabled=""')
    expect(html).toContain('The send is offered once a test of exactly these words has gone out.')
    expect(html).toContain(`12 subscribers of AccountingBody with a recorded confirmation. 0 newsletter e-mails are counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day.`)
    expect(html).not.toMatch(/does not fit|fits on no day|no recorded confirmation/)
    expect(html).toContain('The unsubscribe link is added to every e-mail by itself.')
    // W2-2: the week's jobs can be asked for before a word is written.
    expect(button(html, 'Add this week&#x27;s new jobs')).not.toContain('disabled=""')
    expect(button(html, 'Add this week&#x27;s new jobs')).toContain('type="button"')
  })
  it('says how many addresses are left out because their confirmation is not on record', () => {
    expect(show({ unproven: { ab: 41, et: 0 } })).toContain('12 subscribers of AccountingBody with a recorded confirmation. 41 more addresses say &quot;subscribed&quot; with no recorded confirmation and are not written to. 0 newsletter')
    expect(show({ unproven: { ab: 1, et: 0 } })).toContain('1 more address says &quot;subscribed&quot; with no recorded confirmation and is not written to.')
    expect(show({ unproven: { ab: null, et: 0 } })).not.toContain('no recorded confirmation')
  })
  it('says when an issue does not fit today, when a list fits on no day, with one subscriber, and when the numbers could not be read', () => {
    expect(show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 4, et: 0 }, sentToday: 5 })).toContain('This issue does not fit today: send it when the day has room.')
    expect(show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 5, et: 0 }, sentToday: 5 })).not.toMatch(/does not fit|fits on no day/)
    const big = show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE + 1, et: 0 } })
    expect(big).toContain('A list of this size fits on no day: it needs a larger plan of the mail service, which costs money. Ask the owner.')
    expect(big).not.toContain('does not fit today')
    expect(show({ confirmed: { ab: 1, et: 0 } })).toContain('1 subscriber of AccountingBody with a recorded confirmation.')
    for (const props of [{ confirmed: { ab: null, et: 3 } }, { sentToday: null }]) expect(show(props)).toContain('The number of confirmed subscribers could not be read just now. Load the page again before you send.')
  })
  it('a send found under way is shown with its numbers, "Go on" and "Stop this send", and never a step over; the form is not shown', () => {
    const html = show({ confirmed: { ab: 60, et: 3 }, sentToday: 20, running: { id: 'x', platform: 'et', subject: 'This <week>', total: 60, sent: 20, failed: 1 } })
    expect(html).toContain('20 of 60 sent')
    expect(html).toContain(`${String.fromCharCode(0x201c)}This &lt;week&gt;${String.fromCharCode(0x201d)} to EthioTax`)
    expect(button(html, 'Go on')).not.toContain('disabled=""')
    expect(button(html, 'Stop this send')).not.toContain('disabled=""')
    expect(html).not.toContain('Step over this address')
    expect(html).not.toContain('Send to the subscribers')
    expect(html).not.toContain('<textarea')
  })
  it('a draft opened from the list stands in the form, and a tested one offers the send', () => {
    const html = show({ opened: { id: 'x', platform: 'et', subject: 'Kept subject', text: 'Kept <b>text</b>', tested: true, hash: 'h' } })
    expect(html).toContain('value="Kept subject"')
    expect(html).toContain('Kept &lt;b&gt;text&lt;/b&gt;</textarea>')
    expect(html).toContain('3 subscribers of EthioTax with a recorded confirmation.')
    expect(button(html, 'Send to the subscribers')).not.toContain('disabled=""')
    expect(html).not.toContain('The send is offered once a test')
    expect(button(show({ opened: { id: 'x', platform: 'ab', subject: 'S', text: 'T', tested: false, hash: 'h' } }), 'Send to the subscribers')).toContain('disabled=""')
  })
  it('NL4: the form is the opened draft\'s own site, also while a send of the other site is found under way', () => {
    // The send found under way is shown first; when it has ended, the form that stands behind it must be the draft's.
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8')
    expect(screen).toContain("useState<Site>(opened?.platform ?? running?.platform ?? 'ab')")
    expect(show({ opened: { id: 'x', platform: 'et', subject: 'S', text: 'T', tested: true, hash: 'h' } })).toContain('<option value="et" selected="">EthioTax</option>')
    expect(show({})).toContain('<option value="ab" selected="">AccountingBody</option>')
    expect(show({ running: { id: 'r', platform: 'et', subject: 'R', total: 3, sent: 1, failed: 0 } })).toContain('to EthioTax')
  })
  it('NL4: the three numbers: confirmed, of them by the button, and left out', () => {
    const html = show({ pressed: { ab: 2, et: 0 }, unproven: { ab: 4, et: 0 } })
    expect(html).toContain('12 subscribers of AccountingBody with a recorded confirmation (2 by the button of the confirmation page, 10 by the link of the confirmation e-mail, before the button kept its own time). 4 more addresses say &quot;subscribed&quot; with no recorded confirmation and are not written to. 0 newsletter')
    expect(show({ pressed: { ab: 0, et: 0 } })).toContain('(0 by the button of the confirmation page, 12 by the link of the confirmation e-mail, before the button kept its own time).')
    expect(show({ pressed: { ab: null, et: 0 } })).toContain('12 subscribers of AccountingBody with a recorded confirmation. 0 newsletter')
  })
  it('NL4: Stop shows while the batches run, a stopped send is not called sent, and the send names its words and its place', () => {
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8'), route = readFileSync('app/api/roodber8/newsletter/route.ts', 'utf8')
    // While busy (the batches run) and not yet stopping, the Stop button stands beside "Sending".
    expect(screen).toMatch(/\{busy && !halting && \([\s\S]{0,400}onClick=\{stop\}[^>]*>Stop this send<\/button>/)
    expect(screen).toContain("{halting && <p")
    // The loop of batches ends at its next answer once a stop was asked, and says nothing over the stop's own words.
    expect(screen).toContain('if (stopAsked.current) return')
    // After the end of a send, and after a stop, the form is a new issue.
    expect(screen).toContain("const fresh = () => { setId(null); setHash(null); setTested(false); setSubject(''); setText('') }")
    expect(screen).toContain("if (d.state === 'done') { fresh(); setSaid(")
    expect(screen).toContain("state: 'done', why: null }); fresh()")
    // The send names the words on this screen; the step over names how many were done.
    expect(screen).toContain("post({ action: 'start', id, seen: hash })")
    expect(screen).toContain("...(first ? { at: now.sent + now.failed } : {})")
    expect(route).toContain("if (typeof body.seen !== 'string' || !/^[0-9a-f]{32}$/.test(body.seen)) return say(ISSUE_WORDS.badRequest, 400)")
    expect(route).toContain("if (skip && !(typeof body.at === 'number' && Number.isInteger(body.at) && body.at >= 0)) return say(ISSUE_WORDS.badRequest, 400)")
    expect(route).toContain("result.kind === 'words-moved' ? say(ISSUE_WORDS.wordsMoved, 409)")
    expect(route).toContain('skipFirst: skip, ...(skip ? { skipAt: body.at as number } : {})')
    expect(route).not.toContain('batch of 50')
    expect(route).toContain('A batch (25 e-mails')
    expect(ISSUE_WORDS.wordsMoved).toContain('The words on record are no longer the ones on this screen')
    expect([stateWords({ state: 'sent', stopped_at: '2026-12-31T05:00:00Z' }), stateWords({ state: 'sent', stopped_at: null }), stateWords({ state: 'sent' }), stateWords({ state: 'sending', stopped_at: 'x' }), stateWords({ state: 'draft' }), stateWords({ state: 'tested' })]).toEqual(['Stopped', 'Sent', 'Sent', 'Being sent', 'Draft', 'Tested, not sent'])
  })
  it('every field has its name, and what the screen says is read out', () => {
    const html = show({})
    for (const name of ['Site', 'Subject', 'Text']) expect(html).toMatch(new RegExp(`<label[^>]*>${name}<(select|input|textarea)`))
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-describedby="issue-rules"')
    expect(html).not.toMatch(/<button(?![^>]*type="button")/)
  })
  it('asks with the subject, the number and the site, and says what can and cannot be taken back', () => {
    expect(askToSend('This week', 1234, 'et')).toBe('Send "This week" to 1,234 confirmed subscribers of EthioTax?\n\nAn e-mail that has gone cannot be taken back; the send can be stopped while it runs, with the button "Stop this send".')
    expect(askToSend('S', 1, 'ab')).toContain('to 1 confirmed subscriber of AccountingBody?')
    expect(SITE_NAMES).toEqual({ ab: 'AccountingBody', et: 'EthioTax' })
    expect(STATE_WORDS).toEqual({ draft: 'Draft', tested: 'Tested, not sent', sending: 'Being sent', sent: 'Sent' })
  })
  it('a stopped send is explained by its reason, and only a refused address is offered to be stepped over', () => {
    expect(stopWords('refused', 20, 60)).toBe('The mail service did not take the next address. 20 of 60 have gone. "Go on" tries that address again; "Step over this address" leaves it out.')
    expect(stopWords('link', 1, 2)).toContain('The unsubscribe link of the next address could not be made, so nothing was sent to it. 1 of 2 have gone.')
    expect(stopWords('elsewhere', 1, 2)).toBe('This send has moved on outside this window: it is being run from another window or by a colleague, or it was stopped. 1 of 2 have gone. Load the page again to see where it stands.')
    expect(stopWords('day', 1, 2)).toContain(`The rest does not fit the day. 1 of 2 have gone. We send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in 24 hours`)
    for (const why of ['link', 'elsewhere', 'day', null] as const) expect(stopWords(why, 1, 2)).not.toContain('Step over')
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8')
    expect(screen).toContain("{send.why === 'refused' && <button type=\"button\" onClick={() => goOn(true)}")
  })
  it('the sentences of the route say what is so', () => {
    expect(ISSUE_WORDS.serverError).not.toContain('nothing was sent')
    expect(ISSUE_WORDS.testNotNoted).toContain('The test e-mail went out, but that could not be noted.')
    expect(ISSUE_WORDS.testChanged).toContain('The words were changed while the test was on its way.')
    expect(ISSUE_WORDS.batchUnsure).not.toMatch(/twice/)
    expect(ISSUE_WORDS.overAllowance(ISSUE_DAY_ALLOWANCE + 1, 0)).toContain('A list of this size fits on no day')
    expect(ISSUE_WORDS.overAllowance(ISSUE_DAY_ALLOWANCE + 1, 0)).toContain("the mail service's free plan lets about 100 through")
    expect(ISSUE_WORDS.overAllowance(10, 75)).toBe(`Not sent today. This issue would go to 10 subscribers, and 75 newsletter e-mails are already counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day. Send it when the day has room.`)
    expect(ISSUE_WORDS.overAllowance(10, 75)).not.toContain('no day')
    expect(ISSUE_WORDS.overAllowance(ISSUE_DAY_ALLOWANCE, 5)).toContain('Not sent today.')
    expect(ISSUE_WORDS.nobody).toContain('with a recorded confirmation')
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
    expect(page.match(/^import .* from '@\/components\/[^']*NewsletterIssue'$/gm)).toEqual(["import NewsletterIssue, { type Opened, type Running } from '@/components/" + page.split("from '@/components/")[1].split('/')[0] + "/NewsletterIssue'"])
    // nl3: the page counts by the same rule as the send, shows who is left out, and opens only a draft by its id.
    expect(page).toContain("countUnproven(supabase, 'ab'), countUnproven(supabase, 'et'), dayLoad(supabase, new Date()), countPressed(supabase, 'ab'), countPressed(supabase, 'et'),")
    expect(page).toContain('pressed={{ ab: abBy, et: etBy }}')
    expect(page).toContain('{stateWords(issue)}')
    // The list scrolls sideways inside its own frame on a phone. The frame is the anchor of the words kept for screen readers
    // (the link's hidden name): without it they stand outside the frame and make the whole page wider than the screen.
    expect(page).toContain('<div className="relative rounded-2xl border overflow-x-auto"')
    expect(page).toContain("hash: kept.body_hash")
    expect(page).toContain("isIssueId(draft) ? issues.find(issue => issue.id === draft && (issue.state === 'draft' || issue.state === 'tested'))")
  })
})
