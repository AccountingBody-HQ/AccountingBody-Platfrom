'use client'

// SC-5 (D722, D723, D724): "Review with Claude chat" on the admin Scholarships
// screen. Copies a ready prompt (re-check a batch of listings, or find missing
// scholarships for one destination); the owner pastes it into Claude chat and
// pastes the answer back; each listing becomes a card to approve. Nothing is
// saved until a card is approved, and every save goes through the existing
// admin route, which checks every rule again. No API cost, no device storage.
import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { adminCall } from '@/lib/admin-fetch'
import { BUTTON, C, CARD, FIELD, HEADING, HELP } from '@/components/content-studio/styles'
import { ADMIN_COLORS } from '@/lib/admin-theme'
import { SCHOLARSHIP_REGIONS, isHttpsUrl, type Scholarship, type ScholarshipRegion } from '@/lib/scholarships-rules'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import { attentionReasons, londonDate } from '@/lib/scholarships-attention'
import {
  REVIEW_BATCH, fieldLabel, findMissingPrompt, jsonObjectIn, notAnswered, officialCheck, parseMissing, parseReview, reviewPrompt,
  type MissingCard, type ReviewCard,
} from '@/lib/scholarships-review'
import { OFFICIAL_SOURCES } from '@/lib/scholarships-sources'

type Props = { apiUrl: string; list: Scholarship[]; onChanged: () => void }

/** The batch for a review prompt: published listings, those needing attention first, then the ones checked longest ago. */
export function reviewBatch(list: readonly Scholarship[], region: ScholarshipRegion | '', today: string): Scholarship[] {
  const pool = list.filter(s => s.status === 'published' && (region === '' || s.destinationRegion === region))
  const due = (s: Scholarship) => (attentionReasons(s, today).length > 0 ? 0 : 1)
  return [...pool].sort((a, b) => due(a) - due(b) || (a.lastCheckedAt ?? '').localeCompare(b.lastCheckedAt ?? '') || a.title.localeCompare(b.title, 'en')).slice(0, REVIEW_BATCH)
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return W.review.empty
  if (typeof v === 'boolean') return v ? W.review.yes : W.review.no
  if (Array.isArray(v)) return v.length ? v.join(', ') : W.review.empty
  return String(v)
}
const label = fieldLabel
/** A card's outcome line: saved/added in green, skipped in grey, a refusal from the server boxed in red. */
function Outcome({ text, ok }: { text: string; ok: string }) {
  if (text === ok) return <span className="text-sm" style={C.successText} role="status">{text}</span>
  if (text === W.review.skip) return <span className="text-sm" style={C.muted} role="status">{text}</span>
  return <span className="text-sm px-3 py-1 rounded-lg" style={C.danger} role="alert">{text}</span>
}

export default function ScholarshipsReview({ apiUrl, list, onChanged }: Props) {
  const [region, setRegion] = useState<ScholarshipRegion | ''>('')
  const [findRegion, setFindRegion] = useState<ScholarshipRegion | ''>('')
  const [batch, setBatch] = useState<string[]>([])
  const [pasted, setPasted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [cards, setCards] = useState<ReviewCard[]>([])
  const [missing, setMissing] = useState<MissingCard[]>([])
  const [extra, setExtra] = useState<string[]>([])
  const [done, setDone] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const today = londonDate()

  // SC-5b: a browser may refuse the copy (the page is not in front, or copying is not allowed); say so instead of failing silently.
  async function copy(text: string, message: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      setNote(''); setError(W.review.copyRefused)
      return false
    }
    setNote(message); setError('')
    return true
  }
  async function copyReview() {
    const b = reviewBatch(list, region, today)
    if (b.length === 0) { setNote(''); setError(W.review.nothingToReview); return }
    if (await copy(reviewPrompt(b, today), W.review.copiedReview(b.length))) setBatch(b.map(s => s.slug))
  }
  /** SC-5b: an address Claude gave is shown as a link only when it is an https page of the listing's own official website; otherwise as plain text. */
  function isOfficialLink(slug: string, url: string): boolean {
    const listing = list.find(s => s.slug === slug)
    return listing !== undefined && officialCheck(listing)(url)
  }
  async function copyFind() {
    if (!findRegion) return
    await copy(findMissingPrompt(findRegion, W.regions[findRegion], list.filter(s => s.destinationRegion === findRegion), OFFICIAL_SOURCES[findRegion], today), W.review.copiedFind)
  }

  function check() {
    setNote(''); setError(''); setCards([]); setMissing([]); setExtra([]); setDone({})
    const obj = jsonObjectIn(pasted)
    const why = { 'too-long': W.review.tooLong, 'no-json': W.review.noJson, 'wrong-shape': W.review.wrongShape }
    if (obj && Array.isArray(obj.missing)) {
      const r = parseMissing(pasted, list)
      if (!r.ok) { setError(why[r.reason]); return }
      setMissing(r.cards)
      return
    }
    const r = parseReview(pasted, list, today)
    if (!r.ok) { setError(why[r.reason]); return }
    setCards(r.cards)
    const titles = notAnswered(batch, r.cards).map(slug => list.find(s => s.slug === slug)?.title ?? slug)
    setExtra([...(r.unknown.length ? [W.review.unknown(r.unknown.join(', '))] : []), ...(titles.length ? [W.review.notAnswered(titles.join(', '))] : [])])
  }

  async function patch(body: Record<string, unknown>): Promise<string | null> {
    const res = await adminCall(apiUrl, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) return null
    const b = await res.json().catch(() => ({}))
    return [b.error, ...(b.problems ?? [])].filter(Boolean).join(' ') || W.saveFailed
  }
  async function act(c: ReviewCard, kind: 'approve' | 'archive') {
    setBusy(true)
    const fail = kind === 'archive' ? await patch({ id: c.id, status: 'archived' }) : await patch({ id: c.id, input: c.next, checked: true })
    setBusy(false)
    setDone(d => ({ ...d, [c.slug]: fail ?? W.review.done }))
    if (!fail) onChanged()
  }
  async function approveAll() {
    if (!window.confirm(W.review.approveAllAsk(ready))) return
    for (const c of cards.filter(x => approvable(x) && !done[x.slug])) await act(c, 'approve')
  }
  async function add(m: MissingCard) {
    setBusy(true)
    const res = await adminCall(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: m.draft }) })
    const b = await res.json().catch(() => ({}))
    let fail: string | null = res.ok ? null : [b.error, ...(b.problems ?? [])].filter(Boolean).join(' ') || W.saveFailed
    if (!fail && b.scholarship?.id) fail = await patch({ id: b.scholarship.id, status: 'pending_review' })
    setBusy(false)
    setDone(d => ({ ...d, [`new:${m.draft.slug}`]: fail ?? W.review.added }))
    if (!fail) onChanged()
  }

  const approvable = (c: ReviewCard) => c.refused.length === 0 && (c.verdict === 'changed' || c.verdict === 'unchanged')
  const ready = cards.filter(c => approvable(c) && !done[c.slug]).length

  return (
    <section className={CARD} style={C.card} aria-labelledby="sch-review-heading">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4" style={C.gold} aria-hidden="true" />
        <h2 id="sch-review-heading" className={HEADING}>{W.review.heading}</h2>
      </div>
      <p className={`${HELP} mt-1`} style={C.muted}>{W.review.help}</p>

      <div className="grid sm:grid-cols-2 gap-4 mt-4">
        <div>
          <h3 className="font-sans text-sm font-semibold text-white">{W.review.checkHeading}</h3>
          <p className={`${HELP} mt-1`} style={C.muted}>{W.review.checkHelp(REVIEW_BATCH)}</p>
          <label className="block mt-2">
            <span className="block text-xs font-semibold mb-1" style={C.muted}>{W.review.destination}</span>
            <select className={FIELD} style={C.input} value={region} onChange={ev => setRegion(ev.target.value as ScholarshipRegion | '')}>
              <option value="">{W.review.allDestinations}</option>
              {SCHOLARSHIP_REGIONS.map(r => <option key={r} value={r}>{W.regions[r]}</option>)}
            </select>
          </label>
          <button type="button" className={`${BUTTON} mt-3`} style={C.active} onClick={() => void copyReview()}>{W.review.copyReview}</button>
        </div>
        <div>
          <h3 className="font-sans text-sm font-semibold text-white">{W.review.findHeading}</h3>
          <p className={`${HELP} mt-1`} style={C.muted}>{W.review.findHelp}</p>
          <label className="block mt-2">
            <span className="block text-xs font-semibold mb-1" style={C.muted}>{W.review.destination}</span>
            <select className={FIELD} style={C.input} value={findRegion} onChange={ev => setFindRegion(ev.target.value as ScholarshipRegion | '')}>
              <option value="">{W.review.chooseDestination}</option>
              {SCHOLARSHIP_REGIONS.map(r => <option key={r} value={r}>{W.regions[r]}</option>)}
            </select>
          </label>
          <button type="button" className={`${BUTTON} mt-3`} style={C.idle} disabled={!findRegion} onClick={() => void copyFind()}>{W.review.copyFind}</button>
        </div>
      </div>

      <label className="block mt-4">
        <span className="block text-xs font-semibold mb-1" style={C.muted}>{W.review.paste}</span>
        <textarea className={FIELD} style={C.input} rows={4} value={pasted} onChange={ev => setPasted(ev.target.value)} />
      </label>
      <div className="flex gap-2 flex-wrap mt-2">
        <button type="button" className={BUTTON} style={C.active} disabled={!pasted.trim()} onClick={check}>{W.review.check}</button>
        <button type="button" className={BUTTON} style={C.idle} onClick={() => { setPasted(''); setCards([]); setMissing([]); setExtra([]); setNote(''); setError(''); setDone({}) }}>{W.review.clear}</button>
      </div>
      {note && <p className="text-sm mt-3" style={C.successText} role="status">{note}</p>}
      {error && <p className="text-sm px-4 py-3 rounded-xl mt-3" style={C.warning} role="alert">{error}</p>}
      {extra.map(x => <p key={x} className={`${HELP} mt-2`} style={C.muted}>{x}</p>)}

      {cards.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-3 flex-wrap mb-3">
            <p className={HELP} style={C.muted}>{W.review.approvedNote}</p>
            <span className="flex-1" />
            {ready > 0 && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void approveAll()}>{W.review.approveAll(ready)}</button>}
          </div>
          <ul className="space-y-3">
            {cards.map(c => (
              <li key={c.slug} className="px-4 py-3" style={C.row}>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-white flex-1 min-w-[60%]">{c.title}</p>
                  <span className="ml-auto shrink-0 text-xs px-2 py-0.5 rounded-md" style={c.verdict === 'changed' || c.verdict === 'ended' ? C.warning : C.pill}>{W.review.verdict[c.verdict]}</span>
                </div>
                {c.changes.length > 0 && (
                  <dl className="mt-2 text-xs" aria-label={W.review.change}>
                    {c.changes.map(ch => (
                      <div key={ch.field} className="grid grid-cols-1 sm:grid-cols-[10rem_1fr_1fr] gap-x-3 gap-y-0.5 py-1.5" style={{ borderTop: `1px solid ${ADMIN_COLORS.border}` }}>
                        <dt className="font-semibold text-white">{label(ch.field)}</dt>
                        <dd className="break-words" style={C.muted}><span className="font-semibold">{W.review.before}: </span>{show(ch.before)}</dd>
                        <dd className="break-words text-white"><span className="font-semibold" style={C.gold}>{W.review.after}: </span>{show(ch.after)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {c.evidence.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs font-semibold" style={C.muted}>{W.review.evidence}</p>
                    <ul className="text-xs mt-1 space-y-1">
                      {c.evidence.map(e => <li key={e.url} className="break-words">{isOfficialLink(c.slug, e.url) ? <a href={e.url} target="_blank" rel="noopener noreferrer" style={C.gold}>{e.url}</a> : <span className="text-white">{e.url}</span>}{e.note && <span style={C.muted}> — {e.note}</span>}</li>)}
                    </ul>
                  </div>
                )}
                {c.verdict === 'could_not_open' && <p className={`${HELP} mt-2`} style={C.muted}>{W.review.couldNotOpenHelp}</p>}
                {c.refused.length > 0 && (
                  <div className="text-xs px-3 py-2 rounded-lg mt-2" style={C.warning} role="note">
                    <p className="font-semibold" style={{ color: 'inherit' }}>{W.review.cannotApprove}</p>
                    <ul className="list-disc pl-5 mt-1 space-y-0.5">{c.refused.map(r => <li key={r}>{r}</li>)}</ul>
                  </div>
                )}
                <div className="flex gap-2 flex-wrap mt-3 items-center">
                  {done[c.slug] ? <Outcome text={done[c.slug]} ok={W.review.done} /> : (
                    <>
                      {approvable(c) && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => { if (c.verdict !== 'changed' || window.confirm(W.review.approveAsk(c.title || c.slug))) void act(c, 'approve') }}>{c.verdict === 'changed' ? W.review.approve : W.review.stillCorrect}</button>}
                      {c.verdict === 'ended' && c.refused.length === 0 && <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { if (window.confirm(W.review.archiveAsk)) void act(c, 'archive') }}>{W.review.archive}</button>}
                      <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => setDone(d => ({ ...d, [c.slug]: W.review.skip }))}>{W.review.skip}</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {missing.length > 0 && (
        <div className="mt-4">
          <h3 className="font-sans text-sm font-semibold text-white mb-2">{W.review.newHeading}</h3>
          <ul className="space-y-3">
            {missing.map(m => {
              const key = `new:${m.draft.slug}`
              return (
                <li key={key} className="px-4 py-3" style={C.row}>
                  <p className="text-sm font-semibold text-white">{m.draft.title || m.draft.slug}</p>
                  <p className="text-xs mt-1" style={C.muted}>{[m.draft.provider, m.draft.destinationRegion ? W.regions[m.draft.destinationRegion] : '', m.draft.funding ? W.funding[m.draft.funding] : ''].filter(Boolean).join(' · ')}</p>
                  <p className="text-inherit text-xs mt-1 break-words">{isHttpsUrl(m.draft.officialUrl) ? <a href={m.draft.officialUrl} target="_blank" rel="noopener noreferrer" style={C.gold}>{m.draft.officialUrl}</a> : <span className="text-white">{m.draft.officialUrl}</span>}</p>
                  {m.duplicateOf && <p className="text-xs px-3 py-2 rounded-lg mt-2" style={C.warning}>{W.review.duplicate(m.duplicateOf)}</p>}
                  {m.dropped > 0 && <p className={`${HELP} mt-1`} style={C.muted}>{W.review.sourcesDropped(m.dropped)}</p>}
                  {m.problems.length > 0 && (
                    <div className="text-xs px-3 py-2 rounded-lg mt-2" style={C.warning} role="note">
                      <p className="font-semibold" style={{ color: 'inherit' }}>{W.cannotPublish}</p>
                      <ul className="list-disc pl-5 mt-1 space-y-0.5">{m.problems.map(p => <li key={p}>{p}</li>)}</ul>
                    </div>
                  )}
                  <div className="flex gap-2 flex-wrap mt-3 items-center">
                    {done[key] ? <Outcome text={done[key]} ok={W.review.added} /> : (
                      <>
                        {!m.duplicateOf && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void add(m)}>{W.review.addReady}</button>}
                        <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => setDone(d => ({ ...d, [key]: W.review.skip }))}>{W.review.skip}</button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
