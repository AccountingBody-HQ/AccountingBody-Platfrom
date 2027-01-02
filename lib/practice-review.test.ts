import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  BOX_DAYS, DAY_MS, DUE_BOX_SETS, MAX_REVIEW, MAX_TITLE, dueBoxLine, dueLine, dueRids, dueSummary, isRid,
  keptLine, keptTitle, readReview, recordSession,
} from './practice-review'
import { REVIEW_KEY, clearPracticeData, setPracticeKeeping, type StorageLike } from './practice-store'
import { reviewCode } from './quiz-data'
import ReviewDueBox, { DUE_BOX_HEADING } from '@/components/ReviewDueBox'
import { KEEP_BUTTON_TEXT, MOCK_KEPT_TEXT, keepOfferText } from './practice-keep'

;(globalThis as { React?: typeof React }).React = React

// D631–D633: spaced review on the visitor's device, opt-in. A fake Storage
// stands in for window.localStorage; it can be made to throw.
class FakeStorage implements StorageLike {
  map = new Map<string, string>()
  throwOn = new Set<'get' | 'set' | 'remove'>()
  get length() { return this.map.size }
  key(i: number) { return Array.from(this.map.keys())[i] ?? null }
  getItem(k: string) { if (this.throwOn.has('get')) throw new Error('blocked'); return this.map.has(k) ? (this.map.get(k) as string) : null }
  setItem(k: string, v: string) { if (this.throwOn.has('set')) throw new Error('QuotaExceededError'); this.map.set(k, String(v)) }
  removeItem(k: string) { if (this.throwOn.has('remove')) throw new Error('blocked'); this.map.delete(k) }
}
const keeper = () => { const s = new FakeStorage(); s.map.set('ab_practice_on', '1'); return s }
const NOW = Date.UTC(2026, 11, 19, 10, 0, 0)
const R1 = 'aaaaaaaaaaa1'
const R2 = 'aaaaaaaaaaa2'
const R3 = 'aaaaaaaaaaa3'
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('reviewCode (lib/quiz-data.ts)', () => {
  it('12 lower-case hex characters, the same for the same id, different for different ids', () => {
    const a = reviewCode('7b1c0a52-4f0e-4c55-9c1a-3d2c5e6f7a80')
    expect(a).toMatch(/^[0-9a-f]{12}$/)
    expect(reviewCode('7b1c0a52-4f0e-4c55-9c1a-3d2c5e6f7a80')).toBe(a)
    expect(isRid(a)).toBe(true)
    const many = new Set(Array.from({ length: 5000 }, (_, i) => reviewCode(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)))
    expect(many.size).toBe(5000)
  })
  it('the FNV-1a 64-bit reference values (first 12 hex)', () => {
    // FNV-1a 64 of "" = cbf29ce484222325; of "a" = af63dc4c8601ec8c.
    expect(reviewCode('')).toBe('cbf29ce48422')
    expect(reviewCode('a')).toBe('af63dc4c8601')
  })
})

describe('recordSession (Leitner boxes 1 / 3 / 7 / 21 days)', () => {
  it('without the keep choice nothing is written (null)', () => {
    const s = new FakeStorage()
    expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW)).toBeNull()
    expect(s.map.size).toBe(0)
  })

  it('a wrong answer → box 0, due in 1 day; returns how many wait; the title is kept', () => {
    const s = keeper()
    expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }, { rid: R2, right: true }, { rid: R3, right: false }], NOW)).toBe(2)
    const r = readReview(s)
    expect(r?.items).toStrictEqual({ [`set-a|${R1}`]: { b: 0, d: NOW + DAY_MS }, [`set-a|${R3}`]: { b: 0, d: NOW + DAY_MS } })
    expect(r?.titles).toStrictEqual({ 'set-a': 'Set A' })
  })

  it('a right answer to a due item moves it up a box: 3, 7, 21 days, then it is removed', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW)
    let t = NOW + DAY_MS
    for (const [box, days] of [[1, BOX_DAYS[1]], [2, BOX_DAYS[2]], [3, BOX_DAYS[3]]] as const) {
      expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: true }], t)).toBe(0)
      expect(readReview(s)?.items[`set-a|${R1}`]).toStrictEqual({ b: box, d: t + days * DAY_MS })
      t += days * DAY_MS
    }
    expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: true }], t)).toBe(0)
    expect(s.map.has(REVIEW_KEY)).toBe(false)
  })

  it('a right answer before it is due changes nothing; a wrong one sends it back to box 0', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW)
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: true }], NOW + DAY_MS)
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: true }], NOW + DAY_MS + 1000)
    expect(readReview(s)?.items[`set-a|${R1}`]).toStrictEqual({ b: 1, d: NOW + DAY_MS + 3 * DAY_MS })
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW + 2 * DAY_MS)
    expect(readReview(s)?.items[`set-a|${R1}`]).toStrictEqual({ b: 0, d: NOW + 3 * DAY_MS })
  })

  it('a right answer to a new question stores nothing; a bad code or slug is skipped', () => {
    const s = keeper()
    expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: true }, { rid: 'q1', right: false }, { rid: '', right: false }], NOW)).toBe(0)
    expect(s.map.has(REVIEW_KEY)).toBe(false)
    expect(recordSession(s, 'Bad Slug', 'x', [{ rid: R1, right: false }], NOW)).toBeNull()
  })

  it('at most 500 items: the ones due longest ago go first; titles of sets with no item go', () => {
    const s = keeper()
    recordSession(s, 'old-set', 'Old', [{ rid: R1, right: false }], NOW - 10 * DAY_MS)
    for (let i = 0; i < MAX_REVIEW; i++) {
      recordSession(s, 'big-set', 'Big', [{ rid: i.toString(16).padStart(12, '0'), right: false }], NOW + i)
    }
    const r = readReview(s)
    expect(Object.keys(r?.items ?? {})).toHaveLength(MAX_REVIEW)
    expect(r?.items[`old-set|${R1}`]).toBeUndefined()
    expect(r?.titles).toStrictEqual({ 'big-set': 'Big' })
  })

  it('long titles are cut to 160 characters', () => {
    expect(keptTitle('x'.repeat(200))).toHaveLength(MAX_TITLE)
    expect(keptTitle('  Short  ')).toBe('Short')
  })

  it('storage errors → null, never throws', () => {
    const s = keeper()
    s.throwOn.add('set')
    expect(recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW)).toBeNull()
  })
})

describe('reading the list', () => {
  const broken: Array<[string, unknown]> = [
    ['not JSON', '{'],
    ['wrong version', { v: 2, items: {}, titles: {} }],
    ['bad item key', { v: 1, items: { 'set-a|q1': { b: 0, d: NOW } }, titles: {} }],
    ['box 4', { v: 1, items: { [`set-a|${R1}`]: { b: 4, d: NOW } }, titles: {} }],
    ['bad due', { v: 1, items: { [`set-a|${R1}`]: { b: 0, d: 'x' } }, titles: {} }],
    ['title too long', { v: 1, items: {}, titles: { 'set-a': 'x'.repeat(161) } }],
    ['501 items', { v: 1, items: Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`s|${i.toString(16).padStart(12, '0')}`, { b: 0, d: NOW }])), titles: {} }],
  ]
  it.each(broken)('%s → null and the key is removed', (_n, value) => {
    const s = keeper()
    s.map.set(REVIEW_KEY, typeof value === 'string' ? value : JSON.stringify(value))
    expect(readReview(s)).toBeNull()
    expect(s.map.has(REVIEW_KEY)).toBe(false)
  })

  it('dueRids: only this set, only due, longest-due first', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'A', [{ rid: R2, right: false }], NOW)
    recordSession(s, 'set-a', 'A', [{ rid: R1, right: false }], NOW - 1000)
    recordSession(s, 'set-b', 'B', [{ rid: R3, right: false }], NOW)
    expect(dueRids(s, 'set-a', NOW)).toStrictEqual([])
    expect(dueRids(s, 'set-a', NOW + DAY_MS)).toStrictEqual([R1, R2])
    expect(dueRids(s, 'set-a', NOW + DAY_MS - 1000)).toStrictEqual([R1])
    expect(dueRids(new FakeStorage(), 'set-a', NOW)).toStrictEqual([])
  })

  it('dueSummary: total and sets, most due first', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'A', [{ rid: R1, right: false }], NOW)
    recordSession(s, 'set-b', 'B', [{ rid: R2, right: false }, { rid: R3, right: false }], NOW)
    expect(dueSummary(s, NOW)).toStrictEqual({ total: 0, sets: [] })
    expect(dueSummary(s, NOW + DAY_MS)).toStrictEqual({ total: 3, sets: [{ slug: 'set-b', title: 'B', n: 2 }, { slug: 'set-a', title: 'A', n: 1 }] })
  })

  it('Forget and Stop keeping remove the list', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'A', [{ rid: R1, right: false }], NOW)
    expect(clearPracticeData(s)).toBe(true)
    expect(s.map.has(REVIEW_KEY)).toBe(false)
    recordSession(s, 'set-a', 'A', [{ rid: R1, right: false }], NOW)
    expect(setPracticeKeeping(s, false)).toBe(true)
    expect(s.map.size).toBe(0)
  })

  it('stores only set slugs, 12-character codes, boxes, times and set titles — no question text, no answers', () => {
    const s = keeper()
    recordSession(s, 'set-a', 'Set A', [{ rid: R1, right: false }], NOW)
    expect(s.map.get(REVIEW_KEY)).toBe(JSON.stringify({ v: 1, items: { [`set-a|${R1}`]: { b: 0, d: NOW + DAY_MS } }, titles: { 'set-a': 'Set A' } }))
  })
})

describe('wording (D332: approved with the pictures)', () => {
  it('the exact lines', () => {
    expect(dueLine(1)).toBe('1 question from this set is due for review on this device.')
    expect(dueLine(3)).toBe('3 questions from this set are due for review on this device.')
    expect(keptLine(1)).toBe('Kept on this device. 1 question will come back for review from tomorrow.')
    expect(keptLine(4)).toBe('Kept on this device. 4 questions will come back for review from tomorrow.')
    expect(keptLine(0)).toBe('Kept on this device. Nothing from this session needs review.')
    expect(dueBoxLine(1, 1)).toBe('1 question in 1 set')
    expect(dueBoxLine(7, 3)).toBe('7 questions in 3 sets')
    expect(DUE_BOX_HEADING).toBe('Due for review on this device')
    expect(DUE_BOX_SETS).toBe(5)
    expect(KEEP_BUTTON_TEXT).toBe('Keep my results on this device')
    expect(keepOfferText(true)).toBe('Keep your results on this device? Your last score will show next time, and the questions you got wrong will come back for review over the next few weeks. They stay in this browser only; nothing is sent to us.')
    expect(keepOfferText(false)).toBe('Keep your results on this device? Your last result will show next time. It stays in this browser only; nothing is sent to us.')
    expect(MOCK_KEPT_TEXT).toBe('Kept on this device.')
  })
})

describe('where it shows', () => {
  it('the box renders nothing on the server (read after mount), and sits at the top of the practice content', () => {
    expect(renderToStaticMarkup(createElement(ReviewDueBox))).toBe('')
    const page = read('app/practice-questions/page.tsx')
    expect(page).toContain("import ReviewDueBox from '@/components/ReviewDueBox'")
    expect(page.indexOf('<ReviewDueBox />')).toBeGreaterThan(page.indexOf('<section id="practice-content"'))
    expect(page.indexOf('<ReviewDueBox />')).toBeLessThan(page.indexOf('{/* FILTER SIDEBAR */}'))
    const box = read('components/ReviewDueBox.tsx')
    expect(box.startsWith("'use client'")).toBe(true)
    expect(box).toContain('if (!isPracticeKeeping(store)) return')
    expect(box).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage/)
  })

  it('the quiz: the order stays fully random (D635); the due note only for kept results, before the progress bar; the offer after the score', () => {
    const src = read('components/QuizRenderer.tsx')
    expect(src).toContain('const indices = shuffle(qs.map((_, i) => i)).slice(0, Math.min(10, qs.length))')
    expect(src).toContain('const entries = shuffle(indices).map(i => {')
    expect(src).not.toContain('dueFirst')
    expect(src).toContain('setDueNow(store && isPracticeKeeping(store) ? dueRids(store, setSlug as string, Date.now()).filter(r => codes.has(r)).length : 0)')
    const line = '{!submitted && dueNow > 0 && <p className="text-sm text-navy-700 -mt-3 mb-6">{dueLine(dueNow)}</p>}'
    expect(src).toContain(line)
    expect(src.indexOf(line)).toBeLessThan(src.indexOf('<QuizProgress'))
    expect(src.indexOf('{/* SCORE BANNER */}')).toBeLessThan(src.indexOf('{/* KEEP RESULTS ON THIS DEVICE (opt-in, D633) */}'))
    expect(src.indexOf('{/* KEEP RESULTS ON THIS DEVICE (opt-in, D633) */}')).toBeLessThan(src.indexOf('{/* TOPIC BREAKDOWN */}'))
    expect(src).toContain('{submitted && gradedTotal > 0 && setSlug && (')
    expect(src).toContain('{keepOfferText(qtype !== \'scenario\')}')
    expect(src).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage/)
    // Scenario sets keep their score only.
    expect(src).toContain('setWaiting(isScenario ? 0 : recordSession(store, setSlug, setTitle ?? \'\', sessionAnswers(selected, answers), now))')
  })

  it('the course sidebar keeps open chapters for the tab only and removes the old lasting copy', () => {
    const src = read('components/course/CourseSidebar.tsx')
    expect(src).toContain('try { sessionStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* storage blocked */ }')
    expect(src).toContain("try { stored = sessionStorage.getItem(storageKey) } catch { /* storage blocked */ }")
    expect(src).toContain('try { localStorage.removeItem(storageKey) } catch { /* storage blocked */ }')
    expect(src.split('localStorage').length - 1).toBe(1)
  })
})
