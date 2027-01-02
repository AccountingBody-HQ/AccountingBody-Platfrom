'use client'

// The "Due for review on this device" box on /practice-questions (D631–D633).
// It reads only this browser's review list (lib/practice-review.ts), and only
// when the visitor chose to keep results; nothing is sent. The server HTML has
// no box, so the page looks the same until something is due.

import { useEffect, useState } from 'react'
import Link from '@/components/QuietLink'
import { deviceStorage, isPracticeKeeping, tidyPracticeStorage } from '@/lib/practice-store'
import { DUE_BOX_SETS, dueBoxLine, dueSummary, type DueSet } from '@/lib/practice-review'

export const DUE_BOX_HEADING = 'Due for review on this device'

export default function ReviewDueBox() {
  const [due, setDue] = useState<{ total: number; sets: DueSet[] } | null>(null)
  useEffect(() => {
    const store = deviceStorage()
    if (!store) return
    tidyPracticeStorage(store)
    if (!isPracticeKeeping(store)) return
    const s = dueSummary(store, Date.now())
    if (s.total > 0) setDue(s)
  }, [])
  if (!due) return null
  return (
    <div className="mb-8 rounded-2xl border border-navy-200 bg-white shadow-sm p-5 md:p-6">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-3">
        <h2 className="font-display text-xl text-navy-950">{DUE_BOX_HEADING}</h2>
        <p className="text-sm text-slate-500">{dueBoxLine(due.total, due.sets.length)}</p>
      </div>
      <ul className="divide-y divide-slate-100">
        {due.sets.slice(0, DUE_BOX_SETS).map(s => (
          <li key={s.slug} className="flex items-center justify-between gap-4 py-2">
            <Link href={`/practice-questions/${s.slug}`} className="text-sm font-medium text-navy-950 hover:text-navy-700 underline-offset-2 hover:underline">
              {s.title || 'Practice set'}
            </Link>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-navy-50 text-navy-700 border border-navy-200 shrink-0">{s.n} due</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
