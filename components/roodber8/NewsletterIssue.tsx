'use client'
// W2-1 (D354): writing one issue of the newsletter, testing it and sending it. Every step is the route's; this screen keeps the
// words, asks before anything goes out to subscribers, and says after each step what happened.
import { useRef, useState } from 'react'
import { adminCall } from '@/lib/admin-fetch'
import { ISSUE_DAY_ALLOWANCE, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, SITE_NAMES, issueParts } from '@/lib/newsletter-words'

type Site = keyof typeof SITE_NAMES
export type Running = { id: string; platform: Site; subject: string; total: number; sent: number; failed: number }
/** A draft that the team opens again from the list. */
export type Opened = { id: string; platform: Site; subject: string; text: string; tested: boolean; hash: string }
type Why = 'refused' | 'link' | 'elsewhere' | 'day' | null

/** What the screen says when a send stopped, by the reason. Only a refused address can be stepped over. */
export const stopWords = (why: Why, sent: number, total: number): string => {
  const far = `${sent.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} have gone.`
  if (why === 'refused') return `The mail service did not take the next address. ${far} "Go on" tries that address again; "Step over this address" leaves it out.`
  if (why === 'link') return `The unsubscribe link of the next address could not be made, so nothing was sent to it. ${far} This is a fault on our side: "Go on" tries again.`
  if (why === 'elsewhere') return `This send has moved on outside this window: it is being run from another window or by a colleague, or it was stopped. ${far} Load the page again to see where it stands.`
  return `The rest does not fit the day. ${far} We send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in 24 hours: press "Go on" when the day has room.`
}

const FIELD = { background: '#111827', border: '1px solid #1f2937', color: '#ffffff' } as const
const ROUTE = '/api/roodber8/newsletter'

export const askToSend = (subject: string, total: number, site: Site): string =>
  `Send "${subject}" to ${total.toLocaleString('en-GB')} confirmed ${total === 1 ? 'subscriber' : 'subscribers'} of ${SITE_NAMES[site]}?\n\nAn e-mail that has gone cannot be taken back; the send can be stopped while it runs, with the button "Stop this send".`

export default function NewsletterIssue({ confirmed, pressed, unproven, sentToday, running, opened }: { confirmed: Record<Site, number | null>; pressed: Record<Site, number | null>; unproven: Record<Site, number | null>; sentToday: number | null; running: Running | null; opened: Opened | null }) {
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
  const [send, setSend] = useState<(Running & { state: 'more' | 'stopped' | 'done'; why: Why }) | null>(running ? { ...running, state: 'stopped', why: null } : null)
  const working = useRef(false)
  // NL4: the team pressed "Stop this send" while batches run; the loop of batches ends at its next answer.
  const stopAsked = useRef(false)
  const stopping = useRef(false)
  const [halting, setHalting] = useState(false)

  const post = (body: Record<string, unknown>) => adminCall(ROUTE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const changed = () => { setTested(false); setSaid(null) }
  const total = confirmed[site]
  const room = sentToday === null || total === null ? null : total > 0 && total + sentToday <= ISSUE_DAY_ALLOWANCE

  /** One step at a time: a second press while a step runs does nothing. */
  async function step(work: () => Promise<void>) {
    if (working.current) return
    working.current = true; setBusy(true)
    try { await work() } finally { working.current = false; setBusy(false) }
  }

  /** Keeps the words and gives the issue's id; null when they were not kept (the reason is on the screen). */
  async function keep(): Promise<string | null> {
    const res = await post({ action: 'save', id, platform: site, subject, text })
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

  const save = () => step(async () => { if (await keep()) { setTested(false); setSaid({ words: 'The words are kept as a draft. Nothing was sent.', bad: false }) } })

  const test = () => step(async () => {
    const kept = await keep()
    if (!kept) return
    const res = await post({ action: 'test', id: kept })
    setTested(res.ok)
    setSaid(res.ok ? { words: 'A test of exactly these words went to the team\'s address. Read it there, then send.', bad: false } : { words: res.error ?? 'The test did not go out.', bad: true })
  })

  /** The batches of a send, one after the other, until it is done or one stops. */
  async function batches(of: Running, skip: boolean) {
    let now: Running = of, first = skip
    for (;;) {
      const res = await post({ action: 'batch', id: now.id, skip: first, ...(first ? { at: now.sent + now.failed } : {}) })
      first = false
      // The team stopped the send while this batch ran: the stop's own step says what went out.
      if (stopAsked.current) return
      if (!res.ok) { setSend({ ...now, state: 'stopped', why: null }); setSaid({ words: res.error ?? 'This step did not end.', bad: true }); return }
      const d = (await res.json()) as { state: 'more' | 'stopped' | 'done'; why: Why; sent: number; failed: number }
      now = { ...now, sent: d.sent, failed: d.failed }
      setSend({ ...now, state: d.state, why: d.state === 'stopped' ? d.why : null })
      if (d.state === 'done') { fresh(); setSaid({ words: `Sent. ${d.sent.toLocaleString('en-GB')} e-mails went out${d.failed ? `; ${d.failed} ${d.failed === 1 ? 'address was' : 'addresses were'} stepped over` : ''}.`, bad: false }); return }
      if (d.state === 'stopped') { setSaid({ words: stopWords(d.why, d.sent, now.total), bad: true }); return }
    }
  }

  /** After a send has ended, the form is a new issue: the id of the one that went is not kept. */
  const fresh = () => { setId(null); setHash(null); setTested(false); setSubject(''); setText('') }

  const start = () => step(async () => {
    if (!id || !hash || !tested || total === null || !window.confirm(askToSend(subject.trim(), total, site))) return
    stopAsked.current = false
    const res = await post({ action: 'start', id, seen: hash })
    if (!res.ok) { setSaid({ words: res.error ?? 'The sending did not begin.', bad: true }); return }
    const begun: Running = { id, platform: site, subject: subject.trim(), total: Number(((await res.json()) as { total?: unknown }).total ?? total), sent: 0, failed: 0 }
    setSend({ ...begun, state: 'more', why: null }); setSaid(null)
    await batches(begun, false)
  })

  const goOn = (skip: boolean) => step(async () => {
    if (!send || (skip && !window.confirm('Leave this one address out of this issue? The others still get it.'))) return
    stopAsked.current = false
    setSaid(null)
    await batches(send, skip)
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
      if (!res.ok) { stopAsked.current = false; setSaid({ words: res.error ?? 'The send was not stopped.', bad: true }); return }
      let d = (await res.json()) as { sent: number; total: number }
      // A batch of this window may still be on its last e-mail: wait for it, then read the numbers as they stand.
      for (let i = 0; i < 200 && working.current; i++) await new Promise<void>(done => setTimeout(done, 100))
      const again = await post({ action: 'stop', id: send.id })
      if (again.ok) d = (await again.json()) as { sent: number; total: number }
      setSend({ ...send, sent: d.sent, state: 'done', why: null }); fresh()
      setSaid({ words: `Stopped. ${d.sent.toLocaleString('en-GB')} of ${d.total.toLocaleString('en-GB')} e-mails went out; no more will.`, bad: false })
    } finally { stopping.current = false; setHalting(false) }
  }

  const parts = issueParts(text)
  const left = unproven[site]
  const by = pressed[site]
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
                <button type="button" onClick={() => goOn(false)} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#047857', color: '#ffffff' }}>Go on</button>
                {send.why === 'refused' && <button type="button" onClick={() => goOn(true)} className="text-sm font-bold px-4 py-2.5 rounded-xl" style={{ background: '#1f2937', color: '#ffffff' }}>Step over this address</button>}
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
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <label className="text-sm text-white flex flex-col gap-1">Site
              <select aria-label="Site" value={site} onChange={e => { setSite(e.target.value as Site); changed() }} disabled={busy} className="rounded-xl px-3 py-2 text-sm" style={FIELD}>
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
            <p className="text-sm" style={{ color: room === false ? '#f87171' : '#8a98b3' }}>
              {total === null || sentToday === null
                ? 'The number of confirmed subscribers could not be read just now. Load the page again before you send.'
                : `${total.toLocaleString('en-GB')} ${total === 1 ? 'subscriber' : 'subscribers'} of ${SITE_NAMES[site]} with a recorded confirmation${by === null || by === undefined ? '' : ` (${by.toLocaleString('en-GB')} by the button of the confirmation page, ${(total - by).toLocaleString('en-GB')} by the link of the confirmation e-mail, before the button kept its own time)`}.${left ? ` ${left.toLocaleString('en-GB')} more ${left === 1 ? 'address says' : 'addresses say'} "subscribed" with no recorded confirmation and ${left === 1 ? 'is' : 'are'} not written to.` : ''} ${sentToday.toLocaleString('en-GB')} newsletter e-mails are counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day.${room === false && total > ISSUE_DAY_ALLOWANCE ? ' A list of this size fits on no day: it needs a larger plan of the mail service, which costs money. Ask the owner.' : room === false && total > 0 ? ' This issue does not fit today: send it when the day has room.' : ''}`}
            </p>
            <div>
              <button type="button" onClick={addJobs} disabled={busy} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Add this week&apos;s new jobs</button>
            </div>
            <div className="flex gap-3 flex-wrap">
              <button type="button" onClick={save} disabled={busy || !subject.trim() || !text.trim()} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1f2937', color: '#ffffff' }}>Save the draft</button>
              <button type="button" onClick={test} disabled={busy || !subject.trim() || !text.trim()} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#1d4ed8', color: '#ffffff' }}>Send a test to the team</button>
              <button type="button" onClick={start} disabled={busy || !tested || room !== true} className="text-sm font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#047857', color: '#ffffff' }}>Send to the subscribers</button>
            </div>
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
            <p className="text-xs pt-3" style={{ color: '#1e293b', borderTop: '1px solid #e2e8f0' }}>You get this e-mail because you confirmed your subscription. Unsubscribe</p>
          </div>
        </div>
      </section>
    </div>
  )
}
