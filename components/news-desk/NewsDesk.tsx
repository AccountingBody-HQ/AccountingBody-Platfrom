'use client'

// The News desk (release D1c): a news item from its sources to the site, and after. All words are in
// lib/news-desk/wording.ts, all rules on the server. State lives in memory only: nothing is stored on the device.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCopy, Plus, Sparkles, Trash2 } from 'lucide-react'
import HtmlRenderer from '@/components/HtmlRenderer'
import { BUTTON, C, CARD, FIELD, HEADING, HELP } from '@/components/content-studio/styles'
import StudioTools from '@/components/content-studio/StudioTools'
import { useAsk } from '@/components/content-studio/useAsk'
import { jsonPost } from '@/components/content-studio/view'
import { adminFetch } from '@/lib/admin-fetch'
import { DESK_WORDING as W } from '@/lib/news-desk/wording'
import { SUBJECT_KEYS } from '@/lib/content-engine/types'

interface SourceForm { kind: 'official' | 'press'; title: string; publisher: string; address: string; passage: string }
interface ItemForm { kind: 'news-brief' | 'news-analysis'; event: string; day: string; audience: string; subject: string; sources: SourceForm[] }
interface Listed { id: string; slug: string; kind: string; status: 'draft' | 'published' | 'withdrawn'; title: string; checked: boolean }
interface Text { at: string; section: string; text: string }
interface Line { text: string; why: keyof typeof W.why; note: string }
interface Item { id: string; slug: string; status: Listed['status']; title: string; summary: string; mark: string; html: string; texts: Text[]; facts: { yes: number; bad: Line[]; look: Line[] } | null; factsFresh: boolean; factsCost: string; warnings: string[] }
interface Judged { problems: string[]; warnings: string[]; ready: boolean; title: string; summary: string; html: string }
type Said = { good: boolean; text: string; problems?: string[] } | null
type Reply = { ok: boolean; body: Record<string, unknown> }

/** The red of the Studio, a step lighter: on a card its own red stands a hair under 4.5 to 1. */
const RED = { ...C.danger, color: '#fca5a5' }
const SOURCE: SourceForm = { kind: 'official', title: '', publisher: '', address: '', passage: '' }
const EMPTY: ItemForm = { kind: 'news-brief', event: '', day: '', audience: W.audienceStart, subject: 'financial-accounting', sources: [SOURCE] }
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const subjectName = (key: string): string => { const t = key.replace(/-/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }
const started = (f: ItemForm): boolean => f.event.trim() !== '' || f.sources.some(s => (s.title + s.publisher + s.address + s.passage).trim() !== '')

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div><label htmlFor={id} className="block text-xs font-semibold text-white mb-1">{label}</label>{children}</div>
}
function Lines({ title, items, style }: { title: string; items: readonly string[]; style: React.CSSProperties }) {
  if (items.length === 0) return null
  return <div className="rounded-xl p-3 mb-3 text-xs" style={style}><div className="font-bold mb-1">{title}</div><ul className="list-disc pl-5 space-y-1">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
}
/** A prompt to copy, with a box to select from when copying is refused. */
function Prompt({ id, text }: { id: string; text: string }) {
  const [state, setState] = useState<'idle' | 'yes' | 'no'>('idle')
  const copy = async () => { try { await navigator.clipboard.writeText(text); setState('yes') } catch { setState('no') } }
  return (
    <div className="mb-4">
      <textarea id={id} readOnly aria-label={W.makePrompt} className={`${FIELD} font-mono mb-2`} rows={6} style={C.input} value={text} />
      <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy()}><ClipboardCopy size={14} />{W.copy}</button>
      <p aria-live="polite" className="text-xs mt-1" style={state === 'no' ? C.warningText : C.successText}>{state === 'yes' ? W.copied : state === 'no' ? W.copyFailed : ''}</p>
    </div>
  )
}

export default function NewsDesk({ apiBase, toolsBase }: { apiBase: string; toolsBase: string }) {
  const [items, setItems] = useState<Listed[] | null>(null)
  const [item, setItem] = useState<Item | null>(null)
  const [writing, setWriting] = useState(false)
  const [form, setForm] = useState<ItemForm>(EMPTY)
  const [prompt, setPrompt] = useState<{ text: string; cost: string } | null>(null)
  const [answer, setAnswer] = useState('')
  const [door, setDoor] = useState<'copy' | 'generate'>('copy')
  const [judged, setJudged] = useState<Judged | null>(null)
  const [edit, setEdit] = useState<{ title: string; summary: string; texts: Record<string, string> } | null>(null)
  const [factsPrompt, setFactsPrompt] = useState('')
  const [factsAnswer, setFactsAnswer] = useState('')
  const [factsDoor, setFactsDoor] = useState<'copy' | 'generate'>('copy')
  const [proposal, setProposal] = useState<Item['facts']>(null)
  const [name, setName] = useState('')
  const [held, setHeld] = useState<'none' | 'held' | ''>('')
  const [interest, setInterest] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said>(null)
  const says = useRef<HTMLDivElement | null>(null)

  const changedWords = edit !== null && item !== null && (edit.title !== item.title || edit.summary !== item.summary || item.texts.some(t => edit.texts[t.at] !== t.text))
  const unsaved = busy || (writing && (started(form) || answer.trim() !== '')) || changedWords || factsAnswer.trim() !== '' || reason.trim() !== ''
  const { orAsk, askLeave, askAct, forget, question } = useAsk(unsaved)
  // What became of a press is said in one place, and the focus goes there when the pressed button went off or away.
  useEffect(() => { if (said && (document.activeElement === document.body || document.activeElement === null)) says.current?.focus() }, [said])

  const call = useCallback(async (body: Record<string, unknown> | null, query = ''): Promise<Reply | null> => {
    try {
      const res = await adminFetch(`${apiBase}${query}`, body ? jsonPost(body) : undefined)
      if (res.signedOut) return null
      return { ok: res.ok, body: (await res.json()) as Record<string, unknown> }
    } catch {
      return { ok: false, body: { error: W.somethingWrong } }
    }
  }, [apiBase])
  const refuse = (r: Reply) => setSaid({ good: false, text: str(r.body.error) || W.somethingWrong, problems: listOf(r.body.problems) })
  const loadList = useCallback(async () => { const r = await call(null); if (r?.ok) setItems(r.body.items as Listed[]); else if (r) setSaid({ good: false, text: str(r.body.error) || W.somethingWrong }) }, [call])
  useEffect(() => { void loadList() }, [loadList])

  const show = (next: Item) => { setItem(next); setEdit({ title: next.title, summary: next.summary, texts: Object.fromEntries(next.texts.map(t => [t.at, t.text])) }); setFactsPrompt(''); setFactsAnswer(''); setFactsDoor('copy'); setProposal(null); setReason('') }
  // A changed word makes the check of the words proposed before it untrue; a pasted or paid answer stays in its box.
  const changeWords = (next: NonNullable<typeof edit>) => { setEdit(next); setProposal(null); setFactsPrompt('') }
  const reload = async (id: string) => { const r = await call(null, `?id=${encodeURIComponent(id)}`); if (r?.ok) show(r.body.item as Item); else if (r) refuse(r) }
  /** One press: nothing else can be pressed while it runs. */
  const press = async (run: () => Promise<void>) => { forget(); setBusy(true); setSaid(null); try { await run() } finally { setBusy(false) } }
  const open = (id: string) => press(async () => { setWriting(false); setHeld(''); setInterest(''); await reload(id) })
  const startNew = () => { forget(); setItem(null); setEdit(null); setWriting(true); setForm(EMPTY); setPrompt(null); setAnswer(''); setJudged(null); setSaid(null); setFactsAnswer(''); setReason('') }
  // A change of the item makes the prompt and the check of the old one untrue; the pasted answer stays in its box.
  const change = (part: Partial<ItemForm>) => { setForm(f => ({ ...f, ...part })); setPrompt(null); setJudged(null) }
  const changeSource = (n: number, part: Partial<SourceForm>) => change({ sources: form.sources.map((s, i) => (i === n ? { ...s, ...part } : s)) })

  const onPrompt = () => press(async () => { const r = await call({ action: 'prompt', item: form }); if (r?.ok) setPrompt({ text: str(r.body.prompt), cost: str(r.body.cost) }); else if (r) refuse(r) })
  const onGenerate = () => press(async () => {
    const r = await call({ action: 'generate', item: form })
    if (!r) return
    if (!r.ok) return refuse(r)
    setAnswer(str(r.body.raw)); setDoor('generate'); setJudged(null)
    if (r.body.cut) return setSaid({ good: false, text: str(r.body.cut) })
    await judge(str(r.body.raw))
  })
  const judge = async (text: string) => { const r = await call({ action: 'check', item: form, answer: text }); if (r?.ok) setJudged(r.body as unknown as Judged); else if (r) refuse(r) }
  const onSave = () => press(async () => {
    const r = await call({ action: 'save', item: form, answer, door })
    if (!r) return
    if (!r.ok) return refuse(r)
    setWriting(false); setForm(EMPTY); setAnswer(''); setPrompt(null); setJudged(null)
    await reload(str(r.body.id)); await loadList(); setSaid({ good: true, text: W.saved })
  })
  /** A write of the open item; afterwards it is read again whole. */
  const write = (body: Record<string, unknown>, done: string) => press(async () => {
    if (!item) return
    const r = await call({ ...body, id: item.id, mark: item.mark })
    if (!r) return
    if (!r.ok) return refuse(r)
    if (body.action === 'remove') { setItem(null); setEdit(null) } else await reload(item.id)
    await loadList(); setSaid({ good: true, text: done, problems: listOf(r.body.warnings) })
  })
  /** On a published item the words in the boxes are checked before they are written; everywhere else the item as it is kept. */
  const ahead = item !== null && item.status === 'published' && changedWords
  const words = () => ({ title: edit?.title ?? '', summary: edit?.summary ?? '', texts: (item?.texts ?? []).map(t => ({ at: t.at, text: edit?.texts[t.at] ?? t.text })) })
  const readProposal = async (answer: string) => { if (!item) return; const r = await call({ action: 'proposed-check', id: item.id, mark: item.mark, ...words(), answer }); if (r?.ok) setProposal(r.body.facts as Item['facts']); else if (r) refuse(r) }
  const onFactsPrompt = () => press(async () => { if (!item) return; const r = await call(ahead ? { action: 'proposed-prompt', id: item.id, mark: item.mark, ...words() } : { action: 'facts-prompt', id: item.id, mark: item.mark }); if (r?.ok) setFactsPrompt(str(r.body.prompt)); else if (r) refuse(r) })
  const onFactsGenerate = () => press(async () => {
    if (!item) return
    const r = await call(ahead ? { action: 'proposed-generate', id: item.id, mark: item.mark, ...words() } : { action: 'facts-generate', id: item.id, mark: item.mark })
    if (!r) return
    if (!r.ok) return refuse(r)
    // The paid answer stands in the box before anything else is tried with it.
    setFactsAnswer(str(r.body.raw)); setFactsDoor('generate'); setProposal(null)
    if (r.body.cut) return setSaid({ good: false, text: str(r.body.cut) })
    if (ahead) return readProposal(str(r.body.raw))
    const kept = await call({ action: 'facts-save', id: item.id, mark: item.mark, answer: str(r.body.raw), door: 'generate' })
    if (!kept) return
    if (!kept.ok) return refuse(kept)
    await reload(item.id); await loadList(); setSaid({ good: true, text: W.factsSaved })
  })
  const clean = item?.facts !== null && item?.facts !== undefined && item.factsFresh && item.facts.bad.length === 0
  const line = (l: Line) => `“${l.text}” — ${W.why[l.why] ?? ''}${l.note ? `. ${l.note}` : ''}`

  return (
    <div>
      <StudioTools base={toolsBase} current="news-desk" unsaved={unsaved} ask={askLeave} />
      <h2 className="text-lg font-bold text-white mb-1">{W.title}</h2>
      <p className={HELP} style={C.muted}>{W.intro}</p>
      {question}
      <div ref={says} id="nd-says" aria-live="polite" tabIndex={-1}>
        {said && (
          <div className="rounded-xl p-3 mb-4 text-xs flex items-start gap-2" style={said.good ? C.success : RED}>
            {said.good ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            <div><div>{said.text}</div>{said.problems && said.problems.length > 0 && <ul className="list-disc pl-5 mt-1 space-y-1">{said.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}</div>
          </div>
        )}
      </div>

      <section className={CARD} style={C.card} aria-labelledby="nd-list">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <h2 id="nd-list" className={HEADING}>{W.listTitle}</h2>
          <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={e => orAsk(startNew, e.currentTarget)}><Plus size={14} />{W.newOne}</button>
        </div>
        {items !== null && items.length === 0 && <p className="text-xs" style={C.muted}>{W.none}</p>}
        <ul className="flex flex-col gap-2">
          {(items ?? []).map(i => (
            <li key={i.id} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
              <span className="flex-1 min-w-[12rem]"><span className="block text-sm font-semibold text-white">{i.title}</span><span className="block text-xs" style={C.muted}>{W.state[i.status]} · {i.checked ? W.checkedYes : W.checkedNo}</span></span>
              <button type="button" className={BUTTON} style={C.idle} disabled={busy} aria-label={`${W.open}: ${i.title}`} onClick={e => orAsk(() => void open(i.id), e.currentTarget)}>{W.open}</button>
            </li>
          ))}
        </ul>
      </section>

      {writing && (
        <>
          <section className={CARD} style={C.card} aria-labelledby="nd-brief">
            <h2 id="nd-brief" className={`${HEADING} mb-1`}>{W.briefTitle}</h2>
            <p className={HELP} style={C.muted}>{W.briefHelp}</p>
            <fieldset disabled={busy} className="flex flex-col gap-4 min-w-0">
              <Field id="nd-kind" label={W.kind}><select id="nd-kind" className={FIELD} style={C.input} value={form.kind} onChange={e => change({ kind: e.target.value as ItemForm['kind'] })}>{Object.entries(W.kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field id="nd-event" label={W.event}><textarea id="nd-event" rows={2} maxLength={400} className={FIELD} style={C.input} value={form.event} onChange={e => change({ event: e.target.value })} /></Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="nd-day" label={W.day}><input id="nd-day" type="date" className={FIELD} style={C.input} value={form.day} onChange={e => change({ day: e.target.value })} /></Field>
                <Field id="nd-subject" label={W.subject}><select id="nd-subject" className={FIELD} style={C.input} value={form.subject} onChange={e => change({ subject: e.target.value })}>{SUBJECT_KEYS.map(k => <option key={k} value={k}>{subjectName(k)}</option>)}</select></Field>
              </div>
              <Field id="nd-audience" label={W.audience}><input id="nd-audience" maxLength={400} className={FIELD} style={C.input} value={form.audience} onChange={e => change({ audience: e.target.value })} /></Field>
              {form.sources.map((s, n) => (
                <fieldset key={n} className="p-4 flex flex-col gap-3 min-w-0" style={C.row}>
                  <legend className="text-xs font-bold px-1" style={C.gold}>{W.sourceN(n + 1)}</legend>
                  <Field id={`nd-s${n}-kind`} label={W.sourceKind}><select id={`nd-s${n}-kind`} className={FIELD} style={C.input} value={s.kind} onChange={e => changeSource(n, { kind: e.target.value as SourceForm['kind'] })}><option value="official">{W.official}</option><option value="press">{W.press}</option></select></Field>
                  <Field id={`nd-s${n}-title`} label={W.sourceTitle}><input id={`nd-s${n}-title`} maxLength={500} className={FIELD} style={C.input} value={s.title} onChange={e => changeSource(n, { title: e.target.value })} /></Field>
                  <Field id={`nd-s${n}-publisher`} label={W.publisher}><input id={`nd-s${n}-publisher`} maxLength={300} className={FIELD} style={C.input} value={s.publisher} onChange={e => changeSource(n, { publisher: e.target.value })} /></Field>
                  <Field id={`nd-s${n}-address`} label={W.address}><input id={`nd-s${n}-address`} inputMode="url" maxLength={2000} className={FIELD} style={C.input} value={s.address} onChange={e => changeSource(n, { address: e.target.value })} /></Field>
                  <Field id={`nd-s${n}-passage`} label={W.passage}><textarea id={`nd-s${n}-passage`} rows={5} maxLength={4000} className={FIELD} style={C.input} value={s.passage} onChange={e => changeSource(n, { passage: e.target.value })} /></Field>
                  {form.sources.length > 1 && <button type="button" className={`${BUTTON} self-start`} style={C.idle} onClick={() => { change({ sources: form.sources.filter((_, i) => i !== n) }); document.getElementById('nd-add')?.focus() }}><Trash2 size={14} />{W.removeSource(n + 1)}</button>}
                </fieldset>
              ))}
              {form.sources.length < 12 && <button id="nd-add" type="button" className={`${BUTTON} self-start`} style={C.idle} onClick={() => change({ sources: [...form.sources, SOURCE] })}><Plus size={14} />{W.addSource}</button>}
            </fieldset>
          </section>
          <section className={CARD} style={C.card} aria-labelledby="nd-text">
            <h2 id="nd-text" className={`${HEADING} mb-1`}>{W.textTitle}</h2>
            <p className={HELP} style={C.muted}>{W.promptHelp}</p>
            <button type="button" className={`${BUTTON} mb-3`} style={C.active} disabled={busy || !started(form)} onClick={() => void onPrompt()}>{W.makePrompt}</button>
            {prompt && (
              <>
                <Prompt id="nd-prompt" text={prompt.text} />
                <p className={HELP} style={C.muted}>{W.generateCost(prompt.cost)}</p>
                <button type="button" className={`${BUTTON} mb-4`} style={C.idle} disabled={busy} onClick={e => { if (answer.trim() === '') void onGenerate(); else askAct(() => void onGenerate(), e.currentTarget, { text: W.replaceAnswer, go: W.generate, stay: W.keep }) }}><Sparkles size={14} />{W.generate}</button>
              </>
            )}
            <Field id="nd-answer" label={W.answer}><textarea id="nd-answer" rows={6} className={`${FIELD} font-mono mb-2`} style={C.input} readOnly={busy} value={answer} onChange={e => { setAnswer(e.target.value); setDoor('copy'); setJudged(null) }} /></Field>
            <button type="button" className={BUTTON} style={C.active} disabled={busy || answer.trim() === ''} onClick={() => void press(() => judge(answer))}>{W.check}</button>
            {judged && (
              <div className="mt-4">
                <Lines title={W.refused} items={judged.problems} style={RED} />
                <Lines title={W.shown} items={judged.warnings} style={C.warning} />
                {judged.ready && (
                  <>
                    <p className="text-xs mb-3" style={C.successText}>{W.ready}</p>
                    <article className="bg-white rounded-xl p-5 mb-4"><h3 className="font-display text-xl text-navy-950">{judged.title}</h3><p className="text-slate-700 text-sm my-2">{judged.summary}</p><HtmlRenderer html={judged.html} /></article>
                    <button type="button" className={BUTTON} style={C.success} disabled={busy} onClick={() => void onSave()}>{W.save}</button>
                  </>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {item && edit && (
        <>
          <section className={CARD} style={C.card} aria-labelledby="nd-item">
            <h2 id="nd-item" className={`${HEADING} mb-3`}>{item.title}</h2>
            <article className="bg-white rounded-xl p-5"><p className="text-slate-700 text-sm mb-3">{item.summary}</p><HtmlRenderer html={item.html} /></article>
          </section>
          {item.status !== 'withdrawn' && (
            <>
              <section className={CARD} style={C.card} aria-labelledby="nd-words">
                <h2 id="nd-words" className={`${HEADING} mb-1`}>{item.status === 'published' ? W.afterTitle : W.editTitle}</h2>
                <p className={HELP} style={C.muted}>{item.status === 'published' ? W.afterHelp : W.editHelp}</p>
                <fieldset disabled={busy} className="flex flex-col gap-3 min-w-0">
                  <Field id="nd-e-title" label={W.editTitleOf}><input id="nd-e-title" maxLength={110} className={FIELD} style={C.input} value={edit.title} onChange={e => changeWords({ ...edit, title: e.target.value })} /></Field>
                  <Field id="nd-e-summary" label={W.editSummary}><textarea id="nd-e-summary" rows={2} maxLength={400} className={FIELD} style={C.input} value={edit.summary} onChange={e => changeWords({ ...edit, summary: e.target.value })} /></Field>
                  {item.texts.map((t, n) => <Field key={t.at} id={`nd-e-${n}`} label={`${subjectName(t.section)}, ${n + 1}`}><textarea id={`nd-e-${n}`} rows={4} maxLength={1200} className={FIELD} style={C.input} value={edit.texts[t.at] ?? ''} onChange={e => changeWords({ ...edit, texts: { ...edit.texts, [t.at]: e.target.value } })} /></Field>)}
                  {item.status === 'published' ? (
                    <>
                      <Field id="nd-reason" label={W.reason}><textarea id="nd-reason" rows={2} maxLength={500} className={FIELD} style={C.input} value={reason} onChange={e => setReason(e.target.value)} /></Field>
                      <Field id="nd-name-c" label={W.signer}><input id="nd-name-c" autoComplete="off" maxLength={120} className={FIELD} style={C.input} value={name} onChange={e => setName(e.target.value)} /></Field>
                      <div className="flex gap-2 flex-wrap">
                        <button type="button" className={BUTTON} style={C.active} disabled={!changedWords || proposal === null || proposal.bad.length > 0} onClick={e => askAct(() => void write({ action: 'correct', ...words(), answer: factsAnswer, door: factsDoor, reason, name }, W.corrected), e.currentTarget, { text: W.correctAsk, go: W.correct, stay: W.notYet, after: 'nd-says' })}>{W.correct}</button>
                        <button type="button" className={BUTTON} style={C.idle} onClick={e => askAct(() => void write({ action: 'withdraw', reason }, W.withdrawn), e.currentTarget, { text: W.withdrawAsk, go: W.withdraw, stay: W.keep, danger: true, after: 'nd-says' })}>{W.withdraw}</button>
                      </div>
                    </>
                  ) : (
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" className={BUTTON} style={C.active} disabled={!changedWords} onClick={() => void write({ action: 'edit', ...words() }, W.edited)}>{W.editSave}</button>
                      <button type="button" className={BUTTON} style={C.idle} onClick={e => askAct(() => void write({ action: 'remove' }, W.removed), e.currentTarget, { text: W.removeAsk, go: W.remove, stay: W.keep, danger: true, after: 'nd-says' })}>{W.remove}</button>
                    </div>
                  )}
                </fieldset>
              </section>
              <section className={CARD} style={C.card} aria-labelledby="nd-facts">
                <h2 id="nd-facts" className={`${HEADING} mb-1`}>{W.factsTitle}</h2>
                <p className={HELP} style={C.muted}>{ahead ? W.proposedHelp : W.factsHelp}</p>
                {ahead && proposal && (
                  <div className="mb-4">
                    <p className="text-xs mb-3 text-white">{W.factsCounts(proposal.yes, proposal.bad.length, proposal.look.length)}</p>
                    {proposal.bad.length === 0 && <p className="text-xs mb-3" style={C.successText}>{W.proposedGood}</p>}
                    <Lines title={W.factsBad} items={proposal.bad.map(line)} style={RED} />
                    <Lines title={W.factsLook} items={proposal.look.map(line)} style={C.warning} />
                  </div>
                )}
                {!ahead && item.facts && (
                  <div className="mb-4">
                    {!item.factsFresh && <div className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{W.factsOld}</div>}
                    <p className="text-xs mb-3 text-white">{W.factsCounts(item.facts.yes, item.facts.bad.length, item.facts.look.length)}</p>
                    <Lines title={W.factsBad} items={item.facts.bad.map(line)} style={RED} />
                    <Lines title={W.factsLook} items={item.facts.look.map(line)} style={C.warning} />
                  </div>
                )}
                <div className="flex gap-2 flex-wrap mb-2">
                  <button type="button" className={BUTTON} style={C.idle} disabled={busy || (changedWords && !ahead)} onClick={() => void onFactsPrompt()}>{W.factsPrompt}</button>
                  {item.factsCost !== '' && <button type="button" className={BUTTON} style={C.idle} disabled={busy || (changedWords && !ahead)} onClick={e => { if (factsAnswer.trim() === '') void onFactsGenerate(); else askAct(() => void onFactsGenerate(), e.currentTarget, { text: W.replaceAnswer, go: W.factsGenerate, stay: W.keep }) }}><Sparkles size={14} />{W.factsGenerate}</button>}
                </div>
                {item.factsCost !== '' && <p className={HELP} style={C.muted}>{W.factsCost(item.factsCost)}</p>}
                {factsPrompt !== '' && <Prompt id="nd-facts-prompt" text={factsPrompt} />}
                <Field id="nd-facts-answer" label={W.factsAnswer}><textarea id="nd-facts-answer" rows={5} className={`${FIELD} font-mono mb-2`} style={C.input} readOnly={busy} value={factsAnswer} onChange={e => { setFactsAnswer(e.target.value); setFactsDoor('copy'); setProposal(null) }} /></Field>
                {ahead
                  ? <button type="button" className={BUTTON} style={C.active} disabled={busy || factsAnswer.trim() === ''} onClick={() => void press(() => readProposal(factsAnswer))}>{W.proposedRead}</button>
                  : <button type="button" className={BUTTON} style={C.active} disabled={busy || changedWords || factsAnswer.trim() === ''} onClick={() => void write({ action: 'facts-save', answer: factsAnswer, door: factsDoor }, W.factsSaved)}>{W.factsSave}</button>}
              </section>
            </>
          )}
          {item.status === 'draft' && (
            <section className={CARD} style={C.card} aria-labelledby="nd-publish">
              <h2 id="nd-publish" className={`${HEADING} mb-3`}>{W.publishTitle}</h2>
              {!clean && <div className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{item.facts && item.factsFresh ? W.needsMending : W.needsCheck}</div>}
              <Lines title={W.shown} items={item.warnings} style={C.warning} />
              <fieldset disabled={busy} className="flex flex-col gap-3 min-w-0">
                <Field id="nd-name" label={W.signer}><input id="nd-name" autoComplete="off" maxLength={120} className={FIELD} style={C.input} value={name} onChange={e => setName(e.target.value)} /></Field>
                <Field id="nd-interest" label={W.interest}><select id="nd-interest" className={FIELD} style={C.input} value={held} onChange={e => setHeld(e.target.value as typeof held)}><option value="">…</option><option value="none">{W.interestNone}</option><option value="held">{W.interestHeld}</option></select></Field>
                {held === 'held' && <Field id="nd-interest-text" label={W.interestText}><input id="nd-interest-text" maxLength={400} className={FIELD} style={C.input} value={interest} onChange={e => setInterest(e.target.value)} /></Field>}
                <button type="button" className={`${BUTTON} self-start`} style={C.success} disabled={!clean || changedWords || name.trim().length < 2 || held === '' || (held === 'held' && interest.trim().length < 2)}
                  onClick={e => askAct(() => void write({ action: 'publish', name, interest: held === 'none' ? 'none' : interest }, W.published), e.currentTarget, { text: W.publishAsk(name.trim()), go: W.publish, stay: W.notYet, after: 'nd-says' })}>{W.publish}</button>
              </fieldset>
            </section>
          )}
        </>
      )}
    </div>
  )
}
