// W2-1 (D354): the admin's steps for one issue of the newsletter. The work is in lib/newsletter-send.ts; this file only reads
// the request, asks who is signed in, and puts each outcome into words.
import { NextRequest, NextResponse } from 'next/server'
import { mailDoor } from '@/lib/mail-door'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { ISSUE_WORDS, countConfirmed, isIssueId, planIssue, readIssue, saveIssueDraft, sendIssueBatch, startIssue, stopIssue, testIssue } from '@/lib/newsletter-send'
import { readReturns, type MailList } from '@/lib/newsletter-returns'
import { CAME_WORDS, cameWords } from '@/lib/newsletter-words'
import { readTopics } from '@/lib/newsletter-topics'
import { londonMoment } from '@/lib/london-time'
import { weekJobsBlock } from '@/lib/newsletter-jobs'
import { askIssueDraft, briefNotes, issuePrompt, readDraft, weekMaterial, type ReadDraft, type WeekMaterial } from '@/lib/newsletter-brief'

// A batch (25 e-mails, one after the other, with a pause between) must end inside the route's time.
export const maxDuration = 300

const say = (error: string, status: number) => NextResponse.json({ error }, { status })

/** NL5: an answer that was read goes to the form; one that was not is said in a sentence. Nothing is kept either way. */
function drafted(result: ReadDraft) {
  if (result.ok) return NextResponse.json({ ok: true, subject: result.subject, text: result.text, plainLinks: result.plainLinks })
  const words = { empty: ISSUE_WORDS.draftEmpty, 'no-subject': ISSUE_WORDS.draftNoSubject, 'no-text': ISSUE_WORDS.draftNoText, 'too-long': ISSUE_WORDS.draftTooLong, 'made-with': ISSUE_WORDS.draftMadeWith } as const
  return say(words[result.why], 422)
}
/** What of the week's material was read, for the screen: numbers only, and which source failed. */
const readOf = (m: WeekMaterial) => Object.fromEntries(Object.entries(m).map(([kind, src]) => [kind, src.kind === 'read' ? src.items.length : null]))

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  try {
    const body = await req.json().catch(() => null) as { action?: unknown; id?: unknown; platform?: unknown; subject?: unknown; text?: unknown; topics?: unknown; skip?: unknown; at?: unknown; who?: unknown; again?: unknown; seen?: unknown; begin?: unknown; notes?: unknown; answer?: unknown } | null
    if (!body || typeof body.action !== 'string') return say(ISSUE_WORDS.badRequest, 400)
    const supabase = getServerSupabase('admin')

    if (body.action === 'save') {
      if (body.id !== undefined && body.id !== null && !isIssueId(body.id)) return say(ISSUE_WORDS.badRequest, 400)
      const result = await saveIssueDraft({ supabase, id: isIssueId(body.id) ? body.id : null, platform: body.platform, subject: body.subject, text: body.text, ...(body.topics === undefined ? {} : { topics: body.topics }) })
      if (result.kind === 'saved') return NextResponse.json({ ok: true, id: result.id, hash: result.hash })
      return result.kind === 'bad-words' ? say(ISSUE_WORDS.badWords, 400) : result.kind === 'no-topic' ? say(ISSUE_WORDS.noTopic, 400) : result.kind === 'not-a-draft' ? say(ISSUE_WORDS.notADraft, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    // MK1: how many confirmed subscribers of the site want one of these topics, or never chose. A number only.
    if (body.action === 'count') {
      const topics = readTopics(body.topics)
      if (body.platform !== 'ab' && body.platform !== 'et') return say(ISSUE_WORDS.badRequest, 400)
      if (!topics.ok) return say(ISSUE_WORDS.noTopic, 400)
      const count = await countConfirmed(supabase, body.platform, topics.topics)
      return count === null ? say(ISSUE_WORDS.countFailed, 500) : NextResponse.json({ ok: true, count })
    }

    // W2-2: the week's new jobs of the chosen site, as lines for the text. Nothing is kept and nothing is sent.
    if (body.action === 'jobs') {
      if (body.platform !== 'ab' && body.platform !== 'et') return say(ISSUE_WORDS.badRequest, 400)
      const result = await weekJobsBlock(body.platform)
      if (result.kind === 'block') return NextResponse.json({ ok: true, text: result.text, named: result.named, total: result.total })
      return result.kind === 'none' ? say(ISSUE_WORDS.noJobs, 409) : result.kind === 'unwritable' ? say(ISSUE_WORDS.jobsUnwritable, 409) : say(ISSUE_WORDS.jobsNotRead, 500)
    }

    // NL5: preparing an issue. `prompt`: the prompt to copy into an AI of the team's choice. `paste`: the answer the team got
    // there. `draft`: the same prompt asked of the site's own AI (it costs per use; only a press calls it). All three keep
    // nothing and send nothing; what comes back are words for the form, which still need their test before any send.
    if (body.action === 'prompt' || body.action === 'draft') {
      if (body.platform !== 'ab' && body.platform !== 'et') return say(ISSUE_WORDS.badRequest, 400)
      const material = await weekMaterial(body.platform)
      const prompt = issuePrompt(body.platform, material, briefNotes(body.notes), new Date().toISOString().slice(0, 10))
      if (body.action === 'prompt') return NextResponse.json({ ok: true, prompt, read: readOf(material) })
      const answer = await askIssueDraft(prompt)
      // No key is how this site stands, not a fault of the server: 409. A service that failed or stopped short: 502.
      if (!answer.ok) return say(answer.noKey ? ISSUE_WORDS.aiNoKey : answer.cut ? ISSUE_WORDS.aiCut : ISSUE_WORDS.aiFailed, answer.noKey ? 409 : 502)
      return drafted(readDraft(answer.text))
    }
    if (body.action === 'paste') return drafted(readDraft(body.answer))

    if (!isIssueId(body.id)) return say(ISSUE_WORDS.badRequest, 400)
    const id = body.id

    if (body.action === 'test') {
      const result = await testIssue({ supabase, resend: mailDoor('newsletter'), id, to: process.env.ADMIN_EMAIL || 'info@accountingbody.com' })
      if (result.kind === 'tested') return NextResponse.json({ ok: true })
      // Each answer says what happened to the test e-mail itself: not sent; sent but not noted; sent while the words changed.
      return result.kind === 'send-failed' ? say(ISSUE_WORDS.testNotSent, 502) : result.kind === 'not-a-draft' ? say(ISSUE_WORDS.notADraft, 409) : result.kind === 'changed' ? say(ISSUE_WORDS.testChanged, 409) : say(ISSUE_WORDS.testNotNoted, 500)
    }

    if (body.action === 'start') {
      // NL4: the screen names the words it shows (their fingerprint); other words on record are not sent.
      if (typeof body.seen !== 'string' || !/^[0-9a-f]{32}$/.test(body.seen)) return say(ISSUE_WORDS.badRequest, 400)
      const result = await startIssue({ supabase, id, seen: body.seen })
      if (result.kind === 'started') return NextResponse.json({ ok: true, total: result.total, now: result.now })
      if (result.kind === 'no-room') return say(ISSUE_WORDS.noRoom(result.back), 409)
      return result.kind === 'not-tested' ? say(ISSUE_WORDS.notTested, 409) : result.kind === 'words-moved' ? say(ISSUE_WORDS.wordsMoved, 409) : result.kind === 'nobody' ? say(ISSUE_WORDS.nobody, 409) : result.kind === 'another-running' ? say(ISSUE_WORDS.anotherRunning, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    // MK2: a time for a tested issue (as typed: London), or none any more.
    if (body.action === 'plan') {
      if (typeof body.seen !== 'string' || !/^[0-9a-f]{32}$/.test(body.seen)) return say(ISSUE_WORDS.badRequest, 400)
      const at = body.begin === null ? null : londonMoment(body.begin)
      if (at === null && body.begin !== null) return say(ISSUE_WORDS.badTime, 400)
      const result = await planIssue({ supabase, id, seen: body.seen, at })
      if (result.kind === 'planned') return NextResponse.json({ ok: true, at: result.at })
      if (result.kind === 'taken-back') return NextResponse.json({ ok: true, at: null })
      return result.kind === 'bad-time' ? say(ISSUE_WORDS.badTime, 400) : result.kind === 'not-tested' ? say(ISSUE_WORDS.notTested, 409) : result.kind === 'words-moved' ? say(ISSUE_WORDS.wordsMoved, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    if (body.action === 'batch') {
      const issue = await readIssue(supabase, id)
      if (issue === 'error') return say(ISSUE_WORDS.batchUnsure, 500)
      if (!issue) return say(ISSUE_WORDS.notSending, 409)
      // NL4: a step over names the place the screen saw: how many were done (sent and stepped over) when it asked.
      const skip = body.skip === true
      if (skip && !(typeof body.at === 'number' && Number.isInteger(body.at) && body.at >= 0)) return say(ISSUE_WORDS.badRequest, 400)
      // NL8: and whom: the refused subscriber's row, when the stop named one.
      if (skip && body.who !== undefined && !isIssueId(body.who)) return say(ISSUE_WORDS.badRequest, 400)
      // NL6: `again`: the team chose to send once more to the one address whose e-mail was on its way long ago (the stop `unsure`).
      const result = await sendIssueBatch({ supabase, resend: mailDoor('newsletter'), issue, skipFirst: skip, again: body.again === true, ...(skip ? { skipAt: body.at as number, ...(body.who !== undefined ? { skipWho: body.who as string } : {}) } : {}) })
      if (result.kind === 'not-sending') return say(ISSUE_WORDS.notSending, 409)
      if (result.kind === 'server-error') return say(ISSUE_WORDS.batchUnsure, 500)
      return NextResponse.json({ ok: true, state: result.kind, why: result.kind === 'stopped' ? result.why : null, back: result.kind === 'stopped' ? result.back ?? null : null, who: result.kind === 'stopped' ? result.who ?? null : null, sent: result.sent, failed: result.failed, total: issue.total })
    }

    // PV1: what came of an issue that went out; addresses that bounced or complained leave the list with the same look.
    if (body.action === 'came') {
      const issue = await readIssue(supabase, id)
      if (issue === 'error') return say(ISSUE_WORDS.serverError, 500)
      if (!issue || !issue.started_at) return say(ISSUE_WORDS.badRequest, 400)
      const mail = mailDoor('newsletter')
      const result = await readReturns({ supabase, list: ((page: { limit: number; after?: string }) => mail.emails.list(page)) as MailList, since: new Date(issue.started_at), issue })
      return result.kind === 'read' ? NextResponse.json({ ok: true, words: cameWords(result) }) : say(CAME_WORDS[result.kind], result.kind === 'key' ? 409 : result.kind === 'failed' ? 502 : 500)
    }

    // nl3: the team ends a send that has begun. No further e-mail of it goes out.
    if (body.action === 'stop') {
      const result = await stopIssue({ supabase, id })
      if (result.kind === 'stopped') return NextResponse.json({ ok: true, sent: result.sent, total: result.total })
      return result.kind === 'not-sending' ? say(ISSUE_WORDS.notSending, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    return say(ISSUE_WORDS.badRequest, 400)
  } catch (error) {
    reportServerError('admin newsletter', error, { area: 'admin' })
    return say(ISSUE_WORDS.serverError, 500)
  }
}
