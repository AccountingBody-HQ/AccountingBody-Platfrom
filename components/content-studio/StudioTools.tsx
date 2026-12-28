// The Content Studio's heading and its ONE tool row (D1048, the owner's order D1051): shown at the top of
// the Studio and of each course tool's page, so every production tool is reached from one place. On the
// Studio the six tabs switch in the page (`onTab`); everywhere else, and for the course tools, an entry is
// a link that LEAVES the page: in the Studio such an entry carries an arrow, and when the page says it holds
// work that is not saved (`unsaved`) the row asks before the link is followed. The question stands ON THE PAGE
// under the row (MH3), not in the browser's own dialog: it cannot be blocked, and the first button is "stay".
// MH4: a page that asks questions of its own gives `ask` (useAsk.tsx), and the row hands its question to it, so
// ONE question stands at a time; without `ask` the row shows its own.
// All text comes from WORDING. Use this file only from a client screen: it holds state and click handlers.
import { useEffect, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { ArrowRight, Layers } from 'lucide-react'
import { WORDING } from '@/lib/content-studio/wording'
import { ADMIN_COLORS } from '@/lib/admin-theme'
import { BUTTON, C } from './styles'
import { studioTools, type StudioTab, type StudioToolId, type TabMark } from './tools'
import LeaveQuestion from './LeaveQuestion'

/** True when a plain press on a link should first ask: there is unsaved work, and the press would leave this page (not open a new tab or window). */
export function asksBeforeLeaving(unsaved: boolean, press: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return unsaved && press.button === 0 && !press.metaKey && !press.ctrlKey && !press.shiftKey && !press.altKey
}

/** The mark beside a tab's or a form's name: a sign for the eye and, after a comma, the words for a screen reader (ML1: without the comma the name ran into the words). */
export function Mark({ mark }: { mark?: TabMark }) {
  if (!mark) return null
  const sign = { work: '•', message: '!', both: '•!' }[mark]
  const words = { work: WORDING.tabHolds, message: WORDING.tabMessage, both: WORDING.tabBoth }[mark]
  return (
    <>
      <span aria-hidden="true">{sign}</span>
      <span className="sr-only">{`, ${words}`}</span>
    </>
  )
}

export default function StudioTools({ base, current, onTab, unsaved = false, ask, marks }: { base: string; current: StudioToolId; onTab?: (tab: StudioTab) => void; unsaved?: boolean; ask?: (run: () => void, from: HTMLElement) => void; marks?: Partial<Record<StudioTab, TabMark>> }) {
  const tools = studioTools(base)
  const inStudio = tools.some(tool => tool.id === current && tool.tab !== null)
  const [leaveTo, setLeaveTo] = useState<{ href: string; from: HTMLElement; n: number } | null>(null)
  // Work that was saved or emptied is no longer asked about: without this the question came back at the next keystroke of new work.
  useEffect(() => { if (!unsaved) setLeaveTo(null) }, [unsaved])
  const leave = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!asksBeforeLeaving(unsaved, event)) return
    event.preventDefault()
    const from = event.currentTarget
    if (ask) ask(() => window.location.assign(href), from)
    else setLeaveTo(was => ({ href, from, n: (was?.n ?? 0) + 1 }))
  }
  const entries = tools.map(tool => {
          const tab = tool.tab
          const active = tool.id === current
          const entry = tab && onTab ? (
            <button key={tool.id} type="button" aria-current={active ? 'page' : undefined} className={BUTTON} style={active ? C.active : C.idle} onClick={() => onTab(tab)}>
              {tool.label}
              <Mark mark={marks?.[tab]} />
            </button>
          ) : (
            <Link key={tool.id} href={tool.href} aria-current={active ? 'page' : undefined} className={BUTTON} style={active ? C.active : C.idle} onClick={active ? undefined : leave(tool.href)}>
              {tool.label}
              {onTab && <ArrowRight size={12} aria-hidden="true" />}
            </Link>
          )
          return { own: tab !== null, entry }
  })
  return (
    <>
      <div className="flex items-center gap-3 mb-2">
        <Layers size={22} style={C.gold} />
        <h1 className="text-2xl font-bold text-white">{WORDING.pageTitle}</h1>
      </div>
      {inStudio && <p className="text-sm mb-6" style={C.muted}>{WORDING.pageIntro}</p>}
      <nav aria-label={WORDING.toolsLabel} data-asks-itself="" className={`flex items-center gap-2 mb-6 flex-wrap${inStudio ? '' : ' mt-4'}`}>
        {entries.filter(e => e.own).map(e => e.entry)}
        {/* The course tools and the News desk stand apart from the Studio's own six, and wrap to the next line together. */}
        <span className="flex items-center gap-2 flex-wrap">
          <span aria-hidden="true" className="self-stretch w-px mx-1" style={{ background: ADMIN_COLORS.borderLight }} />
          {entries.filter(e => !e.own).map(e => e.entry)}
        </span>
      </nav>
      {leaveTo !== null && unsaved && <LeaveQuestion key={leaveTo.n} from={leaveTo.from} onStay={() => setLeaveTo(null)} onLeave={() => window.location.assign(leaveTo.href)} />}
    </>
  )
}
