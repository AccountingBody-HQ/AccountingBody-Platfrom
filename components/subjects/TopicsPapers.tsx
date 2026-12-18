'use client'
// TP-1 (D602-D607): the topics of a subject and the papers of a qualification,
// opened from their row on the admin "Subjects" screen. A paper is a list of
// topics; notes and practice sets carry topics, never papers. Add and edit go
// through the subjects route (?part=topic / ?part=paper) with the server's own
// rules (lib/topics-rules.ts); nothing is deleted and addresses are fixed.
import { useMemo, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, HELP } from '@/components/content-studio/styles'
import {
  TOPIC_LIMITS, checkNewPaper, checkNewTopic, checkPaperEdit, checkTopicEdit, suggestPaperSlug, suggestTopicSlug,
} from '@/lib/topics-rules'
import { TOPICS_WORDING as W } from '@/lib/topics-wording'

export type Topic = { slug: string; subjectSlug: string; name: string; sortOrder: number; shown: boolean; notes: number | null; sets: number | null }
export type Paper = { slug: string; qualificationSlug: string; code: string; name: string; stage: string; sortOrder: number; shown: boolean; topics: string[] }
type SubjectRef = { slug: string; name: string }
type Saved = (message: string) => Promise<void> | void

function orderOf(text: string): number {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : NaN
}

function nextOrder(orders: readonly number[]): number {
  return Math.min(TOPIC_LIMITS.orderMax, (orders.length ? Math.max(...orders) : 0) + 1)
}

/** Sends one add or edit; the refusal text, or '' when saved. */
async function send(apiUrl: string, part: 'topic' | 'paper', method: 'POST' | 'PATCH', payload: unknown): Promise<{ problem: string; body?: Record<string, unknown> }> {
  const res = await adminFetch(`${apiUrl}?part=${part}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => null)
  if (!res || !res.ok) return { problem: res?.signedOut ? '' : res?.error || W.saveFailed }
  return { problem: '', body: await res.json().catch(() => ({})) }
}

type TopicForm = { mode: 'add' | 'edit'; slug: string; slugTouched: boolean; name: string; order: string; shown: boolean }

export function TopicsPanel({ apiUrl, subject, topics, onClose, onSaved }: {
  apiUrl: string; subject: SubjectRef; topics: readonly Topic[]; onClose: () => void; onSaved: Saved
}) {
  const list = topics.filter(t => t.subjectSlug === subject.slug).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  const [form, setForm] = useState<TopicForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  function change(values: Partial<TopicForm>) {
    setProblem('')
    setForm(f => {
      if (!f) return f
      const next = { ...f, ...values }
      if (next.mode === 'add' && !next.slugTouched && values.name !== undefined) next.slug = suggestTopicSlug(next.name)
      return next
    })
  }

  async function save() {
    if (!form || busy) return
    const fields = { name: form.name, sortOrder: orderOf(form.order), shown: form.shown }
    const payload = form.mode === 'add' ? { slug: form.slug.trim(), subjectSlug: subject.slug, ...fields } : { slug: form.slug, ...fields }
    const checked = form.mode === 'add' ? checkNewTopic(payload) : checkTopicEdit(payload)
    if (!checked.ok) {
      setProblem(W.problems[checked.problem])
      return
    }
    setBusy(true)
    const { problem: refused, body } = await send(apiUrl, 'topic', form.mode === 'add' ? 'POST' : 'PATCH', payload)
    setBusy(false)
    if (!body) {
      setProblem(refused)
      return
    }
    const name = (body.topic as { name?: string } | undefined)?.name ?? form.name
    const mode = form.mode
    setForm(null)
    await onSaved(mode === 'add' ? W.topicAdded(name) : W.saved(name))
  }

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-1">
        <h2 className={HEADING}>{W.topicsHeading(subject.name)}</h2>
        <div className="flex items-center gap-2">
          {!form && (
            <button type="button" className={BUTTON} style={C.active}
              onClick={() => { setProblem(''); setForm({ mode: 'add', slug: '', slugTouched: false, name: '', order: String(nextOrder(list.map(t => t.sortOrder))), shown: true }) }}>{W.addTopic}</button>
          )}
          <button type="button" className={BUTTON} style={C.idle} onClick={onClose}>{W.close}</button>
        </div>
      </div>
      <p className={HELP} style={C.muted}>{W.topicsHelp}</p>

      {form && (
        <div className="px-4 py-4 mb-4" style={C.row}>
          <h3 className={`${HEADING} mb-4`}>{form.mode === 'add' ? W.addTopicHeading(subject.name) : W.editTopicHeading(list.find(t => t.slug === form.slug)?.name ?? form.name)}</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label htmlFor="topic-name" className={`${HEADING} block mb-1`}>{W.topicName}</label>
              <input id="topic-name" className={FIELD} style={C.input} value={form.name} maxLength={TOPIC_LIMITS.name + 20} onChange={e => change({ name: e.target.value })} />
              <p className="text-xs mt-1" style={C.muted}>{W.topicNameHelp}</p>
            </div>
            <div>
              <label htmlFor="topic-address" className={`${HEADING} block mb-1`}>{W.topicAddress}</label>
              <input id="topic-address" className={`${FIELD} font-mono`} style={C.input} value={form.slug} maxLength={TOPIC_LIMITS.topicSlug}
                readOnly={form.mode === 'edit'} aria-readonly={form.mode === 'edit' ? 'true' : undefined}
                onChange={e => change({ slug: e.target.value.toLowerCase(), slugTouched: true })} />
              <p className="text-xs mt-1" style={C.muted}>{W.topicAddressHelp}</p>
            </div>
            <div>
              <label htmlFor="topic-order" className={`${HEADING} block mb-1`}>{W.topicOrder}</label>
              <input id="topic-order" className={FIELD} style={C.input} inputMode="numeric" value={form.order} maxLength={3} onChange={e => change({ order: e.target.value })} />
              <p className="text-xs mt-1" style={C.muted}>{W.topicOrderHelp}</p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-white mb-1">
            <input type="checkbox" className={FOCUS} checked={form.shown} onChange={e => change({ shown: e.target.checked })} /> {W.shownTopic}
          </label>
          <p className="text-xs mb-4" style={C.muted}>{W.topicShownHelp}</p>
          {problem && <p className="text-sm mb-4 px-3 py-2 rounded-xl" role="alert" style={C.danger}>{problem}</p>}
          <div className="flex items-center gap-2">
            <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void save()}>{busy ? W.saving : W.save}</button>
            <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { setForm(null); setProblem('') }}>{W.cancel}</button>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <p className="text-sm" style={C.muted}>{W.noTopics}</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {list.map(t => (
            <li key={t.slug} className="flex items-center gap-3 px-4 py-2.5" style={C.row}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">{t.name}</p>
                {t.notes !== null && t.sets !== null && <p className="text-xs mt-0.5" style={C.muted}>{W.topicUsage(t.notes, t.sets)}</p>}
              </div>
              <span className="text-xs" style={t.shown ? C.successText : C.muted}>{t.shown ? W.shown : W.hiddenUntil}</span>
              <button type="button" className={BUTTON} style={C.idle} disabled={busy}
                onClick={() => { setProblem(''); setForm({ mode: 'edit', slug: t.slug, slugTouched: true, name: t.name, order: String(t.sortOrder), shown: t.shown }) }}>{W.edit}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type PaperForm = { mode: 'add' | 'edit'; slug: string; code: string; name: string; stage: string; order: string; shown: boolean; topics: string[] }

export function PapersPanel({ apiUrl, qualification, pathway, papers, topics, subjects, onClose, onSaved, startEditing }: {
  apiUrl: string; qualification: SubjectRef; pathway: readonly string[]; papers: readonly Paper[]; topics: readonly Topic[]; subjects: readonly SubjectRef[]
  onClose: () => void; onSaved: Saved; startEditing?: string
}) {
  const list = papers.filter(p => p.qualificationSlug === qualification.slug).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  const stages = Array.from(new Set([...pathway, ...list.map(p => p.stage)]))
  const formOf = (p: Paper): PaperForm => ({ mode: 'edit', slug: p.slug, code: p.code, name: p.name, stage: p.stage, order: String(p.sortOrder), shown: p.shown, topics: [...p.topics] })
  const start = list.find(p => p.slug === startEditing)
  const [editing, setEditing] = useState<PaperForm | null>(start ? formOf(start) : null)
  const [find, setFind] = useState('')
  const [showHidden, setShowHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const name = (slug: string) => topics.find(t => t.slug === slug)?.name ?? slug
  // Subjects that already hold a chosen topic come first, so the ticked boxes are in view.
  const chosen = useMemo(() => editing?.topics ?? [], [editing])
  const groups = useMemo(() => subjects
    .map(s => ({ s, items: topics.filter(t => t.subjectSlug === s.slug && (t.shown || chosen.includes(t.slug)) && t.name.toLowerCase().includes(find.trim().toLowerCase())) }))
    .filter(g => g.items.length)
    .sort((a, b) => Number(b.items.some(t => chosen.includes(t.slug))) - Number(a.items.some(t => chosen.includes(t.slug)))), [subjects, topics, find, chosen])
  // An add's address follows its code (or its name): fixed once saved.
  const addSlug = editing?.mode === 'add' ? suggestPaperSlug(qualification.slug, editing.code.trim().toUpperCase(), editing.name) : ''

  function change(values: Partial<PaperForm>) {
    setProblem('')
    setEditing(f => (f ? { ...f, ...values } : f))
  }

  function toggle(slug: string) {
    if (!editing) return
    change({ topics: editing.topics.includes(slug) ? editing.topics.filter(t => t !== slug) : [...editing.topics, slug] })
  }

  async function save() {
    if (!editing || busy) return
    const fields = { code: editing.code, name: editing.name, stage: editing.stage, sortOrder: orderOf(editing.order), shown: editing.shown, topics: editing.topics }
    const payload = editing.mode === 'add' ? { slug: addSlug, qualificationSlug: qualification.slug, ...fields } : { slug: editing.slug, ...fields }
    const checked = editing.mode === 'add' ? checkNewPaper(payload) : checkPaperEdit(payload)
    if (!checked.ok) {
      setProblem(W.problems[checked.problem])
      return
    }
    setBusy(true)
    const { problem: refused, body } = await send(apiUrl, 'paper', editing.mode === 'add' ? 'POST' : 'PATCH', payload)
    setBusy(false)
    if (!body) {
      setProblem(refused)
      return
    }
    const saved = (body.paper as { code?: string; name?: string } | undefined) ?? editing
    const label = saved.code ? `${saved.code} ${saved.name}` : saved.name ?? editing.name
    setEditing(null)
    setFind('')
    await onSaved(W.saved(label))
  }

  const row = (p: Paper, hidden: boolean) => (
    <li key={p.slug} className={`flex items-center gap-3 flex-wrap px-4 py-2.5${hidden ? ' opacity-80' : ''}`} style={C.row}>
      {p.code && <span className="text-xs font-mono w-12 text-center py-0.5 shrink-0" style={C.pill}>{p.code}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">{p.name}</p>
        {hidden ? (
          <p className="text-xs mt-0.5" style={C.muted}>{p.stage} · {p.topics.length ? W.topicsChosen(p.topics.length) : W.noTopics}</p>
        ) : (
          <p className="text-xs mt-0.5 truncate" style={C.muted}>{p.topics.length ? `${W.topicsChosen(p.topics.length)}: ${p.topics.slice(0, 4).map(name).join(', ')}${p.topics.length > 4 ? '…' : ''}` : W.noTopics}</p>
        )}
      </div>
      <span className="text-xs" style={p.shown ? C.successText : C.muted}>{p.shown ? W.shown : W.hiddenUntil}</span>
      <button type="button" className={BUTTON} style={C.idle} onClick={() => { setProblem(''); setFind(''); setEditing(formOf(p)) }}>{W.edit}</button>
    </li>
  )

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-1">
        <h2 className={HEADING}>{W.papersHeading(qualification.name)}</h2>
        <div className="flex items-center gap-2">
          {!editing && (
            <button type="button" className={BUTTON} style={C.active}
              onClick={() => { setProblem(''); setFind(''); setEditing({ mode: 'add', slug: '', code: '', name: '', stage: stages[0] ?? '', order: String(nextOrder(list.map(p => p.sortOrder))), shown: true, topics: [] }) }}>{W.addPaper}</button>
          )}
          <button type="button" className={BUTTON} style={C.idle} onClick={onClose}>{W.close}</button>
        </div>
      </div>
      <p className={HELP} style={C.muted}>{W.papersHelp}</p>

      {editing ? (
        <div className="px-4 py-4" style={C.row}>
          <h3 className={`${HEADING} mb-4`}>{editing.mode === 'add' ? W.addPaperHeading(qualification.name) : W.editPaper(list.find(p => p.slug === editing.slug)?.code ? `${list.find(p => p.slug === editing.slug)?.code} ${list.find(p => p.slug === editing.slug)?.name}` : list.find(p => p.slug === editing.slug)?.name ?? editing.name)}</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label htmlFor="paper-code" className={`${HEADING} block mb-1`}>{W.paperCode}</label>
              <input id="paper-code" className={`${FIELD} font-mono`} style={C.input} value={editing.code} maxLength={8} onChange={e => change({ code: e.target.value.toUpperCase() })} />
              <p className="text-xs mt-1" style={C.muted}>{W.paperCodeHelp}</p>
            </div>
            <div>
              <label htmlFor="paper-name" className={`${HEADING} block mb-1`}>{W.paperName}</label>
              <input id="paper-name" className={FIELD} style={C.input} value={editing.name} maxLength={TOPIC_LIMITS.paperName + 20} onChange={e => change({ name: e.target.value })} />
              {editing.mode === 'add' && <p className="text-xs mt-1 font-mono" style={C.muted}>{W.paperAddressHelp(addSlug)}</p>}
            </div>
            <div>
              <label htmlFor="paper-stage" className={`${HEADING} block mb-1`}>{W.paperStage}</label>
              <select id="paper-stage" className={FIELD} style={C.input} value={editing.stage} onChange={e => change({ stage: e.target.value })}>
                {(stages.includes(editing.stage) ? stages : [editing.stage, ...stages]).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <p className="text-xs mt-1" style={C.muted}>{W.paperStageHelp}</p>
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-3 flex-wrap mb-1">
            <p className={HEADING}>{W.paperTopics}</p>
            <p className="text-xs" style={C.gold}>{W.topicsChosen(editing.topics.length)}</p>
          </div>
          <p className={HELP} style={C.muted}>{W.paperTopicsHelp}</p>
          {chosen.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 mb-3" aria-label={W.topicsChosen(chosen.length)}>
              {chosen.map(slug => (
                <li key={slug}>
                  <button type="button" className={`text-xs px-2.5 py-1 flex items-center gap-1.5 ${FOCUS}`} style={C.pill} aria-label={W.removeTopic(name(slug))} onClick={() => toggle(slug)}>
                    {name(slug)}<span aria-hidden="true" style={C.muted}>×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor="paper-find" className="sr-only">{W.findTopic}</label>
          <input id="paper-find" className={`${FIELD} mb-3`} style={C.input} placeholder={W.findTopic} value={find} onChange={e => setFind(e.target.value)} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 max-h-[420px] overflow-y-auto pr-2 mb-4">
            {groups.map(g => (
              <fieldset key={g.s.slug}>
                <legend className="text-xs font-bold uppercase tracking-wide mb-1.5" style={C.gold}>{g.s.name}</legend>
                {g.items.map(t => (
                  <label key={t.slug} className="flex items-center gap-2 text-sm py-0.5 text-white">
                    <input type="checkbox" className={FOCUS} checked={editing.topics.includes(t.slug)} onChange={() => toggle(t.slug)} /> {t.name}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm text-white mb-4">
            <input type="checkbox" className={FOCUS} checked={editing.shown} onChange={e => change({ shown: e.target.checked })} /> {W.shownPaper}
          </label>
          {problem && <p className="text-sm mb-4 px-3 py-2 rounded-xl" role="alert" style={C.danger}>{problem}</p>}
          <div className="flex items-center gap-2">
            <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void save()}>{busy ? W.saving : W.save}</button>
            <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { setEditing(null); setProblem(''); setFind('') }}>{W.cancel}</button>
          </div>
        </div>
      ) : (
        <>
        {stages.map(stage => {
          const items = list.filter(p => p.stage === stage && p.shown)
          if (!items.length) return null
          return (
            <div key={stage} className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wide mb-2" style={C.gold}>{stage}</p>
              <ul className="flex flex-col gap-2">{items.map(p => row(p, false))}</ul>
            </div>
          )
        })}
        {list.length === 0 && <p className="text-sm" style={C.muted}>{W.noPapers}</p>}
        {list.some(p => !p.shown) && (
          <div className="mt-2">
            <button type="button" className={BUTTON} style={C.idle} aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? W.hideHiddenPapers : W.showHiddenPapers(list.filter(p => !p.shown).length)}
            </button>
            {showHidden && <ul className="flex flex-col gap-2 mt-3">{list.filter(p => !p.shown).map(p => row(p, true))}</ul>}
          </div>
        )}
        </>
      )}
    </div>
  )
}
