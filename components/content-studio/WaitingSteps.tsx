// The next step of every course, news item and film in the making, at the top of the Plan tab (PG1). Words come from WORDING.
import type { ContentWaiting } from '@/lib/content-waiting'
import { WORDING } from '@/lib/content-studio/wording'
import { BUTTON, C, HEADING, HELP, NOTE } from './styles'

const KINDS = ['courses', 'news', 'films'] as const
export default function WaitingSteps({ waiting }: { waiting: ContentWaiting }) {
  const steps = KINDS.flatMap(kind => (waiting[kind] ?? []).map((s, i) => ({ ...s, kind, key: `${kind}-${i}` }))), unread = KINDS.filter(kind => waiting[kind] === null)
  return (
    <section aria-labelledby="plan-waiting" className="mb-6">
      <h3 id="plan-waiting" className={`${HEADING} mb-1`}>{WORDING.waitingTitle}</h3>
      <p className={HELP} style={C.muted}>{WORDING.waitingHelp}</p>
      {unread.map(kind => <p key={kind} className={`${NOTE} mb-2`} style={C.warning}>{WORDING.waitingUnread[kind]}</p>)}
      {steps.length === 0 && unread.length === 0 && <p className="text-xs" style={C.muted}>{WORDING.waitingNone}</p>}
      <ul className="flex flex-col gap-2">
        {steps.map(s => (
          <li key={s.key} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <p className="text-sm font-semibold text-white break-words">{s.title}</p>
              <p className="text-xs mt-1" style={C.gold}>{WORDING.waitingKind[s.kind]} · {s.step}</p>
            </div>
            <a href={s.href} className={BUTTON} style={C.idle}>{WORDING.waitingOpen}<span className="sr-only">: {s.title}</span></a>
          </li>
        ))}
      </ul>
    </section>
  )
}
