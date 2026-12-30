'use client'

// The admin "Scholarships" screen (SC-1, D691, D692). Start from the official
// page (AI draft or "Copy prompt"), check every line, save, then publish.
// A listing is archived, not deleted; an archived one can be deleted for good
// after a confirm step (SC-5c, D746). Words: lib/scholarships-wording.ts.
import { useCallback, useEffect, useState } from 'react'
import { GraduationCap, Plus } from 'lucide-react'
import { adminCall } from '@/lib/admin-fetch'
import { BUTTON, C, CARD, FIELD, HEADING, HELP } from '@/components/content-studio/styles'
import {
  SCHOLARSHIP_FIELDS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_KINDS, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS, SCHOLARSHIP_STATUSES, STATUS_MOVES,
  inputFrom, type Scholarship, type ScholarshipInput, type ScholarshipStatus,
} from '@/lib/scholarships-rules'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import { attentionReasons, linkCheckHealth, londonDate, londonDateOf } from '@/lib/scholarships-attention'
import ScholarshipsReview from '@/components/scholarships/ScholarshipsReview'

type Editing = { id: string | null; status: ScholarshipStatus; published: boolean; input: ScholarshipInput; row: Scholarship | null }

const blank = (): ScholarshipInput => inputFrom({})
const codes = (v: string[]) => v.join(', ')
const parseCodes = (v: string) => v.split(/[\s,]+/).filter(Boolean)

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold mb-1" style={C.muted}>{text}</span>
      {children}
    </label>
  )
}

export default function ScholarshipsAdmin({ apiUrl }: { apiUrl: string }) {
  const [list, setList] = useState<Scholarship[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<ScholarshipStatus | 'all' | 'attention'>('all')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const [pasted, setPasted] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [listNote, setListNote] = useState('')

  const load = useCallback(async () => {
    const res = await adminCall(apiUrl)
    const body = await res.json()
    if (!res.ok) { setError(body.error ?? W.loadFailed); return }
    setList(body.scholarships as Scholarship[])
  }, [apiUrl])
  useEffect(() => { void load() }, [load])

  const set = (patch: Partial<ScholarshipInput>) => setEditing(e => (e ? { ...e, input: { ...e.input, ...patch } } : e))
  const open = (s: Scholarship | null) => {
    setProblems([]); setNote(''); setPasted(''); setConfirmDelete(false); setListNote('')
    setUrl(s?.officialUrl ?? '')
    setEditing(s ? { id: s.id, status: s.status, published: Boolean(s.publishedAt), input: inputFrom(s), row: s } : { id: null, status: 'draft', published: false, input: blank(), row: null })
  }

  async function draft(mode: 'ai' | 'paste' | 'prompt') {
    setBusy(true); setProblems([]); setNote(mode === 'ai' ? W.drafting : '')
    const res = await adminCall(`${apiUrl}?part=draft`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, mode, answer: pasted }) })
    const body = await res.json()
    setBusy(false); setNote('')
    if (!res.ok) { setProblems([body.error]); return }
    if (mode === 'prompt') { try { await navigator.clipboard.writeText(body.prompt); setNote(W.copied) } catch { setProblems(['The browser did not allow the copy. Press the button again.']) } return }
    set({ ...(body.draft as ScholarshipInput), slug: editing?.published ? editing.input.slug : (body.draft as ScholarshipInput).slug })
    setProblems(body.problems ?? [])
    if (body.dropped > 0) setNote(W.dropped(body.dropped))
  }

  async function save(status?: ScholarshipStatus, checked = false) {
    if (!editing) return
    setBusy(true); setProblems([]); setNote('')
    const input = { ...editing.input, officialUrl: editing.input.officialUrl || url }
    const res = editing.id
      ? await adminCall(apiUrl, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editing.id, input, status, seen: editing.row?.updatedAt ?? null, ...(checked ? { checked: true } : {}) }) })
      : await adminCall(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input }) })
    const body = await res.json()
    setBusy(false)
    if (!res.ok) { setProblems([body.error, ...(body.problems ?? [])]); return }
    const s = body.scholarship as Scholarship
    setEditing({ id: s.id, status: s.status, published: Boolean(s.publishedAt), input: inputFrom(s), row: s })
    setNote(checked ? W.markedChecked : W.saved)
    void load()
  }

  // SC-5c (D746): delete an archived listing for good (asked for twice: the button, then the confirm step).
  async function remove() {
    if (!editing?.id || editing.status !== 'archived') return
    setBusy(true); setProblems([]); setNote('')
    const res = await adminCall(apiUrl, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editing.id }) })
    const body = await res.json()
    setBusy(false)
    if (!res.ok) { setConfirmDelete(false); setProblems([body.error]); return }
    setListNote(W.deleting.done(editing.input.title))
    setConfirmDelete(false); setEditing(null)
    void load()
  }

  // SC-4: what needs the admin's attention today (London date), and the daily link check's own health.
  const today = londonDate()
  const reasonsOf = (s: Scholarship) => attentionReasons(s, today)
  const attentionCount = (list ?? []).filter(s => reasonsOf(s).length > 0).length
  const health = linkCheckHealth(list ?? [])
  const shown = (list ?? []).filter(s => filter === 'all' || (filter === 'attention' ? reasonsOf(s).length > 0 : s.status === filter))
  const count = (st: ScholarshipStatus) => (list ?? []).filter(s => s.status === st).length
  const toggle = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v])
  const e = editing?.input

  return (
    <div className="max-w-5xl mx-auto px-8 py-10">
      <div className="flex items-center gap-3 mb-2">
        <GraduationCap className="w-5 h-5" style={C.gold} aria-hidden="true" />
        <h1 className="text-white text-xl font-bold">{W.title}</h1>
      </div>
      <p className={HELP} style={C.muted}>{W.intro}</p>
      {error && <p className="text-sm px-4 py-3 rounded-xl mb-4" style={C.danger}>{error}</p>}
      {!editing && listNote && <p className="text-sm mb-4" style={C.successText} role="status">{listNote}</p>}
      {!editing && list !== null && health.published > 0 && (
        health.late
          ? <p className="text-sm px-4 py-3 rounded-xl mb-4" style={C.warning} role="status">{W.linkCheckLate}</p>
          : <p className={`${HELP} mb-4`} style={C.muted}>{W.linkCheckLine(health.last)}</p>
      )}

      {!editing && (
        <>
          <div className="flex items-center gap-2 flex-wrap mb-4">
            <button type="button" className={BUTTON} style={C.active} onClick={() => open(null)}><Plus className="w-4 h-4" aria-hidden="true" />{W.add}</button>
            <button type="button" className={BUTTON} aria-pressed={filter === 'attention'} style={filter === 'attention' ? C.active : attentionCount > 0 ? C.warning : C.idle} onClick={() => setFilter('attention')}>
              {W.attentionFilter} {attentionCount}
            </button>
            <span className="flex-1" />
            {(['all', ...SCHOLARSHIP_STATUSES] as const).map(st => (
              <button key={st} type="button" className={BUTTON} aria-pressed={filter === st} style={filter === st ? C.active : C.idle} onClick={() => setFilter(st)}>
                {st === 'all' ? `${W.filterAll} ${list?.length ?? 0}` : `${W.status[st]} ${count(st)}`}
              </button>
            ))}
          </div>
          {/* SC-5 (D722–D724): check and grow the list with Claude chat (no API cost). */}
          {list !== null && <ScholarshipsReview apiUrl={apiUrl} list={list} onChanged={() => void load()} />}
          <ul className="space-y-2">
            {list !== null && shown.length === 0 && <li className="text-sm" style={C.muted}>{filter === 'attention' ? W.attentionEmpty : W.empty}</li>}
            {shown.map(s => (
              <li key={s.id} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
                <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                  <p className="text-sm font-semibold text-white">{s.title}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-1 text-xs" style={C.muted}>
                    <span>{s.provider}</span>
                    <span>· {W.regions[s.destinationRegion]}</span>
                    <span>· {W.funding[s.funding]}</span>
                    <span>· {W.deadline}: {s.deadline ?? (s.deadlineNote || W.noDeadline)}</span>
                    <span>· {s.lastCheckedAt ? `${W.lastChecked} ${s.lastCheckedAt.slice(0, 10)}` : W.notChecked}</span>
                  </div>
                  {reasonsOf(s).length > 0 && (
                    <ul className="flex gap-2 flex-wrap mt-2">
                      {reasonsOf(s).map(r => <li key={r} className="text-xs px-2 py-0.5 rounded-md" style={C.warning}>{W.attention[r]}</li>)}
                    </ul>
                  )}
                </div>
                <span className="text-xs px-2 py-0.5" style={C.pill}>{W.status[s.status]}</span>
                <button type="button" className={BUTTON} style={C.idle} onClick={() => open(s)}>{W.edit}</button>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && e && (
        <div>
          <section className={CARD} style={C.card}>
            <h2 className={HEADING}>{W.draftHeading}</h2>
            <p className={`${HELP} mt-1`} style={C.muted}>{W.draftHelp}</p>
            <Label text={W.officialUrl}>
              <input className={FIELD} style={C.input} value={url} onChange={ev => { setUrl(ev.target.value); set({ officialUrl: ev.target.value }) }} placeholder="https://" />
            </Label>
            <div className="flex gap-2 flex-wrap mt-3">
              <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void draft('ai')}>{W.draftAi}</button>
              <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => void draft('prompt')}>{W.copyPrompt}</button>
            </div>
            <div className="mt-3">
              <Label text={W.pasteAnswer}>
                <textarea className={FIELD} style={C.input} rows={3} value={pasted} onChange={ev => setPasted(ev.target.value)} />
              </Label>
              <button type="button" className={`${BUTTON} mt-2`} style={C.idle} disabled={busy || !pasted.trim()} onClick={() => void draft('paste')}>{W.usePasted}</button>
            </div>
          </section>

          <section className={CARD} style={C.card}>
            <h2 className={`${HEADING} mb-3`}>{W.groups.basics}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Label text={W.labels.title}><input className={FIELD} style={C.input} value={e.title} onChange={ev => set({ title: ev.target.value })} /></Label>
              <Label text={W.labels.provider}><input className={FIELD} style={C.input} value={e.provider} onChange={ev => set({ provider: ev.target.value })} /></Label>
              <Label text={W.labels.slug}><input className={FIELD} style={C.input} value={e.slug} disabled={editing.published} onChange={ev => set({ slug: ev.target.value })} /></Label>
              <Label text={W.labels.kind}>
                <select className={FIELD} style={C.input} value={e.kind} onChange={ev => set({ kind: ev.target.value as ScholarshipInput['kind'] })}>
                  {SCHOLARSHIP_KINDS.map(k => <option key={k} value={k}>{W.kinds[k]}</option>)}
                </select>
              </Label>
            </div>
            <p className="text-xs font-semibold mt-4 mb-1" style={C.muted}>{W.labels.levels}</p>
            <div className="flex gap-2 flex-wrap">
              {SCHOLARSHIP_LEVELS.map(l => <button key={l} type="button" aria-pressed={e.levels.includes(l)} className={BUTTON} style={e.levels.includes(l) ? C.active : C.idle} onClick={() => set({ levels: toggle(e.levels, l) })}>{W.levels[l]}</button>)}
            </div>
            <p className="text-xs font-semibold mt-4 mb-1" style={C.muted}>{W.labels.fields}</p>
            <div className="flex gap-2 flex-wrap">
              {SCHOLARSHIP_FIELDS.map(f => <button key={f} type="button" aria-pressed={e.fields.includes(f)} className={BUTTON} style={e.fields.includes(f) ? C.active : C.idle} onClick={() => set({ fields: toggle(e.fields, f) })}>{W.fields[f]}</button>)}
            </div>
          </section>

          <section className={CARD} style={C.card}>
            <h2 className={`${HEADING} mb-3`}>{W.groups.where} · {W.groups.who}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Label text={W.labels.destinationRegion}>
                <select className={FIELD} style={C.input} value={e.destinationRegion} onChange={ev => set({ destinationRegion: ev.target.value as ScholarshipInput['destinationRegion'] })}>
                  <option value="">—</option>
                  {SCHOLARSHIP_REGIONS.map(r => <option key={r} value={r}>{W.regions[r]}</option>)}
                </select>
              </Label>
              <Label text={W.labels.destinationCountries}><input className={FIELD} style={C.input} value={codes(e.destinationCountries)} onChange={ev => set({ destinationCountries: parseCodes(ev.target.value) })} /></Label>
            </div>
            <label className="flex items-center gap-2 mt-3 text-sm text-white">
              <input type="checkbox" checked={e.eligibleAll} onChange={ev => set({ eligibleAll: ev.target.checked })} />{W.labels.eligibleAll}
            </label>
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              <Label text={W.labels.eligibleCountries}><input className={FIELD} style={C.input} value={codes(e.eligibleCountries)} disabled={e.eligibleAll} onChange={ev => set({ eligibleCountries: parseCodes(ev.target.value) })} /></Label>
              <Label text={W.labels.eligibilityNote}><input className={FIELD} style={C.input} value={e.eligibilityNote} onChange={ev => set({ eligibilityNote: ev.target.value })} /></Label>
            </div>
          </section>

          <section className={CARD} style={C.card}>
            <h2 className={`${HEADING} mb-3`}>{W.groups.when} · {W.groups.money}</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              <Label text={W.labels.opensOn}><input type="date" className={FIELD} style={C.input} value={e.opensOn ?? ''} onChange={ev => set({ opensOn: ev.target.value || null })} /></Label>
              <Label text={W.labels.deadline}><input type="date" className={FIELD} style={C.input} value={e.deadline ?? ''} onChange={ev => set({ deadline: ev.target.value || null })} /></Label>
              <Label text={W.labels.deadlineNote}><input className={FIELD} style={C.input} value={e.deadlineNote} onChange={ev => set({ deadlineNote: ev.target.value })} /></Label>
              <Label text={W.labels.usualOpenMonth}><input type="number" min={1} max={12} className={FIELD} style={C.input} value={e.usualOpenMonth ?? ''} onChange={ev => set({ usualOpenMonth: ev.target.value ? Number(ev.target.value) : null })} /></Label>
              <Label text={W.labels.funding}>
                <select className={FIELD} style={C.input} value={e.funding} onChange={ev => set({ funding: ev.target.value as ScholarshipInput['funding'] })}>
                  <option value="">—</option>
                  {SCHOLARSHIP_FUNDING.map(f => <option key={f} value={f}>{W.funding[f]}</option>)}
                </select>
              </Label>
              <Label text={W.labels.applyUrl}><input className={FIELD} style={C.input} value={e.applyUrl} onChange={ev => set({ applyUrl: ev.target.value })} placeholder="https://" /></Label>
            </div>
            <label className="flex items-center gap-2 mt-3 text-sm text-white">
              <input type="checkbox" checked={e.recurring} onChange={ev => set({ recurring: ev.target.checked })} />{W.labels.recurring}
            </label>
          </section>

          <section className={CARD} style={C.card}>
            <h2 className={`${HEADING} mb-3`}>{W.groups.texts}</h2>
            <div className="space-y-3">
              {(['summary', 'benefits', 'eligibility', 'howToApply'] as const).map(k => (
                <Label key={k} text={W.labels[k]}><textarea className={FIELD} style={C.input} rows={k === 'summary' ? 2 : 4} value={e[k]} onChange={ev => set({ [k]: ev.target.value })} /></Label>
              ))}
            </div>
          </section>

          <section className={CARD} style={C.card}>
            <h2 className={`${HEADING} mb-3`}>{W.groups.sources}</h2>
            <div className="space-y-2">
              {e.sources.map((s, i) => (
                <div key={i} className="grid sm:grid-cols-[1fr_2fr_9rem_auto] gap-2 items-end">
                  <Label text={W.labels.sourceLabel}><input className={FIELD} style={C.input} value={s.label} onChange={ev => set({ sources: e.sources.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)) })} /></Label>
                  <Label text={W.labels.sourceUrl}><input className={FIELD} style={C.input} value={s.url} onChange={ev => set({ sources: e.sources.map((x, j) => (j === i ? { ...x, url: ev.target.value } : x)) })} /></Label>
                  <Label text={W.labels.sourceReadOn}><input className={FIELD} style={C.input} value={s.readOn} onChange={ev => set({ sources: e.sources.map((x, j) => (j === i ? { ...x, readOn: ev.target.value } : x)) })} /></Label>
                  <button type="button" className={BUTTON} style={C.idle} onClick={() => set({ sources: e.sources.filter((_, j) => j !== i) })}>{W.labels.remove}</button>
                </div>
              ))}
            </div>
            <button type="button" className={`${BUTTON} mt-3`} style={C.idle} onClick={() => set({ sources: [...e.sources, { label: '', url: '', readOn: new Date().toISOString().slice(0, 10) }] })}>{W.labels.addSource}</button>
          </section>

          {editing.row && (
            <section className={CARD} style={C.card}>
              <h2 className={`${HEADING} mb-2`}>{W.checkHeading}</h2>
              {reasonsOf(editing.row).length > 0 && (
                <ul className="flex gap-2 flex-wrap mb-3">
                  {reasonsOf(editing.row).map(r => <li key={r} className="text-xs px-2 py-0.5 rounded-md" style={C.warning}>{W.attention[r]}</li>)}
                </ul>
              )}
              <p className="text-sm text-white">{W.factsChecked(londonDateOf(editing.row.lastCheckedAt))}</p>
              <p className={`${HELP} mt-1`} style={C.muted}>{W.factsHelp}</p>
              <button type="button" className={`${BUTTON} mt-3`} style={C.idle} disabled={busy} onClick={() => void save(undefined, true)}>{W.markChecked}</button>
              <p className="text-sm mt-4" style={C.muted}>
                {editing.row.linkCheckedAt === null ? W.linkResult.never : editing.row.linkOk === true ? W.linkResult.ok : editing.row.linkOk === false ? W.linkResult.broken : W.linkResult.unknown}
                {editing.row.linkCheckedAt !== null && <> {W.linkOn(londonDateOf(editing.row.linkCheckedAt) ?? '')}</>}
              </p>
            </section>
          )}

          {problems.length > 0 && (
            <div className="text-sm px-4 py-3 rounded-xl mb-4" style={C.warning} role="alert">
              <ul className="list-disc pl-5 space-y-1">{problems.map(p => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {note && <p className="text-sm mb-4" style={C.successText} role="status">{note}</p>}

          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void save()}>{W.save}</button>
            {editing.id && STATUS_MOVES[editing.status].map(st => (
              <button key={st} type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { if (window.confirm(W.moveAsk(W.status[st], st === 'published' || editing.status === 'published'))) void save(st) }}>{W.moveTo}: {W.status[st]}</button>
            ))}
            <span className="flex-1" />
            <span className="text-xs px-2 py-0.5" style={C.pill}>{W.status[editing.status]}</span>
            <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { setEditing(null); void load() }}>{W.cancel}</button>
          </div>

          {editing.id && editing.status === 'archived' && (
            <section className={`${CARD} mt-8`} style={C.card} aria-labelledby="delete-listing">
              <h2 id="delete-listing" className={HEADING}>{W.deleting.heading}</h2>
              {!confirmDelete ? (
                <>
                  <p className={`${HELP} mt-1`} style={C.muted}>{W.deleting.help}</p>
                  <button type="button" className={`${BUTTON} mt-3`} style={C.danger} disabled={busy} onClick={() => setConfirmDelete(true)}>{W.deleting.button}</button>
                </>
              ) : (
                <div className="mt-3 px-4 py-3 rounded-xl" style={C.danger} role="alert">
                  <p className="text-sm font-semibold text-white">{W.deleting.question(e.title)}</p>
                  <p className="text-sm mt-1 text-white">{W.deleting.warning}</p>
                  <div className="flex gap-2 flex-wrap mt-3">
                    <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => setConfirmDelete(false)}>{W.deleting.keep}</button>
                    <button type="button" className={BUTTON} style={C.danger} disabled={busy} onClick={() => void remove()}>{W.deleting.confirm}</button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
