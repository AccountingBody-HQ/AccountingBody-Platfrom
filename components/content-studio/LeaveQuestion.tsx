// The ONE question asked before unsaved work is discarded (MH3): shown ON THE PAGE, by the tool row and by any
// in-page control that would replace the work (open another course, start a new one). "Stay" comes first and
// takes the focus, so a second press of Enter keeps the work. Text from WORDING. Client screens only.
import { WORDING } from '@/lib/content-studio/wording'
import { BUTTON, C } from './styles'

export default function LeaveQuestion({ text = WORDING.leaveUnsaved, go = WORDING.leaveGo, onStay, onLeave }: { text?: string; go?: string; onStay: () => void; onLeave: () => void }) {
  return (
    <div role="alertdialog" aria-label={text} className="rounded-xl p-4 mb-6 text-sm" style={C.warning}>
      <p className="mb-3 text-white">{text}</p>
      <div className="flex items-center gap-2">
        <button type="button" autoFocus className={BUTTON} style={C.active} onClick={onStay}>{WORDING.leaveStay}</button>
        <button type="button" className={BUTTON} style={C.idle} onClick={onLeave}>{go}</button>
      </div>
    </div>
  )
}
