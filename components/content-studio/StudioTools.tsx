// The Content Studio's heading and its ONE tool row (D1048, the owner's order D1051): shown at the top of
// the Studio and of each course tool's page, so every production tool is reached from one place. On the
// Studio the six tabs switch in the page (`onTab`); everywhere else, and for the course tools, an entry is
// a link. All text comes from WORDING.
import Link from 'next/link'
import { Layers } from 'lucide-react'
import { WORDING } from '@/lib/content-studio/wording'
import { BUTTON, C } from './styles'
import { studioTools, type StudioTab, type StudioToolId } from './tools'

export default function StudioTools({ base, current, onTab }: { base: string; current: StudioToolId; onTab?: (tab: StudioTab) => void }) {
  return (
    <>
      <div className="flex items-center gap-3 mb-2">
        <Layers size={22} style={C.gold} />
        <h1 className="text-2xl font-bold text-white">{WORDING.pageTitle}</h1>
      </div>
      <p className="text-sm mb-6" style={C.muted}>{WORDING.pageIntro}</p>
      <nav aria-label={WORDING.toolsLabel} className="flex items-center gap-2 mb-6 flex-wrap">
        {studioTools(base).map(tool => {
          const tab = tool.tab
          const active = tool.id === current
          return tab && onTab ? (
            <button key={tool.id} type="button" aria-current={active ? 'page' : undefined} className={BUTTON} style={active ? C.active : C.idle} onClick={() => onTab(tab)}>
              {tool.label}
            </button>
          ) : (
            <Link key={tool.id} href={tool.href} aria-current={active ? 'page' : undefined} className={BUTTON} style={active ? C.active : C.idle}>
              {tool.label}
            </Link>
          )
        })}
      </nav>
    </>
  )
}
