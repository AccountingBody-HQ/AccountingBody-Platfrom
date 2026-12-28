'use client'

// The record of an introduction on a request's card, and the list of all (IR-1). The rules and every word are in
// lib/introductions.ts; the server decides again. Nothing is sent from here: the two texts are copied by hand.
import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardCopy } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { ADMIN_COLORS } from '@/lib/admin-theme'
import { COMMISSION_MAX, INTRO_WORDS as T, REASON_MAX, consentLineOf, introDay, textForCustomer, textForMember, yearlyDay, yearlyState, type IntroRequest, type IntroductionRow } from '@/lib/introductions'
import { dayLabel, londonDay, recheckDay } from '@/lib/network-verification'

const INPUT = 'w-full rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500', FIELD = { background: ADMIN_COLORS.card, border: '1px solid ' + ADMIN_COLORS.borderLight, color: ADMIN_COLORS.text }
const BUTTON = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
const QUIET = { background: 'transparent', color: ADMIN_COLORS.textMuted, border: '1px solid ' + ADMIN_COLORS.borderLight }, GOLD = { background: '#0C1A3D', color: ADMIN_COLORS.gold, border: '1px solid ' + ADMIN_COLORS.gold }
// The site's own rule colours every paragraph, so a paragraph here says its colour itself.
const GREY = { color: ADMIN_COLORS.textMuted }
const LABEL = 'block text-xs font-semibold mb-1'

/** One step on the server: its answer, or the sentence that says why not. */
async function step(table: string, id: string, action: string, payload: object = {}): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const res = await adminFetch('/api/roodber8/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, table, id, payload }) })
    const body = await res.json().catch(() => null) as Record<string, unknown> | null
    // A sentence of ours comes with 400, 404 or 409; anything else is said in plain words.
    return res.ok && body ? { ok: true, body } : { ok: false, error: res.status < 500 && typeof body?.error === 'string' ? body.error : T.failed }
  } catch {
    return { ok: false, error: T.failed }
  }
}

function CopyButton({ label, of, make }: { label: string; of: string; make: () => string }) {
  const [said, setSaid] = useState('')
  const onCopy = async () => { try { await navigator.clipboard.writeText(make()); setSaid(T.copied) } catch { setSaid(T.copyFailed) } }
  return <span className="inline-flex items-center gap-2 flex-wrap"><button type="button" className={BUTTON} style={QUIET} onClick={() => void onCopy()}><ClipboardCopy size={12} aria-hidden="true" />{label}<span className="sr-only">: {of}</span></button><span role="status" className="text-xs" style={{ color: ADMIN_COLORS.textMuted }}>{said}</span></span>
}

/** One record: who, when, on what terms, and what is still to do. `request` gives the member's text its details; without it, or once the customer withdrew, that text is not offered. */
export function IntroductionItem({ first, request, withdrawn = false }: { first: IntroductionRow; request?: IntroRequest; withdrawn?: boolean }) {
  const [row, setRow] = useState(first), [busy, setBusy] = useState(false), [error, setError] = useState(''), [striking, setStriking] = useState(false), [why, setWhy] = useState(''), [said, setSaid] = useState(''), id = useId(), router = useRouter(), box = useRef<HTMLLIElement>(null)
  // The page renews itself: what the database says now stands here, also when it was changed in the other list or another tab.
  useEffect(() => { setRow(first) }, [first])
  const run = async (action: string, payload?: object) => {
    if (busy) return
    setBusy(true); setError(''); setSaid('')
    const done = await step('introductions', row.id, action, payload)
    // The button that was pressed is gone after a success: the record itself takes the focus, and says so.
    if (done.ok) { setRow(done.body.introduction as IntroductionRow); setStriking(false); setSaid(T.saved); box.current?.focus(); router.refresh() } else setError(done.error)
    setBusy(false)
  }
  const struck = row.struck_at !== null
  return (
    <li ref={box} tabIndex={-1} className="rounded-xl p-3 text-xs focus:outline-none" style={{ background: ADMIN_COLORS.card, border: '1px solid ' + ADMIN_COLORS.borderLight, color: ADMIN_COLORS.textMuted }} data-introduction={struck ? 'struck' : 'stands'}>
      <p className={'font-semibold text-sm break-words' + (struck ? ' line-through' : '')} style={{ color: ADMIN_COLORS.text }}>{T.line(row.member_name, introDay(row.introduced_at))}</p>
      {!request && <p className="break-words" style={GREY}>{row.customer_name} · {row.customer_email} · {row.service_type}</p>}
      <p className="break-words" style={GREY}>{T.commission}: {row.commission}</p>
      <p className="break-words" style={GREY}>{T.accepted} {dayLabel(row.offer_accepted_on)}. {consentLineOf(row)}.</p>
      {struck ? <p style={{ color: ADMIN_COLORS.warning }}>{T.struck(introDay(row.struck_at ?? ''), row.struck_reason ?? '')}</p> : (
        <>
          {withdrawn && <p style={{ color: ADMIN_COLORS.warning }}>{T.withdrawnAfter}</p>}
          <p style={{ color: row.customer_told_on ? ADMIN_COLORS.textMuted : ADMIN_COLORS.warning }}>{row.customer_told_on ? T.told(dayLabel(row.customer_told_on)) : T.notTold}</p>
          <div className="flex items-center gap-2 flex-wrap mt-2">
            {request && !withdrawn && <CopyButton label={T.copyMember} of={`${row.member_name}, ${row.customer_name}`} make={() => textForMember(row, request)} />}
            <CopyButton label={T.copyCustomer} of={`${row.member_name}, ${row.customer_name}`} make={() => textForCustomer(row)} />
            {!row.customer_told_on && <button type="button" className={BUTTON} style={GOLD} disabled={busy} onClick={() => void run('customer_told')}>{T.tell}</button>}
            <button type="button" className={BUTTON} style={QUIET} aria-expanded={striking} onClick={() => setStriking(s => !s)}>{T.strike}</button>
          </div>
          {striking && (
            <div className="mt-2 flex items-end gap-2 flex-wrap">
              <div className="flex-1 min-w-[12rem]"><label htmlFor={`${id}-why`} className={LABEL}>{T.strikeReason}</label><input id={`${id}-why`} value={why} maxLength={REASON_MAX} onChange={e => setWhy(e.target.value)} className={INPUT} style={FIELD} /></div>
              <button type="button" className={BUTTON} style={QUIET} disabled={busy} onClick={() => void run('strike', { reason: why })}>{T.strikeSave}</button>
            </div>
          )}
        </>
      )}
      <p role="status" className="mt-1" style={GREY}>{said}</p>
      {error && <p role="alert" className="mt-2" style={{ color: ADMIN_COLORS.danger }}>{error}</p>}
    </li>
  )
}

export interface IntroChoice { id: string; name: string; stop: string | null }
/** The introductions of one request: withdrawn or not, those made, and the form for the next. */
export function RequestIntroductions({ request, choices, made, formConsent, failed, newest = '' }: { request: IntroRequest & { id: string }; choices: IntroChoice[]; made: IntroductionRow[]; formConsent: boolean; failed: boolean; newest?: string }) {
  const [withdrawn, setWithdrawn] = useState(typeof request.withdrawn_at === 'string' ? request.withdrawn_at : null)
  const [rows, setRows] = useState(made), [open, setOpen] = useState(false), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [member, setMember] = useState(''), [accepted, setAccepted] = useState(''), [kind, setKind] = useState('standard'), [commission, setCommission] = useState(''), [wrote, setWrote] = useState('')
  const id = useId(), router = useRouter(), box = useRef<HTMLDivElement>(null), [said, setSaid] = useState('')
  useEffect(() => { setRows(made) }, [made])
  useEffect(() => { setWithdrawn(typeof request.withdrawn_at === 'string' ? request.withdrawn_at : null) }, [request.withdrawn_at])
  const today = londonDay(), ready = choices.filter(c => c.stop === null), held = choices.filter(c => c.stop !== null)
  const run = async (action: string, payload: object, then: (body: Record<string, unknown>) => void) => {
    if (busy) return
    setBusy(true); setError(''); setSaid('')
    const done = await step('help_requests', request.id, action, payload)
    if (done.ok) { then(done.body); setSaid(T.saved); box.current?.focus(); router.refresh() } else setError(done.error)
    setBusy(false)
  }
  return (
    <div ref={box} tabIndex={-1} className="mt-3 focus:outline-none" data-introductions={request.id}>
      <p className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: ADMIN_COLORS.textDim }}>{T.heading}</p>
      {failed && <p role="alert" className="text-xs mb-2" style={{ color: ADMIN_COLORS.warning }}>{T.readFailed}</p>}
      {withdrawn && <p className="text-xs font-semibold mb-2" style={{ color: ADMIN_COLORS.warning }}>{T.withdrawn(introDay(withdrawn))}</p>}
      {rows.length > 0 && <ul className="flex flex-col gap-2 mb-2">{rows.map(r => <IntroductionItem key={r.id} first={r} request={request} withdrawn={withdrawn !== null} />)}</ul>}
      {newest && <p className="text-xs mb-2" style={{ color: ADMIN_COLORS.warning }}>{newest}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        {withdrawn ? <button type="button" className={BUTTON} style={QUIET} disabled={busy} onClick={() => void run('withdraw_undo', {}, () => setWithdrawn(null))}>{T.undo}</button> : (
          <>
            {!failed && <button type="button" className={BUTTON} style={GOLD} aria-expanded={open} onClick={() => setOpen(o => !o)}>{T.record}</button>}
            {sure ? <span className="inline-flex items-center gap-2 text-xs" style={{ color: ADMIN_COLORS.warning }}>{T.withdrawSure}
              <button type="button" className={BUTTON} style={QUIET} disabled={busy} onClick={() => void run('withdraw', {}, b => { setWithdrawn(String(b.withdrawn_at)); setSure(false); setOpen(false) })}>{T.yes}</button>
              <button type="button" className={BUTTON} style={QUIET} onClick={() => setSure(false)}>{T.no}</button></span>
              : <button type="button" className={BUTTON} style={QUIET} onClick={() => setSure(true)}>{T.withdraw}</button>}
          </>
        )}
      </div>
      {open && !withdrawn && (
        <div className="mt-2 rounded-xl p-3" style={{ border: '1px solid ' + ADMIN_COLORS.borderLight, color: ADMIN_COLORS.textMuted }}>
          <p className="text-xs mb-3" style={GREY}>{T.help}</p>
          {ready.length === 0 && <p className="text-xs mb-2" style={{ color: ADMIN_COLORS.warning }}>{T.noMembers}</p>}
          {held.length > 0 && <ul className="text-xs mb-3 list-disc pl-5">{held.map(c => <li key={c.id}><span className="font-semibold">{c.name}</span>: {c.stop}</li>)}</ul>}
          {ready.length > 0 && (
            <form onSubmit={e => { e.preventDefault(); void run('introduce', { memberId: member, offerAcceptedOn: accepted, commissionKind: kind, commission, ...(formConsent ? {} : { consentInWritingOn: wrote }) }, b => { setRows(r => [b.introduction as IntroductionRow, ...r]); setOpen(false); setMember(''); setAccepted(''); setKind('standard'); setCommission('') }) }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label htmlFor={`${id}-m`} className={LABEL}>{T.member}</label><select id={`${id}-m`} required value={member} onChange={e => setMember(e.target.value)} className={INPUT} style={FIELD}><option value="">{T.choose}</option>{ready.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label htmlFor={`${id}-a`} className={LABEL}>{T.accepted}</label><input id={`${id}-a`} type="date" required max={today} value={accepted} onChange={e => setAccepted(e.target.value)} className={INPUT} style={{ ...FIELD, colorScheme: 'dark' }} /></div>
                <div><label htmlFor={`${id}-k`} className={LABEL}>{T.commission}</label><select id={`${id}-k`} value={kind} onChange={e => setKind(e.target.value)} className={INPUT} style={FIELD}><option value="standard">{T.standard}</option><option value="other">{T.other}</option><option value="none">{T.none}</option></select></div>
                {kind === 'other' && <div><label htmlFor={`${id}-c`} className={LABEL}>{T.otherText}</label><input id={`${id}-c`} required maxLength={COMMISSION_MAX} value={commission} onChange={e => setCommission(e.target.value)} className={INPUT} style={FIELD} /></div>}
                {!formConsent && <div><label htmlFor={`${id}-w`} className={LABEL}>{T.writing}</label><input id={`${id}-w`} type="date" required max={today} value={wrote} onChange={e => setWrote(e.target.value)} className={INPUT} style={{ ...FIELD, colorScheme: 'dark' }} /></div>}
              </div>
              <button type="submit" className={BUTTON + ' mt-3'} style={GOLD} disabled={busy}>{busy ? T.saving : T.save}</button>
            </form>
          )}
        </div>
      )}
      <p role="status" className="text-xs mt-1" style={GREY}>{said}</p>
      {error && <p role="alert" className="text-xs mt-2" style={{ color: ADMIN_COLORS.danger }}>{error}</p>}
    </div>
  )
}

/** An approved member's yearly word, under their verification. */
export function YearlyConfirmation({ id, confirmedAt, first }: { id: string; confirmedAt?: string | null; first?: string | null }) {
  const [on, setOn] = useState(first ?? null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [said, setSaid] = useState('')
  useEffect(() => { setOn(first ?? null) }, [first])
  const row = { confirmed_at: confirmedAt, yearly_confirmed_on: on }, day = yearlyDay(row), state = yearlyState(row, londonDay()), due = day ? recheckDay(day) : null
  const mark = async () => {
    if (busy) return
    setBusy(true); setError('')
    const done = await step('firms_applications', id, 'yearly_confirmed')
    if (done.ok) { setOn(String(done.body.yearly_confirmed_on)); setSaid(T.saved) } else setError(done.error)
    setBusy(false)
  }
  return (
    <div className="pt-3" data-yearly={state}>
      <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: ADMIN_COLORS.textDim }}>{T.yearlyHeading}</p>
      <p className="text-sm" style={{ color: ADMIN_COLORS.text }}>{day ? T.yearlyOn(dayLabel(day)) : T.yearlyNone}</p>
      {due && <p className="text-xs" style={{ color: state === 'due' ? ADMIN_COLORS.warning : ADMIN_COLORS.textMuted }}>{T.yearlyDue(dayLabel(due))}</p>}
      <button type="button" className={BUTTON + ' mt-2'} style={GOLD} disabled={busy} onClick={() => void mark()}>{busy ? T.saving : T.yearlyMark}</button>
      <p role="status" className="text-xs mt-1" style={GREY}>{said}</p>
      {error && <p role="alert" className="text-xs mt-2" style={{ color: ADMIN_COLORS.danger }}>{error}</p>}
    </div>
  )
}
