// ONE question at a time on a page (MH4). A page that can lose unsaved work calls `useAsk(holds)` once, puts
// `question` under the tool row, gives `askLeave` to the tool row (`ask`) and sends every in-page press that would
// replace the work through `orAsk`. A new question takes the place of the one before it; a question about work that
// has since been saved or emptied is forgotten; the focus goes back to the pressed control (LeaveQuestion.tsx).
// `askPart` asks about ONE part of a page (a maker of the Studio): it stands only while that part still holds work.
// While the page holds work: reload, closing the tab and leaving the site ask with the browser's own words
// (`beforeunload`; no text of ours, nothing stored), and a link on the page that opens HERE at another address, the
// side menu's too, asks with this one question (a press listener on the document; the tool row asks for itself). ML1: a control marked
// `data-leaves-page` leaves by code (the admin shell's "Log out"): its press is asked about the same way. The browser's
// Back button inside the admin area is a step the browser does not announce, so it is NOT asked.
// ML1: `askAct` asks about an ACT (delete, replace, approve, take a lesson away) with its own words; it is the SAME one
// question, shown where the page puts `questionAt(place)`, and it stands until it is answered, replaced or forgotten
// (M64: or until its place is no longer on the page).
// Client screens only: it holds state.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { WORDING } from '@/lib/content-studio/wording'
import LeaveQuestion from './LeaveQuestion'
import { leavesPage, type AskWords } from './leave'
import { asksBeforeLeaving } from './StudioTools'

type Asked = { run: () => void; from: HTMLElement | null; leave: boolean; part: string | null; words: AskWords | null; act: boolean; place: string | null; n: number }
export type AskAct = (run: () => void, from: HTMLElement | null, words: AskWords, place?: string) => void
export type AskPart = (part: string, run: () => void, from?: HTMLElement | null, words?: AskWords) => void
/** After "Leave" the browser's own question is off for this long; if the page is still there after it, the question is armed again. */
export const LEAVE_WAIT_MS = 4000

/** True while the question still has something to ask about: the page holds work, or the named part of it does. */
export function stillAsks(asked: { part: string | null; act?: boolean } | null, holds: boolean, partHolds?: (part: string) => boolean): boolean {
  if (asked === null) return false
  // A question about an act is not about held work: it stands until it is answered.
  if (asked.act) return true
  return asked.part !== null && partHolds ? partHolds(asked.part) : holds
}

export function useAsk(holds: boolean, partHolds?: (part: string) => boolean): { orAsk: (run: () => void, from?: HTMLElement | null) => void; askLeave: (run: () => void, from?: HTMLElement | null) => void; askPart: AskPart; askAct: AskAct; forget: (places?: readonly string[]) => void; question: ReactNode; questionAt: (place: string) => ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null)
  const count = useRef(0)
  const live = stillAsks(asked, holds, partHolds)
  // Work that was saved or emptied is no longer asked about: without this the question came back at the next keystroke of new work.
  useEffect(() => { if (asked !== null && !live) setAsked(null) }, [asked, live])
  const ask = useCallback((run: () => void, from: HTMLElement | null, leave: boolean, part: string | null, words: AskWords | null = null, act = false, place: string | null = null) => {
    count.current += 1
    setAsked({ run, from, leave, part, words, act, place, n: count.current })
  }, [])
  const orAsk = (run: () => void, from: HTMLElement | null = null) => { if (holds) ask(run, from, false, null); else run() }
  const askLeave = useCallback((run: () => void, from: HTMLElement | null = null) => ask(run, from, true, null), [ask])
  const askPart = useCallback<AskPart>((part, run, from = null, words) => ask(run, from, false, part, words ?? null), [ask])
  const askAct = useCallback<AskAct>((run, from, words, place) => ask(run, from, false, null, words, true, place ?? null), [ask])
  /** Takes a standing question about an ACT away (the page changed under it: another course, a call that started). M64: with `places`, only a question asked at one of them — a part of a page clears its own question, never another part's. */
  const forget = useCallback((places?: readonly string[]) => setAsked(a => (a !== null && a.act && (places === undefined || (a.place !== null && places.includes(a.place))) ? null : a)), [])
  // Set when "Leave" was pressed on our own question, so the browser does not ask a second time. ML1: set back after a
  // moment — if the browser did not leave after all, reload and closing the tab must ask again.
  const leaving = useRef(false)
  // ML1: true while a press that was asked about is made again after "Leave".
  const passing = useRef(false)
  useEffect(() => {
    if (!holds) return
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    const press = (event: MouseEvent) => {
      const act = event.target instanceof Element ? event.target.closest('[data-leaves-page]') : null
      if (act instanceof HTMLElement) {
        if (passing.current || event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        ask(() => { passing.current = true; try { act.click() } finally { passing.current = false } }, act, true, null)
        return
      }
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.closest('[data-asks-itself]')) return
      if (event.defaultPrevented || !asksBeforeLeaving(true, event) || !leavesPage(link.href, link.target, link.hasAttribute('download'), window.location.href)) return
      event.preventDefault()
      ask(() => window.location.assign(link.href), link, true, null)
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', press, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', press, true)
    }
  }, [holds, ask])
  const box = asked !== null && live ? (
    <LeaveQuestion key={asked.n} from={asked.from} text={asked.words?.text ?? (asked.leave ? WORDING.leaveUnsaved : WORDING.replaceUnsaved)} go={asked.words?.go ?? (asked.leave ? WORDING.leaveGo : WORDING.replaceGo)}
      stay={asked.words?.stay} danger={asked.words?.danger} after={asked.words?.after} small={asked.place !== null}
      onStay={() => setAsked(null)} onLeave={() => { const run = asked.run; if (asked.leave) { leaving.current = true; window.setTimeout(() => { leaving.current = false }, LEAVE_WAIT_MS) } setAsked(null); run() }} />
  ) : null
  const question = asked !== null && asked.place === null ? box : null
  // M64: a question asked at a place is drawn only there. `shown` is set when a part of the page asks for the question of
  // that place; a render of this page in which no part asked for it means the place is gone, and the question (which
  // nobody could see or answer) is taken away.
  const shown = useRef(false)
  const renders = useRef(0)
  shown.current = false
  renders.current += 1
  const turn = renders.current
  const questionAt = (place: string): ReactNode => { if (asked === null || asked.place !== place) return null; shown.current = true; return box }
  // After EVERY render of the page (`turn` is that render's number).
  useEffect(() => { if (asked !== null && asked.place !== null && !shown.current) setAsked(null) }, [asked, turn])
  return { orAsk, askLeave, askPart, askAct, forget, question, questionAt }
}
