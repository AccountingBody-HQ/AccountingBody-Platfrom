// What a maker says after a press (PA5): the box stands on the page from the start, so a screen reader hears what comes into it.
// The button that was pressed is off or gone by then and the focus is nowhere: it goes to the sentence, never away from
// somebody who is typing, and never into a tab that is not open. Client screens only.
import { useEffect, useRef, type ReactNode } from 'react'
import { C, FOCUS, NOTE } from './styles'

export default function Say({ text, news = text, good = false, className = '' }: { text: ReactNode; /** What tells one message from the next, when `text` is more than a sentence. */ news?: unknown; good?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const says = text !== null && text !== undefined && text !== false && text !== ''
  useEffect(() => {
    if (says && box.current !== null && box.current.offsetParent !== null && document.activeElement === document.body) box.current.focus()
  }, [says, news])
  return (
    <div ref={box} aria-live="polite" tabIndex={-1} className={FOCUS}>
      {says && <div className={`${NOTE} ${className}`} style={good ? C.success : C.danger}>{text}</div>}
    </div>
  )
}

/** The state of the work for somebody who cannot see it change: what is being done now, or what the check found. */
export function Heard({ text }: { text: string }) {
  return <p role="status" className="sr-only">{text}</p>
}
