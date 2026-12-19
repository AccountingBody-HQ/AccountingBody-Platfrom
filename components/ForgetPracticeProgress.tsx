'use client'

// The cookie page's simple, free ways to remove the practice and mock-exam
// progress kept on this device (lib/practice-store.ts, lib/practice-review.ts),
// and to choose whether results are kept (opt-in, D633). They change only
// those keys; no request is made.

import { useEffect, useState } from 'react'
import { clearPracticeData, deviceStorage, isPracticeKeeping, setPracticeKeeping, tidyPracticeStorage, type StorageLike } from '@/lib/practice-store'

export const FORGET_BUTTON_TEXT = 'Forget my practice results on this device'
export const FORGET_DONE_TEXT = 'Your practice results on this device have been removed.'
export const FORGET_FAILED_TEXT = "This device's storage could not be changed. You can clear this website's data in your browser settings."
export const STOP_BUTTON_TEXT = 'Stop keeping my practice results on this device'
export const START_BUTTON_TEXT = 'Keep my practice results on this device'
export const STOP_DONE_TEXT = 'Your practice results will not be kept on this device, and the saved ones have been removed.'
export const START_DONE_TEXT = 'Your practice results will be kept on this device from now on.'

/** Clears the practice data and returns the line to show. */
export function forgetPracticeMessage(storage: StorageLike | null): string {
  return storage && clearPracticeData(storage) ? FORGET_DONE_TEXT : FORGET_FAILED_TEXT
}

/** Starts (on=true) or stops keeping results and returns the line to show. */
export function keepingChoiceMessage(storage: StorageLike | null, on: boolean): string {
  if (!storage || !setPracticeKeeping(storage, on)) return FORGET_FAILED_TEXT
  return on ? START_DONE_TEXT : STOP_DONE_TEXT
}

export default function ForgetPracticeProgress() {
  const [message, setMessage] = useState('')
  // Read after mount; the server HTML shows "Keep my practice results…".
  const [on, setOn] = useState(false)
  useEffect(() => {
    const store = deviceStorage()
    if (store) tidyPracticeStorage(store)
    setOn(!!store && isPracticeKeeping(store))
  }, [])
  const toggle = () => {
    const store = deviceStorage()
    setMessage(keepingChoiceMessage(store, !on))
    setOn(!!store && isPracticeKeeping(store))
  }
  return (
    <div className="-mt-6 mb-10">
      <div className="flex flex-wrap gap-4">
        <button type="button" onClick={() => setMessage(forgetPracticeMessage(deviceStorage()))}
          className="inline-flex items-center h-10 px-5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:border-navy-300 transition-colors">
          {FORGET_BUTTON_TEXT}
        </button>
        <button type="button" onClick={toggle}
          className="inline-flex items-center h-10 px-5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:border-navy-300 transition-colors">
          {on ? STOP_BUTTON_TEXT : START_BUTTON_TEXT}
        </button>
      </div>
      <p className="text-xs text-slate-500 mt-3" aria-live="polite">{message}</p>
    </div>
  )
}
