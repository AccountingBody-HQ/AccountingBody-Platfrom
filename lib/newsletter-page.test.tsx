// W2-1, W2-2, nl3: what the admin's newsletter screen shows before anything was pressed, and the words it asks and answers with.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

// The screen asks Next's router to read the page again after a send; outside a running site there is none.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
import { renderToStaticMarkup } from 'react-dom/server'
import NewsletterIssue, { askToSend, londonTime, readWords, stopWords } from '@/components/roodber8/NewsletterIssue'
import { ISSUE_DAY_ALLOWANCE, SITE_NAMES, STATE_WORDS, issueParts, stateWords } from './newsletter-words'
import { ISSUE_WORDS } from './newsletter-send'

type Props = Parameters<typeof NewsletterIssue>[0]
const show = (props: Partial<Props>) => renderToStaticMarkup(<NewsletterIssue confirmed={{ ab: 12, et: 3 }} pressed={{ ab: null, et: null }} stated={{ ab: null, et: null }} unproven={{ ab: 0, et: 0 }} sentToday={0} running={null} opened={null} {...props} />)
const button = (html: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).exec(html)?.[0] ?? ''

describe('the newsletter screen', () => {
  it('offers the send only after a test: at first all three buttons are off, and the screen says why', () => {
    const html = show({})
    for (const label of ['Save the draft', 'Send a test to the team', 'Send to the subscribers']) expect(button(html, label)).toContain('disabled=""')
    expect(html).toContain('The send is offered once a test of exactly these words has gone out.')
    expect(html).toContain(`12 confirmed subscribers of AccountingBody. 0 newsletter e-mails are counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day.`)
    expect(html).not.toMatch(/does not fit|fits on no day|no recorded confirmation/)
    expect(html).toContain('The unsubscribe link is added to every e-mail by itself.')
    // W2-2: the week's jobs can be asked for before a word is written.
    expect(button(html, 'Add this week&#x27;s new jobs')).not.toContain('disabled=""')
    expect(button(html, 'Add this week&#x27;s new jobs')).toContain('type="button"')
  })
  it('says how many addresses are left out because their confirmation is not on record', () => {
    expect(show({ unproven: { ab: 41, et: 0 } })).toContain('12 confirmed subscribers of AccountingBody. 41 more addresses say &quot;subscribed&quot; with no recorded confirmation and are not written to. 0 newsletter')
    expect(show({ unproven: { ab: 1, et: 0 } })).toContain('1 more address says &quot;subscribed&quot; with no recorded confirmation and is not written to.')
    expect(show({ unproven: { ab: null, et: 0 } })).not.toContain('no recorded confirmation')
  })
  it('NL6: says over how many days an issue will go, when the 24 hours are full, with one subscriber, and when the numbers could not be read', () => {
    // 127 with nothing gone: 80 now, the other 47 in one more day.
    const big = show({ confirmed: { ab: 127, et: 0 } })
    expect(big).toContain('This issue will go out over 2 days: 80 now, the rest by itself when room returns.')
    expect(button(big, 'Send to the subscribers')).toContain('disabled=""')   // not tested yet
    // 300 with 30 gone: 50 now, then 250 at 80 a day: four more days.
    expect(show({ confirmed: { ab: 300, et: 0 }, sentToday: 30 })).toContain('This issue will go out over 5 days: 50 now, the rest by itself when room returns')
    // It fits: nothing is said. One below the room, and exactly the room.
    for (const props of [{ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 5, et: 0 }, sentToday: 5 }, { confirmed: { ab: ISSUE_DAY_ALLOWANCE, et: 0 }, sentToday: 0 }]) expect(show(props)).not.toMatch(/will go out over|are full|fits on no day|does not fit/)
    expect(show({ confirmed: { ab: ISSUE_DAY_ALLOWANCE - 4, et: 0 }, sentToday: 5 })).toContain('This issue will go out over 2 days: 75 now')
    // Full: nothing can go now, and the send is not offered even for tested words.
    const full = show({ confirmed: { ab: 12, et: 0 }, sentToday: ISSUE_DAY_ALLOWANCE, opened: { id: 'x', platform: 'ab', subject: 'S', text: 'T', tested: true, hash: 'h' } })
    expect(full).toContain('The 24 hours are full: nothing can go now.')
    expect(button(full, 'Send to the subscribers')).toContain('disabled=""')
    expect(show({ confirmed: { ab: 12, et: 0 }, sentToday: ISSUE_DAY_ALLOWANCE + 7 })).toContain('The 24 hours are full')
    // Room for one is room: a tested issue is offered.
    expect(button(show({ confirmed: { ab: 500, et: 0 }, sentToday: ISSUE_DAY_ALLOWANCE - 1, opened: { id: 'x', platform: 'ab', subject: 'S', text: 'T', tested: true, hash: 'h' } }), 'Send to the subscribers')).not.toContain('disabled=""')
    expect(show({ confirmed: { ab: 1, et: 0 } })).toContain('1 confirmed subscriber of AccountingBody.')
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
    expect(html).toContain('3 confirmed subscribers of EthioTax.')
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
  it('NL5: the bases of the count: by the button, by the confirmation e-mail, by the owner\'s statement; and who is left out', () => {
    const html = show({ confirmed: { ab: 127, et: 3 }, pressed: { ab: 2, et: 0 }, stated: { ab: 117, et: 0 }, unproven: { ab: 4, et: 0 }, sentToday: 0 })
    expect(html).toContain('127 confirmed subscribers of AccountingBody (2 by the button of the confirmation page, 8 by the confirmation e-mail, 117 by the owner&#x27;s statement of 31 Dec 2026). 4 more addresses say &quot;subscribed&quot; with no recorded confirmation and are not written to. 0 newsletter')
    expect(show({ pressed: { ab: 0, et: 0 }, stated: { ab: 0, et: 0 } })).toContain('12 confirmed subscribers of AccountingBody (0 by the button of the confirmation page, 12 by the confirmation e-mail, 0 by the owner&#x27;s statement of 31 Dec 2026).')
    // A number that could not be read is not guessed: the bases are left out, the whole stands.
    for (const props of [{ pressed: { ab: null, et: 0 }, stated: { ab: 5, et: 0 } }, { pressed: { ab: 5, et: 0 }, stated: { ab: null, et: 0 } }]) expect(show(props)).toContain('12 confirmed subscribers of AccountingBody. 0 newsletter')
    expect(html).not.toContain('before the button kept its own time')
  })
  it('NL5: preparing an issue: the notes, the prompt to copy, the pasted answer and the draft; what leaves the site is said', () => {
    const html = show({})
    expect(html).toContain('<legend class="text-sm font-bold text-white px-1">Prepare this issue</legend>')
    expect(html).toContain('No subscriber and no address is in it. Write no personal data into the notes.')
    expect(html).toContain('read it, change it, and send a test before anything goes out.')
    for (const name of ['Notes for this issue', 'The answer of your AI']) expect(html).toMatch(new RegExp(`<label[^>]*>${name}<textarea`))
    expect(html).toMatch(/Notes for this issue<textarea[^>]*maxLength="2000"/)
    expect(button(html, 'Make a prompt to copy')).not.toContain('disabled=""')
    expect(button(html, 'Draft it here \\(paid AI service\\)')).not.toContain('disabled=""')
    // Nothing to put into the form before an answer is pasted; no prompt box before a prompt is made.
    expect(button(html, 'Put it into the form')).toContain('disabled=""')
    expect(html).not.toContain('Copy the prompt')
    expect(readWords({ jobs: 6, articles: 0, courses: 4, scholarships: null })).toBe('The prompt holds the site\'s public material: 6 jobs, 0 articles, 4 courses, scholarships could not be read.')
    expect(readWords({})).toContain('jobs could not be read, articles could not be read')
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8'), route = readFileSync('app/api/roodber8/newsletter/route.ts', 'utf8')
    // What comes back is a draft: the words go into the form and the test is asked for anew.
    expect(screen).toContain('setSubject(d.subject); setText(d.text); setTested(false)')
    expect(screen).toContain("post({ action: 'prompt', platform: site, notes })")
    expect(screen).toContain("post({ action: 'paste', answer })")
    // NL6: a prompt and a pasted answer belong to their site: a change of Site clears both; and a pasted answer asks before it replaces words.
    expect(screen).toContain("onChange={e => { setSite(e.target.value as Site); changed(); setPrompt(null); setAnswer(''); setCopied(false) }}")
    expect(screen).toContain("if ((subject.trim() || text.trim()) && !window.confirm('Replace the words in the form with the pasted answer?')) return")
    expect(html).toContain('the week&#x27;s new jobs and newest articles, and the site&#x27;s courses and open scholarships')
    expect(html).toContain('A prompt belongs to its site: a change of Site clears it.')
    expect(screen).toContain("post({ action: 'draft', platform: site, notes })")
    // The route: the same prompt for both routes; the AI is asked only by `draft`; nothing is kept by any of the three.
    expect(route).toContain("if (body.action === 'prompt') return NextResponse.json({ ok: true, prompt, read: readOf(material) })")
    expect(route).toContain('const answer = await askIssueDraft(prompt)')
    expect(route).toContain("if (body.action === 'paste') return drafted(readDraft(body.answer))")
    expect(route.split("body.action === 'prompt' || body.action === 'draft'")[1].split("if (!isIssueId(body.id))")[0]).not.toMatch(/supabase|\.from\(|resend/i)
    expect(route).toContain('export const maxDuration = 300')
    expect(route).toContain('answer.noKey ? 409 : 502')
  })
  it('NL5: after a send or a stop the page is read again, and a stop that failed leaves Go on and Stop', () => {
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8')
    expect(screen).toContain("if (d.state === 'done') { fresh(); router.refresh(); setSaid(")
    expect(screen).toContain("state: 'done', why: null }); fresh(); router.refresh()")
    expect(screen).toContain("setSend(now => (now && now.state !== 'done' ? { ...now, state: 'stopped', why: null } : now))")
    expect(screen).toContain('The send is not running now: press "Go on" or "Stop this send".')
    // NL6: the stop waits for the running batch to its real end, with no limit of time: only then is 'not running' true.
    expect(screen.split('while (working.current) await new Promise<void>(done => setTimeout(done, 100))').length - 1).toBe(2)
    expect(screen).not.toMatch(/i < 200 && working\.current/)
    // NL6: a send that waits for room says when room returns (the route's time), in the calm colour; the question says how many go now.
    expect(screen).toContain("if (WAITS.includes(d.why)) router.refresh(); setSaid({ words: stopWords(d.why, d.sent, now.total, d.back ?? null, d.failed), bad: !WAITS.includes(d.why) })")
    expect(screen).toContain("const WAITS: readonly Why[] = ['day', 'quota', 'month', 'busy']")
    expect(screen).toContain('window.confirm(askToSend(subject.trim(), total, site, free, covers))')
    expect(screen).toContain('You get this e-mail because you subscribed. Choose what we send you or unsubscribe.')
    expect(screen).not.toMatch(/confirmed your subscription/)
    const route = readFileSync('app/api/roodber8/newsletter/route.ts', 'utf8')
    expect(route).toContain("if (result.kind === 'no-room') return say(ISSUE_WORDS.noRoom(result.back), 409)")
    expect(route).toContain('NextResponse.json({ ok: true, total: result.total, now: result.now })')
    expect(route).toContain("back: result.kind === 'stopped' ? result.back ?? null : null,")
  })
  it('NL4: Stop shows while the batches run, a stopped send is not called sent, and the send names its words and its place', () => {
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8'), route = readFileSync('app/api/roodber8/newsletter/route.ts', 'utf8')
    // While busy (the batches run) and not yet stopping, the Stop button stands beside "Sending".
    expect(screen).toMatch(/\{busy && !halting && \([\s\S]{0,400}onClick=\{stop\}[^>]*>Stop this send<\/button>/)
    expect(screen).toContain("{halting && <p")
    // The loop of batches ends at its next answer once a stop was asked, and says nothing over the stop's own words.
    expect(screen).toContain('if (stopAsked.current) return')
    // After the end of a send, and after a stop, the form is a new issue.
    expect(screen).toContain("const fresh = () => { setId(null); setHash(null); setTested(false); setSubject(''); setText(''); setTicked([...TOPICS]); setBegin(null); setField('') }")
    // The send names the words on this screen; the step over names how many were done.
    expect(screen).toContain("post({ action: 'start', id, seen: hash })")
    expect(screen).toContain("...(first ? { at: now.sent + now.failed, ...(of.who ? { who: of.who } : {}) } : {})")
    expect(route).toContain("if (typeof body.seen !== 'string' || !/^[0-9a-f]{32}$/.test(body.seen)) return say(ISSUE_WORDS.badRequest, 400)")
    expect(route).toContain("if (skip && !(typeof body.at === 'number' && Number.isInteger(body.at) && body.at >= 0)) return say(ISSUE_WORDS.badRequest, 400)")
    expect(route).toContain("result.kind === 'words-moved' ? say(ISSUE_WORDS.wordsMoved, 409)")
    expect(route).toContain('skipFirst: skip, again: body.again === true, ...(skip ? { skipAt: body.at as number, ...(body.who !== undefined ? { skipWho: body.who as string } : {}) } : {})')
    // NL8: the refused subscriber's row is named by the screen; only a well-formed one is taken, and it is given back with the stop.
    expect(route).toContain('if (skip && body.who !== undefined && !isIssueId(body.who)) return say(ISSUE_WORDS.badRequest, 400)'); expect(route).toContain("who: result.kind === 'stopped' ? result.who ?? null : null,")
    expect(route).not.toContain('batch of 50')
    expect(route).toContain('A batch (25 e-mails')
    expect(ISSUE_WORDS.wordsMoved).toContain('The words on record are no longer the ones on this screen')
    expect([stateWords({ state: 'sent', stopped_at: '2026-12-31T05:00:00Z' }), stateWords({ state: 'sent', stopped_at: null }), stateWords({ state: 'sent' }), stateWords({ state: 'sending', stopped_at: 'x' }), stateWords({ state: 'draft' }), stateWords({ state: 'tested' })]).toEqual(['Stopped', 'Sent', 'Sent', 'Being sent', 'Draft', 'Tested, not sent'])
  })
  it('NL6: sends that wait for days: each has its own link, and another issue can be written meanwhile', () => {
    const other = { id: '22222222-2222-4222-8222-222222222222', platform: 'et' as const, subject: 'EthioTax, waiting', total: 100, sent: 80 }
    // A waiting send is shown: the way to the form, and the other send by its name with its link.
    const one = show({ running: { id: '11111111-1111-4111-8111-111111111111', platform: 'ab', subject: 'A, waiting', total: 127, sent: 80, failed: 0 }, waiting: [other] })
    expect(one).toContain('This send goes on by itself within half an hour, as soon as it can; “Go on” does it now. <a href="?write=1"')
    expect(one).toContain('>Write another issue</a> (one send per site at a time).')
    expect(one).toContain('Also under way: “EthioTax, waiting” to EthioTax, 80 of 100 sent. <a href="?send=22222222-2222-4222-8222-222222222222"')
    // The form is shown (the team asked to write): the sends under way are named above it, and the form is all there.
    const form = show({ waiting: [other] })
    expect(form).toContain('Under way: “EthioTax, waiting” to EthioTax, 80 of 100 sent. <a href="?send=22222222-2222-4222-8222-222222222222"')
    expect(form).toContain('Save the draft')
    expect(show({})).not.toMatch(/[Uu]nder way/)
    // NL7: the send that the screen itself shows is never named under itself.
    const self = show({ running: { id: '22222222-2222-4222-8222-222222222222', platform: 'et', subject: 'EthioTax, waiting', total: 100, sent: 80, failed: 0 }, waiting: [other] })
    expect(self).not.toMatch(/Also under way/)
    // The page: every send under way; the one named in the address first; `write` or an opened draft asks for the form.
    const page = readFileSync('app/roodber8/newsletter/page.tsx', 'utf8')
    expect(page).toContain("const under = issues.filter(issue => issue.state === 'sending')")
    expect(page).toContain("const open = write === '1' || kept ? undefined : under.find(issue => isIssueId(send) && issue.id === send) ?? under[0]")
    expect(page).toContain('const waiting: Waiting[] = under.filter(issue => issue.id !== open?.id)')
    expect(page).toContain("key={isIssueId(draft) ? draft : isIssueId(send) && open?.id === send ? 'send-' + send : write === '1' ? 'write' : 'new'} waiting={waiting}")
    expect(page).toContain("{issue.state === 'sending' && <> · <a href={`?send=${issue.id}`}")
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
    // NL6: when not all fit the 24 hours, the question says how many go now and that the others wait for a press.
    expect(askToSend('S', 127, 'ab', 80)).toBe('Send "S" to 127 confirmed subscribers of AccountingBody?\n\n80 go now; the other 47 when the 24 hours have room again (the send goes on by itself).\n\nAn e-mail that has gone cannot be taken back; the send can be stopped while it runs, with the button "Stop this send".')
    for (const first of [127, 500, null]) expect(askToSend('S', 127, 'ab', first)).not.toContain('go now')
    expect(SITE_NAMES).toEqual({ ab: 'AccountingBody', et: 'EthioTax' })
    expect(STATE_WORDS).toEqual({ draft: 'Draft', tested: 'Tested, not sent', sending: 'Being sent', sent: 'Sent' })
  })
  it('a stopped send is explained by its reason, and only a refused address is offered to be stepped over', () => {
    expect(stopWords('refused', 20, 60)).toBe('The mail service did not take the next address. 20 of 60 have gone. "Go on" tries that address again; "Step over this address" leaves it out. Left alone, it is stepped over by itself within half an hour.')
    expect(stopWords('link', 1, 2)).toContain('The unsubscribe link of the next address could not be made, so nothing was sent to it. 1 of 2 have gone.')
    expect(stopWords('elsewhere', 1, 2)).toBe('This send has moved on outside this window: it is being run from another window, by a colleague or by the timetable, or it was stopped. 1 of 2 have gone. "Open it as it stands now" shows where it is.')
    // NL6: a send that waits for room says what went, what waits, when room begins to return, and that nobody gets it twice.
    expect(stopWords('day', 80, 127, '2027-01-01T06:00:00.000Z')).toBe(`80 of 127 have gone. 47 wait: we send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in any 24 hours (the mail service's free plan). Room begins to return about Fri 1 Jan, 06:00 (London), and the send goes on by itself; nobody gets it twice.`)
    expect(stopWords('day', 1, 2)).toContain('1 of 2 have gone. 1 waits: we send at most')
    expect(stopWords('day', 1, 2, null)).toContain('The send goes on by itself; nobody gets it twice.')
    // A summer's time is London's, not UTC's.
    expect(londonTime('2027-07-01T06:00:00.000Z')).toBe('Thu 1 Jul, 07:00 (London)')
    for (const why of ['link', 'elsewhere', 'day', 'quota', 'month', 'unclear', 'busy', 'key', null] as const) expect(stopWords(why, 1, 2)).not.toContain('Step over')
    // NL7: no clear answer of the mail service: nobody is blamed, and what is safe is said; the service's own day is not our rule of 80.
    expect(stopWords('unclear', 79, 100)).toBe('79 of 100 have gone. The mail service gave no clear answer for the next address, so it may or may not have got the issue. "Go on" tries it again. Within 20 hours of the first try that is safe, because the mail service sends one e-mail only once in 24 hours; later you are asked first.')
    expect(stopWords('unclear', 79, 100)).not.toMatch(/did not take/)
    expect(stopWords('quota', 40, 100, null, 2)).toBe('40 of 100 have gone. 58 wait: the mail service\'s free plan has no e-mail left for today (it counts every e-mail of both sites, not the newsletter alone). It goes on by itself when there is room; nobody gets it twice.')
    expect(stopWords('quota', 40, 100)).not.toMatch(/at most 80|Room begins/)
    // NL8: two noes that say nothing about the address: no step over, and what to do next.
    expect(stopWords('busy', 40, 100)).toBe('40 of 100 have gone. The mail service had too many requests at that moment (both sites\' other e-mails count too), also after two more tries. Nothing went to the next address this time. Press "Go on" in a minute.')
    expect(stopWords('key', 0, 7)).toBe('0 of 7 have gone. The mail service does not accept our key, our sender\'s address or the e-mail as we made it, so nothing more can go. This is a fault on our side and not the next address\'s. Look at Settings, "Is everything connected?", then press "Go on"; if it stays, the site itself needs a mend.')
    const screen = readFileSync('components/roodber8/NewsletterIssue.tsx', 'utf8')
    expect(screen).toContain("{(send.why === 'refused' || send.why === 'unsure') && <button type=\"button\" onClick={() => goOn(true)}")
    // NL6: the mail service's month; an address that may or may not have got it; those stepped over do not wait.
    expect(stopWords('month', 40, 100)).toBe('40 of 100 have gone. 60 wait: the mail service\'s free plan has no e-mail left for this month (it counts every e-mail of both sites). Nothing more can go until its month begins anew or the plan is changed. It goes on by itself then; nobody gets it twice.')
    expect(stopWords('unsure', 79, 100)).toBe('79 of 100 have gone. One address may or may not have got this issue: its e-mail was on its way more than 20 hours ago, and whether it went is not known. "Send to it again" sends it once more (that address may then get the issue twice); "Step over this address" leaves it out (it may then never get it). Every other address is safe either way.')
    expect(stopWords('day', 80, 100, null, 3)).toContain('80 of 100 have gone. 17 wait: we send at most')
    expect(stopWords('day', 99, 100, null, 0)).toContain('1 waits:')
    expect(stopWords('month', 97, 100, null, 3)).toContain('0 wait:')
    // NL8: a send that moved on in another window offers no "Go on" here (two windows on one send), but the way to see it; the
    // step over names the refused subscriber's row, which is never shown.
    expect(screen).toContain("send.why === 'elsewhere'\n                  ? <a href={`?send=${send.id}`}")
    expect(screen).toContain('...(of.who ? { who: of.who } : {}) } : {}),'); expect(screen).toContain("who: d.state === 'stopped' ? d.who ?? null : null })")
    // For the unsure address "Go on" is not offered (it would only ask again): the two choices are.
    expect(screen).toContain("{send.why === 'unsure'\n                  ? <button type=\"button\" onClick={() => goOn(false, true)}")
    expect(screen).toContain("if (again && !window.confirm('Send this issue once more to that one address? If its e-mail did go the first time, it gets the issue twice.')) return")
    expect(screen).toContain("...(once ? { again: true } : {}) })\n      first = false; once = false")
  })
  it('the sentences of the route say what is so', () => {
    expect(ISSUE_WORDS.serverError).not.toContain('nothing was sent')
    expect(ISSUE_WORDS.testNotNoted).toContain('The test e-mail went out, but that could not be noted.')
    expect(ISSUE_WORDS.testChanged).toContain('The words were changed while the test was on its way.')
    expect(ISSUE_WORDS.batchUnsure).not.toMatch(/twice/)
    // NL6: no room now: nothing was sent, and when room begins to return.
    expect(ISSUE_WORDS.noRoom('2027-01-01T06:00:00.000Z')).toBe(`Not sent now. We send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in any 24 hours (the mail service's free plan lets about 100 through for both sites, and their own e-mails need room), and that many have gone. Room begins to return about Fri 1 Jan, 06:00 (London). Nothing was sent.`)
    expect(ISSUE_WORDS.noRoom(null)).toContain('Try again in an hour. Nothing was sent.')
    // The time is London's, in summer too.
    expect(ISSUE_WORDS.noRoom('2027-07-01T06:00:00.000Z')).toContain('Room begins to return about Thu 1 Jul, 07:00 (London).')
    expect(JSON.stringify(ISSUE_WORDS)).not.toMatch(/fits on no day|costs money/)
    expect(ISSUE_WORDS.nobody).toBe('No confirmed subscriber of this site gets this issue, so there is nobody to write to.')
    expect(JSON.stringify(ISSUE_WORDS)).not.toContain('with a recorded confirmation')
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
    expect(page.match(/^import .* from '@\/components\/[^']*NewsletterIssue'$/gm)).toEqual(["import NewsletterIssue, { type Opened, type Running, type Waiting } from '@/components/" + page.split("from '@/components/")[1].split('/')[0] + "/NewsletterIssue'"])
    // nl3: the page counts by the same rule as the send, shows who is left out, and opens only a draft by its id.
    expect(page).toContain("countUnproven(supabase, 'ab'), countUnproven(supabase, 'et'), dayLoad(supabase, new Date()), countPressed(supabase, 'ab'), countPressed(supabase, 'et'), countOnStatement(supabase, 'ab'), countOnStatement(supabase, 'et'),")
    expect(page).toContain('stated={{ ab: abSaid, et: etSaid }}')
    // NL5: the screen's key is the address's draft id, not whether that draft can still be opened: after a send the page is read
    // again, the opened draft is an issue that went, and the screen with its words must stay (the walk found it gone).
    expect(page).toContain("<NewsletterIssue key={isIssueId(draft) ? draft : isIssueId(send) && open?.id === send ? 'send-' + send : write === '1' ? 'write' : 'new'} ")
    expect(page).not.toContain("key={opened?.id ?? 'new'}")
    expect(page).toContain('pressed={{ ab: abBy, et: etBy }}')
    expect(page).toContain('{stateWords(issue)}')
    // The list scrolls sideways inside its own frame on a phone. The frame is the anchor of the words kept for screen readers
    // (the link's hidden name): without it they stand outside the frame and make the whole page wider than the screen.
    expect(page).toContain('<div className="relative rounded-2xl border overflow-x-auto"')
    expect(page).toContain("hash: kept.body_hash")
    expect(page).toContain("isIssueId(draft) ? issues.find(issue => issue.id === draft && (issue.state === 'draft' || issue.state === 'tested'))")
  })
})
