// The ONE question asked before unsaved work is discarded (MH3): shown ON THE PAGE, by the tool row and by any
// in-page control that would replace the work (open another course, start a new one). "Stay" comes first and
// takes the focus, so a second press of Enter keeps the work, and Escape keeps it too. The question is named by its
// own paragraph (aria-labelledby), so a screen reader says the sentence once. Text from WORDING. Client screens only.
// MH4: `QuestionBox` is the frame of every question that stands on a page (this one and stage 4's of the planner).
// ML1: the box is a named GROUP on the page, not a dialog: it does not trap the focus and the page behind it stays usable.
// When the question leaves the page the focus goes back to the control that was pressed, when that control is still
// on the page and usable and nothing else has taken the focus. Give the box a new `key` for each new question, so "Stay" takes the focus again.
import { useEffect, useId, useState, type ReactNode } from 'react'
import { WORDING } from '@/lib/content-studio/wording'
import { focusGoesBack } from './leave'
import { BUTTON, C } from './styles'

export function QuestionBox({ text, from = null, small = false, after, onStay, children }: { text: string; from?: HTMLElement | null; small?: boolean; after?: string; onStay: () => void; children?: ReactNode }) {
  const id = useId()
  // Read once, as the question comes and before "Stay" takes the focus: the pressed control when the caller gave it, else whatever held the focus.
  const [back] = useState<Element | null>(() => from ?? (typeof document === 'undefined' ? null : document.activeElement))
  useEffect(() => () => {
    if (back instanceof HTMLElement && focusGoesBack(back as HTMLElement & { disabled?: boolean }, document.activeElement, document.body)) back.focus()
    // ML1: when the pressed control is off or gone as the question leaves (after a confirmed act, mostly), the focus goes to a named place, never to the top of the page.
    else if (after && (document.activeElement === null || document.activeElement === document.body)) document.getElementById(after)?.focus()
  }, [back, after])
  return (
    <div role="group" aria-labelledby={id} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onStay() } }} className={small ? 'rounded-xl p-3' : 'rounded-xl p-4 mb-6 text-sm'} style={C.warning}>
      <p id={id} className={small ? 'text-xs mb-2 text-white' : 'mb-3 text-white'}>{text}</p>
      {children}
    </div>
  )
}

export default function LeaveQuestion({ text = WORDING.leaveUnsaved, go = WORDING.leaveGo, stay = WORDING.leaveStay, danger = false, small = false, after, from = null, onStay, onLeave }: { text?: string; go?: string; stay?: string; danger?: boolean; small?: boolean; after?: string; from?: HTMLElement | null; onStay: () => void; onLeave: () => void }) {
  return (
    <QuestionBox text={text} from={from} small={small} after={after} onStay={onStay}>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" autoFocus className={BUTTON} style={C.active} onClick={onStay}>{stay}</button>
        <button type="button" className={BUTTON} style={danger ? C.danger : C.idle} onClick={onLeave}>{go}</button>
      </div>
    </QuestionBox>
  )
}
