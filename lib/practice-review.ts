// lib/practice-review.ts — spaced review on the visitor's device (D631, D632,
// D633). Kept only after the visitor chooses "Keep my results on this device"
// (lib/practice-store.ts isPracticeKeeping); nothing is sent to the site.
//
// One key, `ab_review_v1` = { v: 1, items: { "<set slug>|<question code>":
// { b: box 0–3, d: due time in ms } }, titles: { "<set slug>": "<set title>" } }.
// A question code is the 12-character `rid` the page gives each question
// (lib/quiz-data.ts), never its text. Leitner boxes: a wrong answer → box 0,
// due in 1 day; a right answer to a DUE item → the next box, due in 3, 7 or
// 21 days; a right answer in box 3 → removed. Due questions are only noted on
// the set page; they are never put first (the order stays random, D635). A right answer to a question
// not in the list stores nothing. At most 500 items: the ones due longest ago
// go first. Every function takes a Storage-like object and never throws.

import { REVIEW_KEY, isPracticeKeeping, type StorageLike } from '@/lib/practice-store'

export const MAX_REVIEW = 500
export const DAY_MS = 24 * 60 * 60 * 1000
/** Days until due for boxes 0, 1, 2, 3. */
export const BOX_DAYS = [1, 3, 7, 21] as const
export const MAX_TITLE = 160
/** How many sets the "Due for review" box links to. */
export const DUE_BOX_SETS = 5

export interface ReviewItem { b: number; d: number }
export interface ReviewData { v: 1; items: Record<string, ReviewItem>; titles: Record<string, string> }
export interface SessionAnswer { rid: string; right: boolean }
export interface DueSet { slug: string; title: string; n: number }

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const RID = /^[0-9a-f]{12}$/
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

export const isReviewSlug = (x: unknown): x is string => typeof x === 'string' && x.length <= 200 && SLUG.test(x)
export const isRid = (x: unknown): x is string => typeof x === 'string' && RID.test(x)
export const itemKey = (setSlug: string, rid: string) => `${setSlug}|${rid}`

function checkItem(k: string, x: unknown): boolean {
  const bar = k.indexOf('|')
  if (bar < 1 || !isReviewSlug(k.slice(0, bar)) || !isRid(k.slice(bar + 1))) return false
  return isObj(x) && Number.isInteger(x.b) && (x.b as number) >= 0 && (x.b as number) <= 3
    && typeof x.d === 'number' && Number.isFinite(x.d) && x.d > 0
}

function checkReview(x: unknown): x is ReviewData {
  if (!isObj(x) || x.v !== 1 || !isObj(x.items) || !isObj(x.titles)) return false
  const items = Object.entries(x.items)
  if (items.length > MAX_REVIEW || !items.every(([k, v]) => checkItem(k, v))) return false
  return Object.entries(x.titles).every(([k, t]) => isReviewSlug(k) && typeof t === 'string' && t.length <= MAX_TITLE)
}

/** The review list, or null when none is kept. A broken one is removed. */
export function readReview(storage: StorageLike): ReviewData | null {
  let raw: string | null
  try { raw = storage.getItem(REVIEW_KEY) } catch { return null }
  if (raw === null) return null
  let x: unknown = null
  try { x = JSON.parse(raw) } catch { /* broken: removed below */ }
  if (checkReview(x)) return x
  try { storage.removeItem(REVIEW_KEY) } catch { /* storage blocked */ }
  return null
}

/** The set's title as kept: trimmed, at most 160 characters. */
export function keptTitle(title: string): string {
  const t = title.trim()
  return t.length <= MAX_TITLE ? t : `${t.slice(0, MAX_TITLE - 1)}…`
}

/**
 * Records one submitted session of a set. Returns how many of its questions
 * are now waiting for review (the wrong ones), or null when nothing was
 * written (results not kept, a bad slug, or storage refused it).
 */
export function recordSession(storage: StorageLike, setSlug: string, setTitle: string, answers: SessionAnswer[], now: number): number | null {
  if (!isPracticeKeeping(storage) || !isReviewSlug(setSlug)) return null
  const old = readReview(storage)
  const items: Record<string, ReviewItem> = { ...(old?.items ?? {}) }
  let waiting = 0
  for (const a of answers) {
    if (!isRid(a.rid)) continue
    const k = itemKey(setSlug, a.rid)
    const it = items[k]
    if (!a.right) {
      items[k] = { b: 0, d: now + BOX_DAYS[0] * DAY_MS }
      waiting++
    } else if (it && it.d <= now) {
      if (it.b >= 3) delete items[k]
      else items[k] = { b: it.b + 1, d: now + BOX_DAYS[it.b + 1] * DAY_MS }
    }
  }
  const kept = Object.entries(items).sort((x, y) => y[1].d - x[1].d).slice(0, MAX_REVIEW)
  const nextItems = Object.fromEntries(kept)
  const slugs = new Set(kept.map(([k]) => k.slice(0, k.indexOf('|'))))
  const titles: Record<string, string> = {}
  for (const [s, t] of Object.entries(old?.titles ?? {})) if (slugs.has(s)) titles[s] = t
  if (slugs.has(setSlug) && setTitle.trim()) titles[setSlug] = keptTitle(setTitle)
  try {
    if (kept.length === 0) storage.removeItem(REVIEW_KEY)
    else storage.setItem(REVIEW_KEY, JSON.stringify({ v: 1, items: nextItems, titles }))
    return waiting
  } catch {
    return null
  }
}

/** The question codes of this set that are due now, longest-due first. */
export function dueRids(storage: StorageLike, setSlug: string, now: number): string[] {
  const r = readReview(storage)
  if (!r) return []
  const pre = `${setSlug}|`
  return Object.entries(r.items)
    .filter(([k, it]) => k.startsWith(pre) && it.d <= now)
    .sort((x, y) => x[1].d - y[1].d)
    .map(([k]) => k.slice(pre.length))
}

/** Everything due now: the question count and the sets (most due first, then longest-due first). */
export function dueSummary(storage: StorageLike, now: number): { total: number; sets: DueSet[] } {
  const r = readReview(storage)
  if (!r) return { total: 0, sets: [] }
  const per = new Map<string, { n: number; first: number }>()
  let total = 0
  for (const [k, it] of Object.entries(r.items)) {
    if (it.d > now) continue
    const slug = k.slice(0, k.indexOf('|'))
    const p = per.get(slug) ?? { n: 0, first: it.d }
    p.n++; p.first = Math.min(p.first, it.d)
    per.set(slug, p)
    total++
  }
  const sets = Array.from(per.entries())
    .sort((x, y) => y[1].n - x[1].n || x[1].first - y[1].first)
    .map(([slug, p]) => ({ slug, title: r.titles[slug] ?? '', n: p.n }))
  return { total, sets }
}

// ── wording (D332: exact texts approved with the pictures) ──
const qs = (n: number) => (n === 1 ? '1 question' : `${n} questions`)

/**
 * Above the quiz: "{n} questions from this set are due for review on this device."
 * A note only: the session order stays fully random (owner, D635).
 */
export function dueLine(n: number): string {
  return `${qs(n)} from this set ${n === 1 ? 'is' : 'are'} due for review on this device.`
}

/** After a kept session. */
export function keptLine(waiting: number): string {
  return waiting > 0
    ? `Kept on this device. ${qs(waiting)} will come back for review from tomorrow.`
    : 'Kept on this device. Nothing from this session needs review.'
}

/** The "Due for review on this device" box: "{n} questions in {m} sets". */
export function dueBoxLine(total: number, sets: number): string {
  return `${qs(total)} in ${sets === 1 ? '1 set' : `${sets} sets`}`
}
