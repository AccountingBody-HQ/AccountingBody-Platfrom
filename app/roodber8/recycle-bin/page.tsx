'use client'

// Admin recycle bin: everything the admin area deleted, or a Course Factory
// save replaced, in the last 90 days, with a Restore button for each item.
// FR1: an item, or the whole bin, can be deleted for good; each asks first.

import { londonDate } from '@/lib/admin-records'
import { useCallback, useEffect, useRef, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { CONFIRM_TEXT } from '@/lib/question-publish-checks'
import { ArchiveRestore, Loader2, RotateCcw, Trash2 } from 'lucide-react'

const C = {
  page:   { background: '#080d1a', minHeight: '100vh' },
  card:   { background: '#0d1424', border: '1px solid #1a2238', borderRadius: 16 },
  idle:   { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#cbd5e1' },
  danger: { background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: '#f87171' },
  success:{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', color: '#34d399' },
  muted:  { color: '#94a3b8' },
}

interface BinItem {
  id:          string
  kind:        string
  reason:      string
  label:       string
  row_count:   number
  deleted_at:  string
  expires_at:  string
  restored_at: string | null
}

const KIND_WORDS: Record<string, string> = {
  course:                'Course',
  course_chapter:        'Course chapter',
  course_lesson:         'Course lesson',
  course_lesson_article: 'Article link in a lesson',
  article:               'Article',
  question_set:          'Question set',
  question:              'Question',
  job_provider:          'Job provider',
  studio_reference:      'Studio reference',
  form_entry:            'Form entry',
}

const when = (iso: string | null): string => (iso ? londonDate(iso, true) : '')

const day = (iso: string): string => londonDate(iso)

type Asked = { what: 'restore' | 'delete'; item: BinItem } | { what: 'empty'; until: string; count: number }
const RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
const BACKUPS = 'The backups of the database keep what they hold until they run out.'
const MAYBE = 'No answer came. It may be done already: load the page again and look before you repeat it.'

export default function RecycleBinPage() {
  const [items, setItems]         = useState<BinItem[]>([])
  const [total, setTotal]         = useState(0)
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState('')
  const [asked, setAsked]         = useState<Asked | null>(null)
  const [busy, setBusy]           = useState(false)
  const [message, setMessage]     = useState('')
  const [restoreError, setRestoreError] = useState('')
  const box = useRef<HTMLDivElement>(null), stay = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null), told = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch('/api/roodber8/recycle-bin', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read the recycle bin.')
      setItems(Array.isArray(data.items) ? data.items : [])
      setTotal(typeof data.total === 'number' ? data.total : 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the recycle bin.')
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  // The window takes the focus on the choice that changes nothing; Escape closes it, Tab stays inside, and the focus goes back.
  useEffect(() => { if (asked) stay.current?.focus() }, [asked])

  const ask = (what: Asked, from: HTMLElement) => { opener.current = from; setRestoreError(''); setMessage(''); setAsked(what) }
  const close = () => { setAsked(null); opener.current?.focus() }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) { e.stopPropagation(); close(); return }
    if (e.key !== 'Tab') return
    const all = Array.from(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])
    if (all.length === 0) { e.preventDefault(); return }
    const at = all.indexOf(document.activeElement as HTMLElement), next = e.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : (at + 1) % all.length
    e.preventDefault(); all[next].focus()
  }

  /** FR1: for good. */
  async function removeForGood(what: Exclude<Asked, { what: 'restore' }> | { what: 'delete'; item: BinItem }) {
    setBusy(true)
    try {
      const res = await adminFetch('/api/roodber8/recycle-bin', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(what.what === 'empty' ? { action: 'empty', until: what.until } : { action: 'delete', id: what.item.id }),
      })
      const data = await res.json().catch(() => null) as { error?: unknown; removed?: unknown } | null
      if (!res.ok || !data) setRestoreError(typeof data?.error === 'string' ? data.error : MAYBE)
      else setMessage(what.what === 'empty' ? `Deleted for good: ${Number(data.removed).toLocaleString('en-GB')} ${data.removed === 1 ? 'item' : 'items'}.` : `Deleted "${what.item.label}" for good.`)
      await load()
    } catch {
      setRestoreError(MAYBE)
    }
    setBusy(false)
    setAsked(null)
    told.current?.focus()
  }

  async function restore(item: BinItem) {
    setBusy(true)
    setRestoreError('')
    setMessage('')
    try {
      const res = await adminFetch('/api/roodber8/recycle-bin', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ action: 'restore', id: item.id }),
      })
      const data = await res.json()
      if (!res.ok) {
        setRestoreError(data.error ?? 'Restore failed. Nothing was changed.')
      } else {
        setMessage(`Restored "${item.label}".`)
        setRestoreError([data.restoreNote, data.unlinkWarning, data.linkWarning, data.linkNote].filter(Boolean).join(' '))
        await load()
      }
    } catch {
      // The answer was lost, not the act: it may stand restored.
      setRestoreError('No answer came. It may be restored already: load the page again and look before you repeat it.')
    }
    setBusy(false)
    setAsked(null)
    told.current?.focus()
  }

  return (
    <div className="p-4 sm:p-8 max-w-4xl" style={C.page}>
      <div className="flex flex-wrap items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: 'rgba(212,160,23,0.12)' }}>
          <ArchiveRestore size={20} style={{ color: '#C9982A' }} />
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-bold text-white">Recycle bin</h1>
          <p className="text-sm" style={C.muted}>
            Anything deleted in the admin area is kept here for 90 days, then it goes by itself.
          </p>
        </div>
        {!loading && !error && items.length > 0 && (
          <button type="button" onClick={(e) => ask({ what: 'empty', until: items[0].deleted_at, count: total }, e.currentTarget)}
            className={`flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold shrink-0 ${RING}`} style={C.danger}>
            <Trash2 size={14} aria-hidden="true" /> Empty the recycle bin
          </button>
        )}
      </div>

      <div ref={told} tabIndex={-1} className="focus:outline-none">

      {message && <p className="text-sm rounded-lg px-3 py-2 mb-4" role="status" style={C.success}>{message}</p>}
      {restoreError && <p className="text-sm rounded-lg px-3 py-2 mb-4" role="alert" style={C.danger}>{restoreError}</p>}
      {error && <p className="text-sm rounded-lg px-3 py-2 mb-4" role="alert" style={C.danger}>{error}</p>}
      </div>

      {!loading && total > items.length && <p className="text-sm mb-4" role="status" style={C.muted}>The newest {items.length} of {total.toLocaleString('en-GB')} are shown. Older ones stand here again as the newer ones leave.</p>}

      {loading ? (
        <p className="flex items-center gap-2 text-sm" style={C.muted}>
          <Loader2 size={14} className="animate-spin" /> Loading…
        </p>
      ) : !error && items.length === 0 ? (
        <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>
          The recycle bin is empty. Anything deleted in the admin area is kept here for 90 days.
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-2xl p-5 flex flex-wrap items-start justify-between gap-4" style={C.card}>
              <div className="min-w-0 space-y-1">
                <p className="text-white font-semibold break-words">{item.label}</p>
                <p className="text-xs" style={C.muted}>
                  {KIND_WORDS[item.kind] ?? item.kind}
                  {' · '}
                  {item.reason === 'course_save' ? 'Replaced by a course save' : 'Deleted'} {when(item.deleted_at)}
                  {' · '}
                  {item.row_count} {item.row_count === 1 ? 'row' : 'rows'}
                </p>
                <p className="text-xs" style={C.muted}>
                  {item.restored_at ? `Restored ${when(item.restored_at)}` : `Kept until ${day(item.expires_at)}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!item.restored_at && (
                  <button type="button"
                    onClick={(e) => ask({ what: 'restore', item }, e.currentTarget)}
                    className={`flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold ${RING}`}
                    style={{ background: '#0C1A3D', color: '#fff', border: '1px solid #C9982A' }}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Restore<span className="sr-only"> {item.label}</span>
                  </button>
                )}
                <button type="button"
                  onClick={(e) => ask({ what: 'delete', item }, e.currentTarget)}
                  className={`flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold ${RING}`}
                  style={C.danger}
                >
                  <Trash2 size={14} aria-hidden="true" /> Delete for good<span className="sr-only"> {item.label}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {asked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.7)' }}>
          <div ref={box} role="dialog" aria-modal="true" aria-labelledby="bin-ask" aria-describedby="bin-ask-more" onKeyDown={onKey} className="rounded-2xl p-6 max-w-md w-full mx-4" style={C.card}>
            <h2 id="bin-ask" className="text-white font-bold text-base mb-2 break-words">
              {asked.what === 'empty' ? 'Empty the recycle bin?' : <>{asked.what === 'delete' ? 'Delete' : 'Restore'} &ldquo;{asked.item.label}&rdquo;{asked.what === 'delete' ? ' for good?' : ''}</>}
            </h2>
            <p id="bin-ask-more" className="text-sm mb-6" style={C.muted}>
              {asked.what === 'restore' ? <>Put this back? {CONFIRM_TEXT}</>
                : asked.what === 'empty' ? `${asked.count === 1 ? 'The one item' : `All ${asked.count.toLocaleString('en-GB')} items`} in it will be deleted for good. This cannot be undone, and none of them can be restored after it. ${BACKUPS}`
                : asked.item.restored_at ? 'It was restored, so only this saved copy goes. The restored one stays where it is.' : `This cannot be undone, and it cannot be restored after it. ${BACKUPS}`}
            </p>
            <div className="flex gap-3 justify-end">
              <button ref={stay} type="button" onClick={close} disabled={busy} className={`px-5 py-2 rounded-xl text-sm font-semibold ${RING}`} style={C.idle}>
                Cancel
              </button>
              <button type="button" onClick={() => (asked.what === 'restore' ? restore(asked.item) : removeForGood(asked.what === 'empty' ? asked : { what: 'delete', item: asked.item }))} disabled={busy}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold ${RING}`}
                style={asked.what === 'restore' ? { background: '#C9982A', color: '#0C1A3D' } : { background: '#b91c1c', color: '#fff' }}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : asked.what === 'restore' ? <RotateCcw size={14} aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                {asked.what === 'restore' ? 'Restore' : asked.what === 'empty' ? 'Delete them all for good' : 'Delete for good'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
