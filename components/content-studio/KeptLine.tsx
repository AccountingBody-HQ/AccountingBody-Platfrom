// What stands under "Generate here" while an answer that was paid for waits for its check: what the next press does,
// and the one way to let the answer go (a page that hands in `ask` asks first: the answer cannot be got back).
import type { Ask } from './leave'
import type { AskAct } from './useAsk'
import { BUTTON, C } from './styles'
import { WORDING } from '@/lib/content-studio/wording'

export default function KeptLine({ text, onLetGo, ask }: { text: string; onLetGo: () => void; ask?: Ask | AskAct }) {
  return (
    <div className="rounded-xl p-3 mt-2 text-xs" style={C.warning}>
      <p className="text-inherit">{text}</p>
      <button type="button" className={`${BUTTON} mt-2`} style={C.idle} onClick={e => { if (ask) ask(onLetGo, e.currentTarget, { text: WORDING.letGoAsk, go: WORDING.letGo, stay: WORDING.letGoKeep }); else onLetGo() }}>{WORDING.letGo}</button>
    </div>
  )
}
