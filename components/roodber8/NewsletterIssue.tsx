'use client'
// W2-1 (D354): writing one issue of the newsletter, testing it and sending it. Every step is the route's; this screen keeps the
// words, asks before anything goes out to subscribers, and says after each step what happened.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminCall } from '@/lib/admin-fetch'
import { ISSUE_DAY_ALLOWANCE, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, SITE_NAMES, issueParts } from '@/lib/newsletter-words'
import { londonField } from '@/lib/london-time'
import { TOPICS, TOPIC_WORDS, topicsSaid, type Topic } from '@/lib/newsletter-topics'

type Site = keyof typeof SITE_NAMES
export type Running = { id: string; platform: Site; subject: string; total: number; sent: number; failed: number; /** FN1: the timetable has left it to a person. */ asks?: boolean; /** SM1: one e-mail was on its way too long ago: whether it went is a question for a person. */ question?: boolean }
/** A draft that the team opens again from the list. */
export type Opened = { id: string; platform: Site; subject: string; text: string; tested: boolean; hash: string; /** MK1: what it covers; empty: everything */ topics?: Topic[] | null; /** MK2: when it begins by itself */ begin?: string | null }
type Why = 'refused' | 'link' | 'elsewhere' | 'day' | 'quota' | 'month' | 'unsure' | 'unclear' | 'busy' | 'key' | null
/** A send that waits or runs, other than the one shown: named with a link to it. */
export type Waiting = { id: string; platform: Site; subject: string; total: number; sent: number }

/** A moment as the team reads it: the day and the time in London. */
export const londonTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' (London)'

/** The reasons for which a send only waits (no fault, nobody blamed): said in the calm colour. */
const WAITS: readonly Why[] = ['day', 'quota', 'month', 'busy']

/** What the screen says when a send stopped, by the reason. Only an address that was refused, or that may have its e-mail already, can be stepped over. */
export const stopWords = (why: Why, sent: number, total: number, back: string | null = null, failed = 0): string => {
  const far = `${sent.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} have gone.`
  if (why === 'refused') return `The mail service did not take the next address. ${far} "Go on" tries that address again; "Step over this address" leaves it out. Left alone, it is stepped over by itself within half an hour.`
  if (why === 'link') return `The unsubscribe link of the next address could not be made, so nothing was sent to it. ${far} This is a fault on our side: "Go on" tries again.`
  if (why === 'elsewhere') return `This send has moved on outside this window: it is being run from another window, by a colleague or by the timetable, or it was stopped. ${far} "Open it as it stands now" shows where it is.`
  // NL6: an e-mail was on its way long ago and its place was never written: nobody knows whether it went. The team decides.
  if (why === 'unsure') return `${far} One address may or may not have got this issue: its e-mail was on its way more than 20 hours ago, and whether it went is not known. "Send to it again" sends it once more (that address may then get the issue twice); "Step over this address" leaves it out (it may then never get it). Every other address is safe either way.`
  // Those stepped over do not wait: they are left out of this issue.
  const open = Math.max(total - sent - failed, 0), wait = open.toLocaleString('en-GB'), waits = `${wait} ${open === 1 ? 'waits' : 'wait'}`
  // NL7: the mail service gave no clear answer (a broken line, a fault on its side). The e-mail may have gone; nobody is blamed.
  if (why === 'unclear') return `${far} The mail service gave no clear answer for the next address, so it may or may not have got the issue. "Go on" tries it again. Within 20 hours of the first try that is safe, because the mail service sends one e-mail only once in 24 hours; later you are asked first.`
  // NL8: neither of these two says anything about the address, so neither offers a step over.
  if (why === 'busy') return `${far} The mail service had too many requests at that moment (both sites' other e-mails count too), also after two more tries. Nothing went to the next address this time. Press "Go on" in a minute.`
  if (why === 'key') return `${far} The mail service does not accept our key, our sender's address or the e-mail as we made it, so nothing more can go. This is a fault on our side and not the next address's. Look at Settings, "Is everything connected?", then press "Go on"; if it stays, the site itself needs a mend.`
  // NL7: the mail service's own count for the DAY (every e-mail of both sites), which is not our rule of 80.
  if (why === 'quota') return `${far} ${waits}: the mail service's free plan has no e-mail left for today (it counts every e-mail of both sites, not the newsletter alone). It goes on by itself when there is room; nobody gets it twice.`
  // NL6: the mail service's own count for the month (every e-mail of both sites, not the newsletter alone) is used up.
  if (why === 'month') return `${far} ${waits}: the mail service's free plan has no e-mail left for this month (it counts every e-mail of both sites). Nothing more can go until its month begins anew or the plan is changed. It goes on by itself then; nobody gets it twice.`
  // NL6: an issue larger than the 24 hours' room goes out over several days. MK2: it goes on by itself (/api/cron/newsletter).
  return `${far} ${waits}: we send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in any 24 hours (the mail service's free plan). ${back ? `Room begins to return about ${londonTime(back)}, and the` : 'The'} send goes on by itself; nobody gets it twice.`
}

const FIELD = { background: '#111827', border: '1px solid #1f2937', color: '#ffffff' } as const
const ROUTE = '/api/roodber8/newsletter'

/** `first`: how many fit the 24 hours' room now, when that is fewer than all. */
export const askToSend = (subject: string, total: number, site: Site, first: number | null = null, topics: Topic[] | null = null): string =>
  `Send "${subject}" to ${total.toLocaleString('en-GB')} confirmed ${total === 1 ? 'subscriber' : 'subscribers'} of ${SITE_NAMES[site]}${topics === null ? '' : ` (who want ${topicsSaid(topics)}, or never chose)`}?${first !== null && first < total ? `\n\n${first.toLocaleString('en-GB')} go now; the other ${(total - first).toLocaleString('en-GB')} when the 24 hours have room again (the send goes on by itself).` : ''}\n\nAn e-mail that has gone cannot be taken back; the send can be stopped while it runs, with the button "Stop this send".`

/** NL5: what the screen says of the week's material that a prompt was made from: numbers only. */
export const readWords = (read: Record<string, number | null>): string =>
  'The prompt holds the site\'s public material: ' + (['jobs', 'articles', 'courses', 'scholarships'] as const).map(kind => (read[kind] === null || read[kind] === undefined ? `${kind} could not be read` : `${read[kind]} ${kind}`)).join(', ') + '.'

export default function NewsletterIssue({ confirmed, pressed, stated, unproven, sentToday, running, opened, waiting = [] }: { waiting?: Waiting[]; confirmed: Record<Site, number | null>; pressed: Record<Site, number | null>; stated: Record<Site, number | null>; unproven: Record<Site, number | null>; sentToday: number | null; running: Running | null; opened: Opened | null }) {
  // NL4: the form is the opened draft's own site, also when a send of the other site was found under way.
  const [site, setSite] = useState<Site>(opened?.platform ?? running?.platform ?? 'ab')
  const [subject, setSubject] = useState(opened?.subject ?? '')
  const [text, setText] = useState(opened?.text ?? '')
  const [id, setId] = useState<string | null>(opened?.id ?? null)
  const [tested, setTested] = useState(opened?.tested ?? false)
  // The fingerprint of the words as they were last kept: the send names it, so that what goes out is what this screen shows.
  const [hash, setHash] = useState<string | null>(opened?.hash ?? null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ words: string; bad: boolean } | null>(null)
  // A send found under way when the page was loaded has no reason on this screen: it offers "Go on" and "Stop", never a step over.
  const [send, setSend] = useState<(Running & { state: 'more' | 'stopped' | 'done'; why: Why; who?: string | null }) | null>(running ? { ...running, state: 'stopped', why: null } : null)
  const working = useRef(false)
  // NL5: after a send has ended or was stopped, the page's numbers and its list are read again (the words on this screen stay).
  const router = useRouter()
  // NL5: preparing an issue.
  const [notes, setNotes] = useState('')
  const [prompt, setPrompt] = useState<{ words: string; read: string } | null>(null)
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState(false)
  // NL4: the team pressed "Stop this send" while batches run; the loop of batches ends at its next answer.
  const stopAsked = useRef(false)
  const stopping = useRef(false)
  const [halting, setHalting] = useState(false)

  // MK1: what the issue covers. Everything ticked is every reader, whose number the page knows; for fewer, the route counts.
  const [ticked, setTicked] = useState<Topic[]>(opened?.topics ?? [...TOPICS])
  const covers = ticked.length === TOPICS.length ? null : TOPICS.filter(topic => ticked.includes(topic))
  const ask = covers === null || covers.length === 0 ? null : `${site} ${covers.join(' ')}`
  const [counted, setCounted] = useState<{ ask: string; n: number | null } | null>(null)
  useEffect(() => {
    if (ask === null) return
    let stale = false
    const [platform, ...topics] = ask.split(' ')
    void adminCall(ROUTE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'count', platform, topics }) })
      .then(async res => { const d = res.ok ? ((await res.json()) as { count?: unknown }) : null; if (!stale) setCounted({ ask, n: typeof d?.count === 'number' ? d.count : null }) })
    return () => { stale = true }
  }, [ask])
  const counting = ask !== null && counted?.ask !== ask

  const post = (body: Record<string, unknown>) => adminCall(ROUTE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  // MK2: the time at which this issue begins by itself, as it is kept; and the one in the field.
  const [begin, setBegin] = useState<string | null>(opened?.begin ?? null)
  const [field, setField] = useState(opened?.begin ? londonField(new Date(opened.begin)) : '')
  const changed = () => { setTested(false); setBegin(null); setSaid(null) }
  const total = covers === null ? confirmed[site] : covers.length === 0 ? 0 : counting ? null : counted?.n ?? null
  // NL6: an issue of any size may begin while the 24 hours have room for one e-mail; what does not fit waits for room.
  const free = sentToday === null ? null : Math.max(ISSUE_DAY_ALLOWANCE - sentToday, 0)
  const room = free === null || total === null ? null : total > 0 && free > 0

  /** One step at a time: a second press while a step runs does nothing. */
  async function step(work: () => Promise<void>) {
    if (working.current) return
    working.current = true; setBusy(true)
    try { await work() } finally { working.current = false; setBusy(false) }
  }

  /** Keeps the words and gives the issue's id; null when they were not kept (the reason is on the screen). */
  async function keep(): Promise<string | null> {
    const res = await post({ action: 'save', id, platform: site, subject, text, topics: ticked })
    if (!res.ok) { setSaid({ words: res.error ?? 'The words were not kept.', bad: true }); return null }
    const d = (await res.json()) as { id?: unknown; hash?: unknown }
    const kept = String(d.id ?? '')
    setId(kept); setHash(typeof d.hash === 'string' ? d.hash : null)
    return kept
  }

  /** W2-2: the week's new jobs of the chosen site are put behind the text, as words the team can change. Nothing is sent. */
  const addJobs = () => step(async () => {
    const res = await post({ action: 'jobs', platform: site })
    if (!res.ok) { setSaid({ words: res.error ?? 'The jobs were not added.', bad: true }); return }
    const d = (await res.json()) as { text: string; named: number; total: number }
    const next = (text.trim() ? text.replace(/\s+$/, '') + '\n\n' : '') + d.text
    if (next.length > ISSUE_TEXT_MOST) { setSaid({ words: 'The jobs do not fit behind this text: it would be longer than an issue may be. Shorten the text first.', bad: true }); return }
    setText(next); setTested(false)
    setSaid({ words: `${d.named} of this week's ${d.total.toLocaleString('en-GB')} new ${d.total === 1 ? 'job was' : 'jobs were'} added behind the text. Read them before you send: they are other people's words.`, bad: false })
  })

  /** NL5: the prompt of this issue, to copy into an AI of the team's choice. Nothing is kept and nothing is sent. */
  const makePrompt = () => step(async () => {
    const res = await post({ action: 'prompt', platform: site, notes })
    if (!res.ok) { setSaid({ words: res.error ?? 'The prompt was not made.', bad: true }); return }
    const d = (await res.json()) as { prompt: string; read: Record<string, number | null> }
    setPrompt({ words: d.prompt, read: readWords(d.read) }); setCopied(false)
    setSaid({ words: 'The prompt is ready below. Copy it into your AI, then paste its answer here. Nothing was sent.', bad: false })
  })
  const copyPrompt = async () => {
    if (!prompt) return
    try { await navigator.clipboard.writeText(prompt.words); setCopied(true) } catch { setSaid({ words: 'The browser did not allow copying. Select the prompt in its box and copy it by hand.', bad: true }) }
  }
  /** An answer that was read fills the form as words to read, change and test. */
  async function fill(res: { ok: boolean; error?: string | null; json: () => Promise<unknown> }, from: string) {
    if (!res.ok) { setSaid({ words: res.error ?? 'Nothing was put into the form.', bad: true }); return }
    const d = (await res.json()) as { subject: string; text: string; plainLinks: number }
    setSubject(d.subject); setText(d.text); setTested(false)
    setSaid({ words: `${from} is in the form as a draft. Read every sentence: it must be true today. Then send a test.${d.plainLinks > 0 ? ` ${d.plainLinks} ${d.plainLinks === 1 ? 'address stands' : 'addresses stand'} inside the words or ${d.plainLinks === 1 ? 'is' : 'are'} not of our sites: ${d.plainLinks === 1 ? 'it' : 'they'} will show as plain words, not as a button.` : ''}`, bad: false })
  }
  const putPasted = () => step(async () => {
    // NL6: words that stand in the form are not replaced without a question (as "Draft it here" asks).
    if ((subject.trim() || text.trim()) && !window.confirm('Replace the words in the form with the pasted answer?')) return
    await fill(await post({ action: 'paste', answer }), 'The pasted answer')
  })
  const draftHere = () => step(async () => {
    if ((subject.trim() || text.trim()) && !window.confirm('Replace the words in the form with a new draft?')) return
    await fill(await post({ action: 'draft', platform: site, notes }), 'The draft')
  })

  const save = () => step(async () => { if (await keep()) { setTested(false); setSaid({ words: 'The words are kept as a draft. Nothing was sent.', bad: false }) } })

  const test = () => step(async () => {
    const kept = await keep()
    if (!kept) return
    const res = await post({ action: 'test', id: kept })
    setTested(res.ok)
    setSaid(res.ok ? { words: 'A test of exactly these words went to the team\'s address. Read it there, then send.', bad: false } : { words: res.error ?? 'The test did not go out.', bad: true })
  })

  /** The batches of a send, one after the other, until it is done or one stops. */
  async function batches(of: Running & { who?: string | null }, skip: boolean, again = false) {
    let now: Running = of, first = skip, once = again
    for (;;) {
      const res = await post({ action: 'batch', id: now.id, skip: first, ...(first ? { at: now.sent + now.failed, ...(of.who ? { who: of.who } : {}) } : {}), ...(once ? { again: true } : {}) })
      first = false; once = false
      // The team stopped the send while this batch ran: the stop's own step says what went out.
      if (stopAsked.current) return
      if (!res.ok) { setSend({ ...now, state: 'stopped', why: null }); setSaid({ words: res.error ?? 'This step did not end.', bad: true }); return }
      const d = (await res.json()) as { state: 'more' | 'stopped' | 'done'; why: Why; back?: string | null; who?: string | null; sent: number; failed: number }
      // SM1: what the page says of the next half hour follows the record: only a send that moved on is carried on by itself, and an open question waits for a person.
      const moved = d.sent + d.failed > now.sent + now.failed
      now = { ...now, sent: d.sent, failed: d.failed, asks: moved ? false : now.asks, question: d.state === 'stopped' && d.why === 'unsure' }
      setSend({ ...now, state: d.state, why: d.state === 'stopped' ? d.why : null, who: d.state === 'stopped' ? d.who ?? null : null })
      if (d.state === 'done') { fresh(); router.refresh(); setSaid({ words: `Sent. ${d.sent.toLocaleString('en-GB')} e-mails went out${d.failed ? `; ${d.failed} ${d.failed === 1 ? 'address was' : 'addresses were'} stepped over` : ''}.`, bad: false }); return }
      // A send that waits for room is no fault: it is said in the calm colour, and the page's numbers are read again.
      if (d.state === 'stopped') { if (WAITS.includes(d.why)) router.refresh(); setSaid({ words: stopWords(d.why, d.sent, now.total, d.back ?? null, d.failed), bad: !WAITS.includes(d.why) }); return }
    }
  }

  /** After a send has ended, the form is a new issue: the id of the one that went is not kept. */
  const fresh = () => { setId(null); setHash(null); setTested(false); setSubject(''); setText(''); setTicked([...TOPICS]); setBegin(null); setField('') }

  const start = () => step(async () => {
    if (!id || !hash || !tested || total === null || !window.confirm(askToSend(subject.trim(), total, site, free, covers))) return
    stopAsked.current = false
    const res = await post({ action: 'start', id, seen: hash })
    if (!res.ok) { setSaid({ words: res.error ?? 'The sending did not begin.', bad: true }); return }
    const begun: Running = { id, platform: site, subject: subject.trim(), total: Number(((await res.json()) as { total?: unknown }).total ?? total), sent: 0, failed: 0 }
    setSend({ ...begun, state: 'more', why: null }); setSaid(null)
    await batches(begun, false)
  })

  /** MK2: sets the time in the field, or takes the kept one back. */
  const plan = (at: string | null) => step(async () => {
    if (!id || !hash || !tested) return
    if (at !== null && !window.confirm(`Send "${subject.trim()}" by itself at ${at.replace('T', ', ')} (London)? Until then it can be taken back. It goes to whoever is on the list at that time.`)) return
    const res = await post({ action: 'plan', id, seen: hash, begin: at })
    if (!res.ok) { setSaid({ words: res.error ?? 'The time was not kept.', bad: true }); return }
    const kept = ((await res.json()) as { at?: string | null }).at ?? null
    setBegin(kept); router.refresh()
    setSaid({ words: kept ? `It will begin by itself about ${londonTime(kept)}. Nothing was sent now.` : 'The time was taken back. Nothing was sent.', bad: false })
  })

  const goOn = (skip: boolean, again = false) => step(async () => {
    if (!send || (skip && !window.confirm('Leave this one address out of this issue? The others still get it.'))) return
    if (again && !window.confirm('Send this issue once more to that one address? If its e-mail did go the first time, it gets the issue twice.')) return
    stopAsked.current = false
    setSaid(null)
    await batches(send, skip, again)
  })

  /**
   * nl3: the team ends a send that has begun. What went out stays out; nobody else gets this issue. NL4: the button also shows
   * while the batches run in this window. Then the stop is asked at once, the running batch ends by itself at its next e-mail,
   * and the numbers are read once more after it, so that an e-mail that was on its way is in them.
   */
  const stop = async () => {
    if (!send || stopping.current || !window.confirm('Stop this send? The addresses that have not got this issue yet will not get it. It cannot be taken up again.')) return
    stopping.current = true; stopAsked.current = true; setHalting(true)
    try {
      const res = await post({ action: 'stop', id: send.id })
      // NL5: the stop did not go through. The batch that ran has ended at the stop's asking, so the send stands still: it is
      // shown as stopped, with Go on and Stop, and the sentence says why.
      if (!res.ok) {
        // The batch that runs is waited for to its real end, however long it takes: only then is it true that nothing runs.
        while (working.current) await new Promise<void>(done => setTimeout(done, 100))
        stopAsked.current = false; setSend(now => (now && now.state !== 'done' ? { ...now, state: 'stopped', why: null } : now))
        setSaid({ words: (res.error ?? 'The send was not stopped.') + ' The send is not running now: press "Go on" or "Stop this send".', bad: true }); return
      }
      let d = (await res.json()) as { sent: number; total: number }
      // A batch of this window may still be on its last e-mail: wait for it, then read the numbers as they stand.
      while (working.current) await new Promise<void>(done => setTimeout(done, 100))
      const again = await post({ action: 'stop', id: send.id })
      if (again.ok) d = (await again.json()) as { sent: number; total: number }
      setSend({ ...send, sent: d.sent, state: 'done', why: null }); fresh(); router.refresh()
      setSaid({ words: `Stopped. ${d.sent.toLocaleString('en-GB')} of ${d.total.toLocaleString('en-GB')} e-mails went out; no more will.`, bad: false })
    } finally { stopping.current = false; setHalting(false) }
  }

  const parts = issueParts(text)
  // NL7: the sends under way OTHER than the one this screen shows (the page may name it too, when it began in this window).
  const others = waiting.filter(w => w.id !== send?.id)
  const left = unproven[site]
  const by = pressed[site], word = stated[site]
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <section aria-labelledby="issue-write" className="rounded-2xl border p-5" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <h2 id="issue-write" className="text-lg font-bold text-white mb-4">Write an issue</h2>
        {send && send.state !== 'done' ? (
          <div>
            <p className="text-sm text-white mb-1">&ldquo;{send.subject}&rdquo; to {SITE_NAMES[send.platform]}</p>
            <p className="text-2xl font-black mb-3" style={{ color: '#C9982A' }} role="status">{send.sent.toLocaleString('en-GB')} of {send.total.toLocaleString('en-GB')} sent</p>
            {send.state === 'stopped' && !busy && !halting && (
              <div className="flex gap-3 flex-wrap">
                {send.why === 'unsure'
                  ? <button type="button" onClick={() => goOn(false, true)} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#047857', color: '#ffffff' }}>Send to it again</button>
                  : send.why === 'elsewhere'
                  ? <a href={`?send=${send.id}`} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#1d4ed8', color: '#ffffff' }}>Open it as it stands now</a>
                  : <button type="button" onClick={() => goOn(false)} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#047857', color: '#ffffff' }}>Go on</button>}
                {(send.why === 'refused' || send.why === 'unsure') && <button type="button" onClick={() => goOn(true)} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#1f2937', color: '#ffffff' }}>Step over this address</button>}
                <button type="button" onClick={stop} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#7f1d1d', color: '#ffffff' }}>Stop this send</button>
              </div>
            )}
            {busy && !halting && (
              <div className="flex gap-3 flex-wrap items-center">
                <p className="text-sm" style={{ color: '#8a98b3' }}>Sending. Keep this page open.</p>
                <button type="button" onClick={stop} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#7f1d1d', color: '#ffffff' }}>Stop this send</button>
              </div>
            )}
            {halting && <p className="text-sm" style={{ color: '#8a98b3' }}>Stopping. Keep this page open.</p>}
            {/* NL6: a send can wait for days. Meanwhile another issue can be written, and every other send has its own link. */}
            {send.state === 'stopped' && !busy && !halting && <p className="text-xs mt-4" style={{ color: '#cbd5e1' }}>{send.question ? <>This send waits for you: one e-mail was on its way when it stopped, and whether it went is not known.{send.why !== 'unsure' && <> &ldquo;Go on&rdquo; asks what to do with that address.</>}</> : send.asks ? <>This send waits for you: the mail service did not take several addresses one after another, or it was left here before sends went on by themselves. &ldquo;Go on&rdquo; tries the next address; &ldquo;Stop this send&rdquo; ends it.</> : <>This send goes on by itself within half an hour, as soon as it can; &ldquo;Go on&rdquo; does it now.</>} <a href="?write=1" className="underline" style={{ color: '#e8b030' }}>Write another issue</a> (one send per site at a time).</p>}
            {others.length > 0 && (
              <ul className="text-xs mt-3 flex flex-col gap-1" style={{ color: '#cbd5e1' }}>
                {others.map(w => <li key={w.id}>Also under way: &ldquo;{w.subject}&rdquo; to {SITE_NAMES[w.platform]}, {w.sent.toLocaleString('en-GB')} of {w.total.toLocaleString('en-GB')} sent. <a href={`?send=${w.id}`} className="underline" style={{ color: '#e8b030' }}>Open this send<span className="sr-only"> ({w.subject})</span></a></li>)}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {others.length > 0 && (
              <ul className="text-xs flex flex-col gap-1" style={{ color: '#cbd5e1' }}>
                {others.map(w => <li key={w.id}>Under way: &ldquo;{w.subject}&rdquo; to {SITE_NAMES[w.platform]}, {w.sent.toLocaleString('en-GB')} of {w.total.toLocaleString('en-GB')} sent. <a href={`?send=${w.id}`} className="underline" style={{ color: '#e8b030' }}>Open this send<span className="sr-only"> ({w.subject})</span></a></li>)}
              </ul>
            )}
            <label className="text-sm text-white flex flex-col gap-1">Site
              <select aria-label="Site" value={site} onChange={e => { setSite(e.target.value as Site); changed(); setPrompt(null); setAnswer(''); setCopied(false) }} disabled={busy} className="rounded-xl px-3 py-2 text-sm" style={FIELD}>
                <option value="ab">AccountingBody</option>
                <option value="et">EthioTax</option>
              </select>
            </label>
            <label className="text-sm text-white flex flex-col gap-1">Subject
              <input value={subject} onChange={e => { setSubject(e.target.value); changed() }} maxLength={ISSUE_SUBJECT_MOST} disabled={busy} className="rounded-xl px-3 py-2 text-sm" style={FIELD} />
            </label>
            <label className="text-sm text-white flex flex-col gap-1">Text
              <textarea value={text} onChange={e => { setText(e.target.value); changed() }} maxLength={ISSUE_TEXT_MOST} rows={14} disabled={busy} aria-describedby="issue-rules" className="rounded-xl px-3 py-2 text-sm" style={FIELD} />
            </label>
            <p id="issue-rules" className="text-xs" style={{ color: '#8a98b3' }}>
              Plain words. An empty line begins a new paragraph. A line that holds only an address of one of our two sites becomes a button. Write what is true today: no promise of a result and no advice to one person. The unsubscribe link is added to every e-mail by itself.
            </p>
            <fieldset className="rounded-xl border p-4 flex flex-col gap-2" style={{ borderColor: '#1f2937' }}>
              <legend className="text-sm font-bold text-white px-1">What this issue covers</legend>
              {TOPICS.map(topic => (
                <label key={topic} className="text-sm text-white flex items-start gap-2">
                  <input type="checkbox" checked={ticked.includes(topic)} disabled={busy} onChange={() => { setTicked(now => (now.includes(topic) ? now.filter(t => t !== topic) : [...now, topic])); changed() }} className="mt-1 h-4 w-4" />
                  <span>{TOPIC_WORDS[topic].name} <span style={{ color: '#8a98b3' }}>({TOPIC_WORDS[topic].more})</span></span>
                </label>
              ))}
              <p className="text-xs" style={{ color: '#8a98b3' }}>Everything ticked: every reader gets it. Otherwise it goes to the readers who want one of the ticked things, and to all who never chose.</p>
            </fieldset>
            <p className="text-sm" role="status" style={{ color: room === false && !counting ? '#f87171' : '#8a98b3' }}>
              {covers?.length === 0 ? 'Tick at least one thing that this issue covers.' : counting ? 'Counting the readers…' : total === null || sentToday === null
                ? 'The number of confirmed subscribers could not be read just now. Load the page again before you send.'
                : `${total.toLocaleString('en-GB')} confirmed ${total === 1 ? 'subscriber' : 'subscribers'} of ${SITE_NAMES[site]}${covers !== null ? ` want ${topicsSaid(covers)}, or never chose` : by === null || by === undefined || word === null || word === undefined ? '' : ` (${by.toLocaleString('en-GB')} by the button of the confirmation page, ${Math.max(total - by - word, 0).toLocaleString('en-GB')} by the confirmation e-mail, ${word.toLocaleString('en-GB')} by the owner's statement of 31 Dec 2026)`}.${covers === null && left ? ` ${left.toLocaleString('en-GB')} more ${left === 1 ? 'address says' : 'addresses say'} "subscribed" with no recorded confirmation and ${left === 1 ? 'is' : 'are'} not written to.` : ''} ${sentToday.toLocaleString('en-GB')} newsletter e-mails are counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day.${total > 0 && free !== null && free <= 0 ? ' The 24 hours are full: nothing can go now.' : total > 0 && free !== null && total > free ? ` This issue will go out over ${Math.ceil((total - free) / ISSUE_DAY_ALLOWANCE) + 1} days: ${free.toLocaleString('en-GB')} now, the rest by itself when room returns.` : ''}`}
            </p>
            <fieldset className="rounded-xl border p-4 flex flex-col gap-3" style={{ borderColor: '#1f2937' }}>
              <legend className="text-sm font-bold text-white px-1">Prepare this issue</legend>
              <p className="text-xs" style={{ color: '#8a98b3' }}>
                A prompt is made from the chosen site&apos;s public material (the week&apos;s new jobs and newest articles, and the site&apos;s courses and open scholarships) and your notes. A prompt belongs to its site: a change of Site clears it. No subscriber and no address is in it. Write no personal data into the notes. Whatever comes back lands in Subject and Text as a draft: read it, change it, and send a test before anything goes out.
              </p>
              <label className="text-sm text-white flex flex-col gap-1">Notes for this issue
                <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={3} disabled={busy} className="rounded-xl px-3 py-2 text-sm" style={FIELD} />
              </label>
              <div className="flex gap-3 flex-wrap">
                <button type="button" onClick={makePrompt} disabled={busy} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Make a prompt to copy</button>
                <button type="button" onClick={draftHere} disabled={busy} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1d4ed8', color: '#ffffff' }}>Draft it here (paid AI service)</button>
              </div>
              {prompt && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs" style={{ color: '#8a98b3' }}>{prompt.read}</p>
                  <label className="text-sm text-white flex flex-col gap-1">The prompt
                    <textarea value={prompt.words} readOnly rows={8} className="rounded-xl px-3 py-2 text-xs" style={FIELD} />
                  </label>
                  <div><button type="button" onClick={copyPrompt} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#1f2937', color: '#ffffff' }}>{copied ? 'Copied' : 'Copy the prompt'}</button></div>
                </div>
              )}
              <label className="text-sm text-white flex flex-col gap-1">The answer of your AI
                <textarea value={answer} onChange={e => setAnswer(e.target.value)} maxLength={40000} rows={4} disabled={busy} placeholder="Subject: …" className="rounded-xl px-3 py-2 text-sm" style={FIELD} />
              </label>
              <div><button type="button" onClick={putPasted} disabled={busy || !answer.trim()} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Put it into the form</button></div>
            </fieldset>
            <div>
              <button type="button" onClick={addJobs} disabled={busy} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Add this week&apos;s new jobs</button>
            </div>
            <div className="flex gap-3 flex-wrap">
              <button type="button" onClick={save} disabled={busy || !subject.trim() || !text.trim()} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Save the draft</button>
              <button type="button" onClick={test} disabled={busy || !subject.trim() || !text.trim()} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1d4ed8', color: '#ffffff' }}>Send a test to the team</button>
              <button type="button" onClick={start} disabled={busy || !tested || room !== true} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#047857', color: '#ffffff' }}>Send to the subscribers</button>
            </div>
 {tested && (
              <fieldset className="rounded-xl border p-4 flex flex-col gap-3" style={{ borderColor: '#1f2937' }}>
                <legend className="text-sm font-bold text-white px-1">Or send it later, by itself</legend>
                {begin ? (
                  <>
                    <p className="text-sm text-white">It begins about {londonTime(begin)}, within a quarter of an hour of that time.</p>
                    <div><button type="button" onClick={() => plan(null)} disabled={busy} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#7f1d1d', color: '#ffffff' }}>Take the time back</button></div>
                  </>
                ) : (
                  <div className="flex gap-3 flex-wrap items-end">
                    <label className="text-sm text-white flex flex-col gap-1">Day and time (London)
                      <input type="datetime-local" value={field} onChange={e => setField(e.target.value)} disabled={busy} className="rounded-xl px-3 py-2 text-sm" style={{ ...FIELD, colorScheme: 'dark' }} />
                    </label>
                    <button type="button" onClick={() => plan(field)} disabled={busy || !field} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Set this time</button>
                  </div>
                )}
              </fieldset>
            )}
            {!tested && <p className="text-xs" style={{ color: '#8a98b3' }}>The send is offered once a test of exactly these words has gone out.</p>}
          </div>
        )}
        <p aria-live="polite" className="text-sm mt-4 min-h-5" style={{ color: said?.bad ? '#f87171' : '#34d399' }}>{said?.words ?? ''}</p>
      </section>

      <section aria-labelledby="issue-preview" className="rounded-2xl border p-5" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <h2 id="issue-preview" className="text-lg font-bold text-white mb-4">How it will read</h2>
        <div className="rounded-xl overflow-hidden" style={{ background: '#ffffff' }}>
          <div className="px-6 py-5" style={{ background: site === 'et' ? '#0f3d2e' : '#0C1A3D' }}>
            <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: '#e8b030' }}>{SITE_NAMES[site]}</p>
            <p className="text-xl font-bold text-white break-words">{subject.trim() || 'The subject'}</p>
          </div>
          <div className="px-6 py-5">
            {parts.length === 0 && <p className="text-sm" style={{ color: '#1e293b' }}>The text.</p>}
            {parts.map((part, i) => part.kind === 'button'
              ? <p key={i} className="mb-4" style={{ color: '#1e293b' }}><span className="inline-block text-sm font-bold px-4 py-2 rounded-lg break-all" style={{ background: '#C9982A', color: '#0a0f2e' }}>Open the page</span> <span className="text-xs break-all" style={{ color: '#1e293b' }}>{part.value}</span></p>
              : <p key={i} className="text-sm mb-4 whitespace-pre-line break-words" style={{ color: '#1e293b' }}>{part.value}</p>)}
            <p className="text-xs pt-3" style={{ color: '#1e293b', borderTop: '1px solid #e2e8f0' }}>You get this e-mail because you subscribed. Choose what we send you or unsubscribe.</p>
          </div>
        </div>
      </section>
    </div>
  )
}
