// ONE question at a time on a page (MH4). A page that can lose unsaved work calls `useAsk(holds)` once, puts
// `question` under the tool row, gives `askLeave` to the tool row (`ask`) and sends every in-page press that would
// replace the work through `orAsk`. A new question takes the place of the one before it; a question about work that
// has since been saved or emptied is forgotten; the focus goes back to the pressed control (LeaveQuestion.tsx).
// `askPart` asks about ONE part of a page (a maker of the Studio): it stands only while that part still holds work.
// While the page holds work: reload, closing the tab and leaving the site ask with the browser's own words
// (`beforeunload`; no text of ours, nothing stored), and ANY link on the page that leaves it, the side menu's too,
// asks with this one question (a press listener on the document; the tool row asks for itself). The browser's
// Back button inside the admin area is a step the browser does not announce, so it is NOT asked.
// Client screens only: it holds state.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { WORDING } from '@/lib/content-studio/wording'
import LeaveQuestion from './LeaveQuestion'
import { leavesPage } from './leave'
import { asksBeforeLeaving } from './StudioTools'

type Asked = { run: () => void; from: HTMLElement | null; leave: boolean; part: string | null; n: number }
export type AskPart = (part: string, run: () => void, from?: HTMLElement | null) => void

/** True while the question still has something to ask about: the page holds work, or the named part of it does. */
export function stillAsks(asked: { part: string | null } | null, holds: boolean, partHolds?: (part: string) => boolean): boolean {
  if (asked === null) return false
  return asked.part !== null && partHolds ? partHolds(asked.part) : holds
}

export function useAsk(holds: boolean, partHolds?: (part: string) => boolean): { orAsk: (run: () => void, from?: HTMLElement | null) => void; askLeave: (run: () => void, from?: HTMLElement | null) => void; askPart: AskPart; question: ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null)
  const count = useRef(0)
  const live = stillAsks(asked, holds, partHolds)
  // Work that was saved or emptied is no longer asked about: without this the question came back at the next keystroke of new work.
  useEffect(() => { if (asked !== null && !live) setAsked(null) }, [asked, live])
  const ask = useCallback((run: () => void, from: HTMLElement | null, leave: boolean, part: string | null) => {
    count.current += 1
    setAsked({ run, from, leave, part, n: count.current })
  }, [])
  const orAsk = (run: () => void, from: HTMLElement | null = null) => { if (holds) ask(run, from, false, null); else run() }
  const askLeave = useCallback((run: () => void, from: HTMLElement | null = null) => ask(run, from, true, null), [ask])
  const askPart = useCallback<AskPart>((part, run, from = null) => ask(run, from, false, part), [ask])
  // Set when "Leave" was pressed on our own question, so the browser does not ask a second time.
  const leaving = useRef(false)
  useEffect(() => {
    if (!holds) return
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    const press = (event: MouseEvent) => {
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
  const question = asked !== null && live ? (
    <LeaveQuestion key={asked.n} from={asked.from} text={asked.leave ? WORDING.leaveUnsaved : WORDING.replaceUnsaved} go={asked.leave ? WORDING.leaveGo : WORDING.replaceGo}
      onStay={() => setAsked(null)} onLeave={() => { const run = asked.run; if (asked.leave) leaving.current = true; setAsked(null); run() }} />
  ) : null
  return { orAsk, askLeave, askPart, question }
}
