'use client'

// The Course Planner: the files a course gives its learners (PG2). A person chooses a file, says what it is for, and adds it; the
// server looks into it and stores it. Nothing is kept on the device; every word of it is in FILES_WORDING.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Paperclip } from 'lucide-react'
import Say, { Heard } from '@/components/content-studio/Say'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import type { AskAct } from '@/components/content-studio/useAsk'
import { NotRead } from '@/components/content-studio/usePrompt'
import { adminFetch } from '@/lib/admin-fetch'
import { fileFacts, kindOfName, type CourseFile } from '@/lib/course-files-view'
import { FILES_WORDING as W } from '@/lib/course-files-wording'

const PLACE = 'files'
export interface FileLesson { key: string; title: string }
/** `whole` (CF1): a course made before the planner: a file is the whole course's, so no lesson is asked for. */
export default function FilesStage({ apiBase, courseId, lessons, locked, onHeld, askAct, questionAt, whole = false }: { whole?: boolean; apiBase: string; courseId: string; lessons: readonly FileLesson[]; locked: boolean; onHeld: (held: boolean) => void; askAct: AskAct; questionAt: (place: string) => ReactNode }) {
  const [state, setState] = useState<{ on: boolean; files: CourseFile[] } | null>(null)
  const [unread, setUnread] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [about, setAbout] = useState('')
  const [lesson, setLesson] = useState('')
  const [busy, setBusy] = useState<null | 'adding' | 'deleting'>(null)
  const [bad, setBad] = useState<string | null>(null)
  const [good, setGood] = useState('')
  const box = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(`${apiBase}/files?course=${encodeURIComponent(courseId)}`)
      if (res.signedOut) return
      setUnread(!res.ok)
      if (res.ok) setState(await res.json() as { on: boolean; files: CourseFile[] })
    } catch { setUnread(true) }
  }, [apiBase, courseId])
  useEffect(() => { setState(null); setFile(null); setTitle(''); setAbout(''); setLesson(''); setBad(null); setGood(''); void load() }, [load])
  const held = busy !== null || file !== null || title.trim() !== '' || about.trim() !== ''
  useEffect(() => { onHeld(held) }, [held, onHeld])
  useEffect(() => () => onHeld(false), [onHeld])

  /** One change: what the server says of it, then the list as it stands. */
  const send = async (what: 'adding' | 'deleting', init: RequestInit, done: (body: { left?: unknown }) => void) => {
    setBusy(what); setBad(null); setGood('')
    try {
      const res = await adminFetch(`${apiBase}/files`, init)
      if (res.signedOut) return
      const body = await res.json().catch(() => ({})) as { error?: unknown; left?: unknown }
      // The host itself turns a file away that is too large, without a sentence of ours.
      if (!res.ok) setBad(res.status === 413 ? W.tooLarge : typeof body.error === 'string' && res.said ? body.error : W.maybe); else done(body)
    } catch { setBad(W.maybe) } finally { await load(); setBusy(null) }
  }
  const onAdd = () => {
    if (!file) { setBad(W.noFile); box.current?.focus(); return }
    if (!kindOfName(file.name)) { setBad(W.badKind); box.current?.focus(); return }
    const form = new FormData()
    form.set('courseId', courseId); form.set('title', title); form.set('about', about); form.set('lesson', lesson); form.set('file', file)
    const forAll = whole || lesson === ''
    void send('adding', { method: 'POST', body: form }, () => { setGood(forAll ? W.addedWhole : W.added); setFile(null); setTitle(''); setAbout(''); setLesson(''); if (box.current) box.current.value = '' })
  }
  const onDelete = (f: CourseFile) => void send('deleting', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courseId, file: f.id }) }, body => { if (body.left === true) setBad(W.left); else setGood(W.taken) })
  const off = busy !== null || locked, says = busy === 'adding' ? W.adding : busy === 'deleting' ? W.deleting : ''
  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1"><Paperclip size={16} style={C.gold} aria-hidden="true" /><h2 className={HEADING}>{W.title}</h2></div>
      <p className={HELP} style={C.muted}>{whole ? W.helpWhole : W.help}</p>
      <NotRead error={unread ? W.unread : null} again={() => void load()} className="mb-3" />
      {state && state.files.length === 0 && <p className="text-xs mb-4" style={C.muted}>{W.none}</p>}
      {state && state.files.length > 0 && (
        <ul className="flex flex-col gap-2 mb-4">
          {state.files.map(f => (
            <li key={f.id} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
              <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                <p className="text-sm font-semibold text-white break-words">{f.title}</p>
                <p className="text-xs break-words" style={C.muted}>{f.about}</p>
                <p className="text-xs mt-1" style={C.gold}>{fileFacts(f)} · {f.lesson === null ? W.whole : lessons.find(l => l.key === f.lesson)?.title ?? f.lesson}</p>
              </div>
              <a href={f.address} download className={BUTTON} style={C.idle}>{W.open}<span className="sr-only">: {f.title}</span></a>
              <button type="button" className={BUTTON} style={C.idle} disabled={off} aria-label={W.takeNamed(f.title)} onClick={e => askAct(() => onDelete(f), e.currentTarget, { text: W.takeAsk(f.title), go: W.take, stay: W.keep, danger: true, after: 'cf-title' }, PLACE)}>{W.take}</button>
            </li>
          ))}
        </ul>
      )}
      {questionAt(PLACE) && <div className="mb-4">{questionAt(PLACE)}</div>}
      {state && !state.on && <p className={NOTE} style={C.warning}>{W.off}</p>}
      {state?.on && (
        <div className="flex flex-col gap-3 max-w-xl">
          <p className={NOTE} style={C.warning}>{W.public}</p>
          <div><label htmlFor="cf-file" className={`${HEADING} block mb-1`}>{W.file}</label><input ref={box} id="cf-file" type="file" accept=".xlsx,.csv,.pdf,.docx" className={FIELD} style={C.input} disabled={off} onChange={e => { setFile(e.target.files?.[0] ?? null); setBad(null) }} /></div>
          <div><label htmlFor="cf-title" className={`${HEADING} block mb-1`}>{W.name}</label><p id="cf-title-help" className={HELP} style={C.muted}>{W.nameHelp}</p><input id="cf-title" type="text" autoComplete="off" maxLength={120} aria-describedby="cf-title-help" className={FIELD} style={C.input} value={title} disabled={off} onChange={e => setTitle(e.target.value)} /></div>
          <div><label htmlFor="cf-about" className={`${HEADING} block mb-1`}>{W.about}</label><p id="cf-about-help" className={HELP} style={C.muted}>{W.aboutHelp}</p><textarea id="cf-about" rows={2} maxLength={400} aria-describedby="cf-about-help" className={FIELD} style={C.input} value={about} disabled={off} onChange={e => setAbout(e.target.value)} /></div>
          {!whole && <div><label htmlFor="cf-lesson" className={`${HEADING} block mb-1`}>{W.lesson}</label><select id="cf-lesson" className={FIELD} style={C.input} value={lesson} disabled={off} onChange={e => setLesson(e.target.value)}><option value="">{W.whole}</option>{lessons.map(l => <option key={l.key} value={l.key}>{l.title}</option>)}</select></div>}
          <div><button type="button" className={BUTTON} style={C.active} disabled={off} onClick={onAdd}><Paperclip size={14} aria-hidden="true" />{W.add}</button></div>
        </div>
      )}
      {says !== '' && <p className="text-xs mt-3 text-white">{says}</p>}
      <Say text={bad} className="mt-3" />
      {good !== '' && <p className={`${NOTE} mt-3`} style={C.success}>{good}</p>}
      <Heard text={says || good} />
    </div>
  )
}
