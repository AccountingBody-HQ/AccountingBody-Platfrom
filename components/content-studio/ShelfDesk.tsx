// The shelf at the top of the Plan tab (TD5): work the adviser finished and the Studio's check passed, ready for the owner.
// He reads one piece at a time (it is checked again when it is opened), then publishes it by the Studio's own publishing
// routes or sends it back with a line. The words come from WORDING; every content text is plain React text.
import { useCallback, useEffect, useRef, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import type { Block } from '@/lib/content-engine/types'
import type { ShelfKind, ShelfRow } from '@/lib/content-studio/shelf'
import { WORDING } from '@/lib/content-studio/wording'
import NotePreview, { PreviewBlock } from './NotePreview'
import Say from './Say'
import type { OwnerId } from './notes-view'
import { publishBody, publishedWords } from './shelf-view'
import { BUTTON, C, FIELD, FOCUS, HEADING, HELP, NOTE } from './styles'
import { cardLines, failure, jsonPost, publishFailure, type CardView, type PreviewQuestion } from './view'

interface Opened { id: string; kind: ShelfKind; title: string; ask: Record<string, unknown>; answer: string; check: { card: CardView; preview: unknown; publish?: unknown } | null; against: string[]; /** What has to be published before it (CW3). */ first?: string | null }
const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' })

function Shown({ kind, preview }: { kind: ShelfKind; preview: unknown }) {
  if (preview === null || preview === undefined) return null
  if (kind === 'questions') return (
    <ol className="flex flex-col gap-4">
      {(preview as PreviewQuestion[]).map((q, i) => (
        <li key={i} className="rounded-xl p-4" style={C.idle}>
          <p className="text-xs font-bold mb-1" style={C.gold}>{WORDING.questionLabel(i + 1)}</p>
          <p className="text-sm text-white mb-2 whitespace-pre-wrap">{q.questionText}</p>
          <ul className="flex flex-col gap-1 mb-2">
            {q.options.map((o, j) => <li key={j} className="text-xs text-white">{o}{j === q.correctIndex && <span className="ml-2 font-bold" style={C.successText}>{WORDING.correctAnswer}</span>}</li>)}
          </ul>
          <p className="text-xs whitespace-pre-wrap" style={C.muted}>{q.explanation}</p>
        </li>
      ))}
    </ol>
  )
  if (kind === 'explainer') return <div className="bg-white rounded-xl p-6"><div className="html-content">{(preview as { blocks: Block[] }).blocks.map((b, i) => <PreviewBlock key={i} block={b} />)}</div></div>
  return <div className="html-content bg-white rounded-xl p-6"><NotePreview sections={(preview as { sections: { title: string; blocks: Block[] }[] }).sections} /></div>
}

export default function ShelfDesk({ apiBase, publishUrl, onPublished }: { apiBase: string; publishUrl: string; onPublished?: () => void }) {
  const [rows, setRows] = useState<ShelfRow[] | null>(null), [unread, setUnread] = useState(false)
  const [open, setOpen] = useState<Opened | null>(null), [busy, setBusy] = useState<null | 'opening' | 'publishing' | 'back'>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const [owner, setOwner] = useState<OwnerId | ''>(''), [line, setLine] = useState<string | null>(null), [onSite, setOnSite] = useState(false)
  const [bad, setBad] = useState<string | null>(null), [good, setGood] = useState<string | null>(null), [next, setNext] = useState<ShelfRow | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setUnread(false)
    try {
      const res = await adminFetch(`${apiBase}/shelf`)
      if (!res.ok) { if (!res.signedOut) setUnread(true); return }
      setRows(((await res.json()) as { work: ShelfRow[] }).work)
    } catch { setUnread(true) }
  }, [apiBase])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (open) panel.current?.focus() }, [open])

  const close = () => { setOpen(null); setOwner(''); setLine(null); setBad(null); setOnSite(false) }
  const onRead = async (id: string) => {
    close(); setGood(null); setNext(null); setBusy('opening'); setOpening(id)
    try {
      const res = await adminFetch(`${apiBase}/shelf?id=${id}`)
      if (!res.ok) { if (!res.signedOut) setBad(await failure(res)); return }
      setOpen((await res.json()) as Opened)
    } catch { setBad(WORDING.somethingWrong) } finally { setBusy(null); setOpening(null) }
  }
  // CW3: with many pieces waiting, the sentence and the way to the next piece stand above the list, where the eye and the focus go.
  const taken = (id: string) => { const all = rows ?? [], at = all.findIndex(x => x.id === id), left = all.filter(x => x.id !== id); setNext(left[at] ?? left[0] ?? null); setRows(r => (r ?? []).filter(x => x.id !== id)); close() }
  const onPublish = async () => {
    if (!open || open.against.length > 0 || Boolean(open.first) || busy !== null || (open.kind === 'document' && owner === '')) return
    setBad(null); setBusy('publishing')
    // CW5: until the publishing itself was asked for, a lost connection means that nothing was published.
    let sent = false
    try {
      // CW4: a set for the same note may have been laid here since this piece was opened: asked once more at the press.
      if (open.kind === 'upgrade') {
        const now = await adminFetch(`${apiBase}/shelf?id=${open.id}`)
        if (!now.ok) { if (!now.signedOut) setBad(await failure(now)); return }
        const { first } = (await now.json()) as Opened
        if (first) { setOpen({ ...open, first }); return }
      }
      const to = publishBody(open, owner)
      sent = true
      const res = await adminFetch(to.route === null ? publishUrl : `${apiBase}/${to.route}`, jsonPost(to.body))
      if (!res.ok) { if (!res.signedOut) setBad(await publishFailure(res)); return }
      // It is on the site now, whatever becomes of its line on the shelf.
      const answer: unknown = await res.json().catch(() => null), closed = await offList(open.id) || await offList(open.id)
      setGood(publishedWords(open, answer, closed))
      taken(open.id); onPublished?.()
    } catch { setBad(sent ? WORDING.publishUnsure : WORDING.somethingWrong) } finally { setBusy(null) }
  }
  const offList = async (id: string): Promise<boolean> => (await adminFetch(`${apiBase}/shelf`, jsonPost({ action: 'published', id })).catch(() => null))?.ok === true
  // CW1: published earlier, but its line here was not closed: he takes it off himself. Nothing on the site changes. CW2: asked once more, for its text goes.
  const onOffList = async () => {
    if (!open || !onSite || busy !== null) return
    setBad(null); setBusy('back')
    const { id, title } = open
    if (await offList(id)) { setGood(WORDING.shelfOffList(title)); taken(id) } else setBad(WORDING.somethingWrong)
    setBusy(null)
  }
  const onBack = async () => {
    if (!open || line === null || busy !== null) return
    setBad(null); setBusy('back')
    try {
      const res = await adminFetch(`${apiBase}/shelf`, jsonPost({ action: 'back', id: open.id, line }))
      if (!res.ok) { if (!res.signedOut) setBad(await failure(res)); return }
      setGood(WORDING.shelfBackDone); taken(open.id)
    } catch { setBad(WORDING.somethingWrong) } finally { setBusy(null) }
  }

  const lines = open?.check ? cardLines(open.check.card) : null
  return (
    <section aria-labelledby="plan-shelf" className="mb-6">
      <h3 id="plan-shelf" className={`${HEADING} mb-1`}>{WORDING.shelfTitle}{rows !== null && rows.length > 0 && ` (${rows.length})`}</h3>
      <p className={HELP} style={C.muted}>{WORDING.shelfHelp}</p>
      {unread && <p className={`${NOTE} mb-2`} style={C.warning}>{WORDING.shelfUnread} <button type="button" className="underline text-inherit" onClick={() => void load()}>{WORDING.shelfAgain}</button></p>}
      <Say good news={good} text={good === null ? null : <>{good}{next && <button type="button" className="block mt-2 underline text-inherit text-left" disabled={busy !== null} onClick={() => void onRead(next.id)}>{WORDING.shelfNext(next.title)}</button>}</>} className="mb-3" />
      <Say text={open === null ? bad : null} className="mb-3" />
      {rows !== null && rows.length === 0 && <p className="text-xs" style={C.muted}>{WORDING.shelfNone}</p>}
      <ul className="flex flex-col gap-2">
        {(rows ?? []).map(r => (
          <li key={r.id} className="px-4 py-3" style={C.row}>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                <p className="text-sm font-semibold text-white break-words">{r.title}</p>
                <p className="text-xs mt-1" style={C.gold}>{WORDING.shelfKind[r.kind]} · {WORDING.shelfScore(r.score)} · {WORDING.shelfMade(day(r.madeAt))}</p>
              </div>
              <button type="button" className={BUTTON} style={open?.id === r.id ? C.active : C.idle} disabled={busy !== null} aria-expanded={open?.id === r.id} onClick={() => { if (open?.id === r.id) close(); else void onRead(r.id) }}>
                {open?.id === r.id ? WORDING.shelfClose : WORDING.shelfRead}<span className="sr-only">: {r.title}</span>
              </button>
            </div>
            {opening === r.id && <p role="status" className="text-xs mt-3 text-white">{WORDING.shelfOpening}</p>}
            {open?.id === r.id && (
              <div ref={panel} tabIndex={-1} role="group" aria-label={open.title} className={`mt-4 rounded-xl ${FOCUS}`}>
                {open.against.length > 0 && (
                  <div className={`${NOTE} mb-4`} style={C.warning}><p className="text-inherit">{WORDING.shelfAgainst}</p><ul className="list-disc pl-5 mt-1">{open.against.map((p, i) => <li key={i}>{p}</li>)}</ul></div>
                )}
                {open.first && <p className={`${NOTE} mb-4`} style={C.warning}>{open.first}</p>}
                {lines && lines.warnings.length > 0 && <><h4 className={`${HEADING} mb-1`}>{lines.warningsTitle}</h4><ul className="list-disc pl-5 mb-4 text-xs text-white">{lines.warnings.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
                {open.check && <div className="mb-4"><Shown kind={open.kind} preview={open.check.preview} /></div>}
                {open.kind === 'document' && open.against.length === 0 && (
                  <div className="mb-4">
                    <label htmlFor="cs-shelf-owner" className={`${HEADING} block mb-1`}>{WORDING.ownerLabel}</label>
                    <select id="cs-shelf-owner" aria-describedby="cs-shelf-owner-help" className={FIELD} style={C.input} value={owner} disabled={busy !== null} onChange={e => setOwner(e.target.value as OwnerId)}>
                      <option value="" disabled>{WORDING.ownerChoose}</option>
                      {WORDING.ownerOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                    <p id="cs-shelf-owner-help" className="text-xs mt-1" style={C.muted}>{WORDING.ownerHelp}</p>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className={BUTTON} style={C.success} disabled={busy !== null || open.against.length > 0 || Boolean(open.first) || (open.kind === 'document' && owner === '')} onClick={() => void onPublish()}>{busy === 'publishing' ? WORDING.publishing : WORDING.publish}</button>
                  {line === null && <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null} onClick={() => setLine('')}>{WORDING.shelfBack}</button>}
                  {(open.against.length > 0 || bad !== null || onSite) && <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null} aria-expanded={onSite} onClick={() => setOnSite(o => !o)}>{WORDING.shelfOnSite}</button>}
                </div>
                <Say text={bad} className="mt-3" />
                {onSite && (
                  <div className="mt-4" role="group" aria-label={WORDING.shelfOnSite}>
                    <p className={`${HELP} mb-2`} style={C.warningText}>{WORDING.shelfOnSiteAsk}</p>
                    <button type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={() => void onOffList()}>{WORDING.shelfOnSiteSure}</button>
                  </div>
                )}
                {line !== null && (
                  <div className="mt-4">
                    <label htmlFor="cs-shelf-line" className={`${HEADING} block mb-1`}>{WORDING.shelfBackLabel}</label>
                    <textarea id="cs-shelf-line" autoFocus rows={3} maxLength={500} className={`${FIELD} mb-2`} style={C.input} value={line} disabled={busy !== null} onChange={e => setLine(e.target.value)} />
                    <button type="button" className={BUTTON} style={C.active} disabled={busy !== null || line.trim().length < 3} onClick={() => void onBack()}>{WORDING.shelfBackGo}</button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
