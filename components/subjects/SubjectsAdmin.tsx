'use client'
// The admin "Subjects" screen (S-1a, D443): the one list of study subjects and
// exam bodies. Add a subject, edit its name, description, type, order, AI
// writing rules, mock exam and shown; the address is fixed once saved; nothing
// is deleted. Every text is in lib/subjects-wording.ts; the rules are the
// server's own (lib/subjects-rules.ts).
import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { ADMIN_COLORS } from '@/lib/admin-theme'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, HELP } from '@/components/content-studio/styles'
import {
  BADGE_COLOURS, MARKETS, SUBJECT_LIMITS, checkNewSubject, checkSubjectEdit, hasOwnWritingRules, suggestSubjectSlug,
  type BadgeColour, type Market, type Subject, type SubjectKind,
} from '@/lib/subjects-rules'
import { SUBJECTS_WORDING as W } from '@/lib/subjects-wording'
import { TOPICS_WORDING as TW } from '@/lib/topics-wording'
import { PapersPanel, TopicsPanel, type Paper, type Topic } from '@/components/subjects/TopicsPapers'

type Row = Subject & { notes: number | null }

type Form = {
  mode: 'add' | 'edit'
  slug: string
  /** Add only: the address still follows the name until it is typed in. */
  slugTouched: boolean
  kind: SubjectKind
  name: string
  description: string
  order: string
  aiRules: string
  hasMockExam: boolean
  shown: boolean
  market: Market | ''
  fullName: string
  /** The pathway stages as typed: one per line. */
  pathway: string
  colour: BadgeColour | ''
}

function nextOrder(rows: readonly Row[], kind: SubjectKind): number {
  const orders = rows.filter(r => r.kind === kind).map(r => r.sortOrder)
  return Math.min(SUBJECT_LIMITS.orderMax, (orders.length ? Math.max(...orders) : 0) + 1)
}

function newForm(rows: readonly Row[], kind: SubjectKind): Form {
  return { mode: 'add', slug: '', slugTouched: false, kind, name: '', description: '', order: String(nextOrder(rows, kind)), aiRules: '', hasMockExam: false, shown: true, market: '', fullName: '', pathway: '', colour: '' }
}

function editForm(row: Row): Form {
  return { mode: 'edit', slug: row.slug, slugTouched: true, kind: row.kind, name: row.name, description: row.description, order: String(row.sortOrder), aiRules: row.aiRules, hasMockExam: row.hasMockExam, shown: row.shown, market: row.market, fullName: row.fullName, pathway: row.pathway.join('\n'), colour: row.colour }
}

function payloadOf(f: Form) {
  const order = /^\d{1,3}$/.test(f.order.trim()) ? Number(f.order.trim()) : NaN
  return {
    slug: f.slug.trim(), kind: f.kind, name: f.name, description: f.description, sortOrder: order, shown: f.shown, hasMockExam: f.hasMockExam, aiRules: f.aiRules,
    market: f.market, fullName: f.fullName, pathway: f.pathway.split('\n'), colour: f.colour,
  }
}

export default function SubjectsAdmin({ apiUrl }: { apiUrl: string }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState('')
  const [topics, setTopics] = useState<Topic[]>([])
  const [papers, setPapers] = useState<Paper[]>([])
  // TP-1: false when the topics and papers could not be read (the subjects still show); the "not yet tagged" totals.
  const [topicsRead, setTopicsRead] = useState(true)
  const [untagged, setUntagged] = useState<{ notes: number | null; sets: number | null } | null>(null)
  // TP-1: which row's topics or papers are open ('' = none).
  const [panel, setPanel] = useState('')
  const formRef = useRef<HTMLDivElement>(null)
  // Which form is open: 'add:<kind>', 'edit:<address>' or ''.
  const formTarget = form ? (form.mode === 'add' ? `add:${form.kind}` : `edit:${form.slug}`) : ''

  const load = useCallback(async () => {
    setLoadFailed(false)
    const res = await adminFetch(apiUrl).catch(() => null)
    if (!res || !res.ok) {
      if (!res?.signedOut) setLoadFailed(true)
      return
    }
    const body = await res.json()
    setRows(Array.isArray(body.subjects) ? (body.subjects as Row[]) : [])
    const read = Array.isArray(body.topics) && Array.isArray(body.papers)
    setTopicsRead(read)
    setTopics(read ? (body.topics as Topic[]) : [])
    setPapers(read ? (body.papers as Paper[]) : [])
    setUntagged(read && body.untagged && typeof body.untagged === 'object' ? body.untagged : null)
  }, [apiUrl])

  useEffect(() => { void load() }, [load])

  // Edit is pressed lower down the page: bring the form into view.
  useEffect(() => { if (formTarget) formRef.current?.scrollIntoView?.({ block: 'start' }) }, [formTarget])

  function change(values: Partial<Form>) {
    setProblem('')
    setForm(f => {
      if (!f) return f
      const next = { ...f, ...values }
      if (next.mode === 'add' && !next.slugTouched && values.name !== undefined) next.slug = suggestSubjectSlug(next.name)
      return next
    })
  }

  function open(next: Form) {
    setProblem('')
    setDone('')
    setForm(next)
  }

  async function save() {
    if (!form || busy) return
    const payload = payloadOf(form)
    const checked = form.mode === 'add' ? checkNewSubject(payload) : checkSubjectEdit(payload)
    if (!checked.ok) {
      setProblem(W.problems[checked.problem])
      return
    }
    setBusy(true)
    setProblem('')
    const res = await adminFetch(apiUrl, {
      method: form.mode === 'add' ? 'POST' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null)
    setBusy(false)
    if (!res || !res.ok) {
      if (!res?.signedOut) setProblem(res?.error || W.saveFailed)
      return
    }
    const saved = (await res.json()).subject as Subject
    setForm(null)
    setDone(form.mode === 'add' ? W.added(saved.name) : W.saved(saved.name))
    await load()
  }

  const subjects = (rows ?? []).filter(r => r.kind === 'subject')
  const bodies = (rows ?? []).filter(r => r.kind === 'exam-body')
  const examBody = form?.kind === 'exam-body'

  const rowView = (r: Row) => (
    <li key={r.slug} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
        <p className="text-sm font-semibold text-white">{r.name}</p>
        <div className="flex items-center gap-2 flex-wrap mt-1">
          <span className="text-xs font-mono" style={C.muted}>/study/{r.slug}</span>
          {r.notes !== null && <span className="text-xs" style={C.muted}>· {W.notes(r.notes)}</span>}
          {r.hasMockExam && <span className="text-xs px-2 py-0.5" style={C.pill}>{W.mockExam}</span>}
          {r.kind === 'exam-body' && r.market && <span className="text-xs px-2 py-0.5" style={C.pill}>{W.markets[r.market]}</span>}
          {r.kind === 'exam-body' && r.pathway.length > 0 && <span className="text-xs" style={C.muted}>· {W.stages(r.pathway.length)}</span>}
        </div>
      </div>
      <span className="text-xs" style={r.shown ? C.successText : C.muted}>{r.shown ? W.shown : W.hidden}</span>
      {r.kind === 'subject' && topicsRead && (
        <button type="button" className={BUTTON} aria-expanded={panel === r.slug} style={panel === r.slug ? C.active : C.idle} onClick={() => setPanel(panel === r.slug ? '' : r.slug)}>{TW.topicsButton(topics.filter(t => t.subjectSlug === r.slug).length)}</button>
      )}
      {r.kind === 'exam-body' && topicsRead && (
        <button type="button" className={BUTTON} aria-expanded={panel === r.slug} style={panel === r.slug ? C.active : C.idle} onClick={() => setPanel(panel === r.slug ? '' : r.slug)}>{TW.papersButton(papers.filter(p => p.qualificationSlug === r.slug).length)}</button>
      )}
      <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => open(editForm(r))}>{W.edit}</button>
    </li>
  )
  const panelRow = (rows ?? []).find(r => r.slug === panel)
  const showUntagged = rows !== null && topicsRead && untagged !== null && untagged.notes !== null && untagged.sets !== null
  const panelSaved = async (message: string) => { setDone(message); await load() }
  const subjectRefs = subjects.map(r => ({ slug: r.slug, name: r.name }))

  return (
    <div className="max-w-5xl mx-auto px-8 py-10">
      <div className="flex items-center gap-3 mb-2">
        <BookOpen size={22} style={C.gold} />
        <h1 className="text-2xl font-bold text-white">{W.title}</h1>
      </div>
      <p className={`text-sm ${showUntagged || (rows !== null && !topicsRead) ? 'mb-2' : 'mb-8'}`} style={C.muted}>{W.intro}</p>
      {rows !== null && !topicsRead && <p className="text-sm mb-8" role="status" style={C.muted}>{TW.topicsLoadFailed}</p>}
      {showUntagged && untagged && untagged.notes !== null && untagged.sets !== null && (
        <p className="text-sm mb-8" style={untagged.notes + untagged.sets > 0 ? C.gold : C.successText}>
          {untagged.notes + untagged.sets > 0 ? TW.untagged(untagged.notes, untagged.sets) : TW.allTagged}
        </p>
      )}

      {done && <p className="text-sm mb-6" role="status" style={C.successText}>{done}</p>}

      {form && (
        <div ref={formRef} className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-4`}>{form.mode === 'add' ? (examBody ? W.addExamBodyHeading : W.addHeading) : W.editHeading(rows?.find(r => r.slug === form.slug)?.name ?? form.name)}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label htmlFor="subject-name" className={`${HEADING} block mb-1`}>{W.nameLabel}</label>
              <input id="subject-name" className={FIELD} style={C.input} value={form.name} maxLength={SUBJECT_LIMITS.name + 20} onChange={e => change({ name: e.target.value })} />
              <p className="text-xs mt-1" style={C.muted}>{examBody ? `${W.nameHelp} ${W.examBodyNameHelp}` : W.nameHelp}</p>
            </div>
            <div>
              <label htmlFor="subject-address" className={`${HEADING} block mb-1`}>{W.addressLabel}</label>
              {form.mode === 'add' ? (
                <>
                  <input id="subject-address" className={`${FIELD} font-mono`} style={C.input} value={form.slug} maxLength={SUBJECT_LIMITS.slug}
                    onChange={e => change({ slug: e.target.value.toLowerCase(), slugTouched: true })} />
                  <p className="text-xs mt-1" style={C.muted}>{W.addressHelpNew(form.slug)}</p>
                </>
              ) : (
                <>
                  <input id="subject-address" className={`${FIELD} font-mono`} style={C.input} value={form.slug} readOnly aria-readonly="true" />
                  <p className="text-xs mt-1" style={C.muted}>{W.addressHelpFixed}</p>
                </>
              )}
            </div>
            <div className="md:col-span-2">
              <label htmlFor="subject-description" className={`${HEADING} block mb-1`}>{W.descriptionLabel}</label>
              <input id="subject-description" className={FIELD} style={C.input} value={form.description} maxLength={SUBJECT_LIMITS.description + 20} onChange={e => change({ description: e.target.value })} />
              <p className="text-xs mt-1" style={C.muted}>{W.descriptionHelp}</p>
            </div>
            <div>
              <label htmlFor="subject-order" className={`${HEADING} block mb-1`}>{W.orderLabel}</label>
              <input id="subject-order" className={FIELD} style={C.input} inputMode="numeric" value={form.order} maxLength={3} onChange={e => change({ order: e.target.value })} />
              <p className="text-xs mt-1" style={C.muted}>{W.orderHelp}</p>
            </div>
            <div className="flex items-end">
              <p className="text-sm pb-6" style={{ color: ADMIN_COLORS.text }}>{W.typeFixed(form.kind)}</p>
            </div>
            {examBody && (
              <>
                <div>
                  <label htmlFor="subject-market" className={`${HEADING} block mb-1`}>{W.marketLabel}</label>
                  <select id="subject-market" className={FIELD} style={C.input} value={form.market} onChange={e => change({ market: e.target.value as Market | '' })}>
                    {form.market === '' && <option value="">{W.marketChoose}</option>}
                    {MARKETS.map(m => <option key={m} value={m}>{W.markets[m]}</option>)}
                  </select>
                  <p className="text-xs mt-1" style={C.muted}>{W.marketHelp}</p>
                </div>
                <div>
                  <label htmlFor="subject-colour" className={`${HEADING} block mb-1`}>{W.colourLabel}</label>
                  <select id="subject-colour" className={FIELD} style={C.input} value={form.colour} onChange={e => change({ colour: e.target.value as BadgeColour | '' })}>
                    {(['', ...BADGE_COLOURS] as const).map(c => <option key={c || 'navy'} value={c}>{W.colours[c]}</option>)}
                  </select>
                  <p className="text-xs mt-1" style={C.muted}>{W.colourHelp}</p>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="subject-full-name" className={`${HEADING} block mb-1`}>{W.fullNameLabel}</label>
                  <input id="subject-full-name" className={FIELD} style={C.input} value={form.fullName} maxLength={SUBJECT_LIMITS.fullName + 20} onChange={e => change({ fullName: e.target.value })} />
                  <p className="text-xs mt-1" style={C.muted}>{W.fullNameHelp}</p>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="subject-pathway" className={`${HEADING} block mb-1`}>{W.pathwayLabel}</label>
                  <textarea id="subject-pathway" className={FIELD} rows={4} style={C.input} value={form.pathway} onChange={e => change({ pathway: e.target.value })} />
                  <p className="text-xs mt-1" style={C.muted}>{W.pathwayHelp}</p>
                </div>
              </>
            )}
            {hasOwnWritingRules(form.kind, form.slug.trim()) && (
              <div className="md:col-span-2">
                <label htmlFor="subject-rules" className={`${HEADING} block mb-1`}>{W.aiRulesLabel}</label>
                <textarea id="subject-rules" className={`${FIELD} font-mono`} rows={examBody ? 8 : 4} style={C.input} value={form.aiRules} onChange={e => change({ aiRules: e.target.value })} />
                <p className="text-xs mt-1" style={C.muted}>{examBody ? W.aiRulesQualificationHelp : W.aiRulesHelp}</p>
              </div>
            )}
          </div>
          {!examBody && (
            <label className="flex items-center gap-2 text-sm text-white mb-1">
              <input type="checkbox" className={FOCUS} checked={form.hasMockExam} onChange={e => change({ hasMockExam: e.target.checked })} /> {W.mockExamLabel}
            </label>
          )}
          <label className="flex items-center gap-2 text-sm text-white mb-4">
            <input type="checkbox" className={FOCUS} checked={form.shown} onChange={e => change({ shown: e.target.checked })} /> {W.shownLabel}
          </label>
          <p className="text-xs mb-4" style={C.muted}>{W.goesLiveNote}</p>
          {problem && <p className="text-sm mb-4 px-3 py-2 rounded-xl" role="alert" style={C.danger}>{problem}</p>}
          <div className="flex items-center gap-2">
            <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void save()}>
              {busy ? W.saving : form.mode === 'add' ? (examBody ? W.saveExamBody : W.save) : W.saveChanges}
            </button>
            <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { setForm(null); setProblem('') }}>{W.cancel}</button>
          </div>
        </div>
      )}

      {rows === null && !loadFailed && <p className="text-sm" style={C.muted}>{W.loading}</p>}
      {loadFailed && (
        <div className="flex items-center gap-3 mb-6">
          <p className="text-sm px-3 py-2 rounded-xl" role="alert" style={C.danger}>{W.loadFailed}</p>
          <button type="button" className={BUTTON} style={C.idle} onClick={() => void load()}>{W.tryAgain}</button>
        </div>
      )}

      {panelRow && panelRow.kind === 'subject' && <TopicsPanel key={panelRow.slug} apiUrl={apiUrl} subject={panelRow} topics={topics} onClose={() => setPanel('')} onSaved={panelSaved} />}
      {panelRow && panelRow.kind === 'exam-body' && (
        <PapersPanel key={panelRow.slug} apiUrl={apiUrl} qualification={panelRow} pathway={panelRow.pathway} papers={papers} topics={topics} subjects={subjectRefs} onClose={() => setPanel('')} onSaved={panelSaved} />
      )}

      {rows !== null && (
        <>
          <div className={CARD} style={C.card}>
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
              <h2 className={HEADING}>{W.subjectsHeading(subjects.length)}</h2>
              {!form && (
                <button type="button" className={BUTTON} style={C.active} onClick={() => open(newForm(rows, 'subject'))}><Plus size={14} />{W.addButton}</button>
              )}
            </div>
            <ul className="flex flex-col gap-2">{subjects.map(rowView)}</ul>
          </div>
          <div className={CARD} style={C.card}>
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-1">
              <h2 className={HEADING}>{W.examBodiesHeading(bodies.length)}</h2>
              {!form && (
                <button type="button" className={BUTTON} style={C.active} onClick={() => open(newForm(rows, 'exam-body'))}><Plus size={14} />{W.addExamBodyButton}</button>
              )}
            </div>
            <p className={HELP} style={C.muted}>{W.examBodiesHelp}</p>
            <ul className="flex flex-col gap-2">{bodies.map(rowView)}</ul>
          </div>
        </>
      )}
    </div>
  )
}
