// Pure helpers of the box at the top of the planner (CW5): what the owner has to do next, and nothing else. It reads the
// same answer of the server as stage 6 does (quality-view.ts). Runs in the browser; nothing is asked or kept here.
import { chaptersWords } from '@/lib/lesson-numbers'
import type { QualityView } from './quality-view'

/** `read`: a part is written and checked; `publish`: it is signed already; `rest`: some chapters are out and nothing waits; `live`: all is out; `making`: a first part is still being made. */
export type OwnerStep = 'read' | 'publish' | 'rest' | 'live' | 'making'
export interface ReadingPart { kind: 'lesson' | 'test'; key: string; title: string; summary: string }

export function ownerStep(view: QualityView): OwnerStep {
  const all = view.part.chapters.length, some = view.part.live > 0 && view.part.live < all
  if (view.live.on) return some ? 'rest' : 'live'
  if (view.ready) return view.signoff?.current ? 'publish' : 'read'
  return some ? 'rest' : 'making'
}

/** What goes out next, in words: "Chapter 2: its title", "Chapters 2 to 3", or null for a whole course that has no part out yet. */
export function partName(view: Pick<QualityView, 'part'>): string | null {
  const { chapters, next, live } = view.part, last = next ?? chapters.length, first = live + 1
  if (chapters.length === 0 || (live === 0 && next === null)) return null
  if (first >= last) return `${chaptersWords(1).replace('1', String(last))}: ${chapters[last - 1] ?? ''}`
  return chaptersWords(last).replace('1', String(first))
}

/** The lessons and then the tests of what goes out next, in the order in which they are read; those that visitors have are left out. */
export function readingOf(view: Pick<QualityView, 'lessons' | 'items' | 'short'>): ReadingPart[] {
  return [
    ...view.lessons.filter(l => !l.live).map(l => ({ kind: 'lesson' as const, key: l.key, title: l.title, summary: view.short.find(s => s.title === l.title)?.summary ?? '' })),
    ...view.items.filter(i => i.made && !i.live).map(i => ({ kind: 'test' as const, key: i.key, title: i.title, summary: '' })),
  ]
}
