import React from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import CourseTestPlayer from '@/components/course/CourseTestPlayer'
import { orderedAnew, shuffled } from './test-order'
vi.stubGlobal('React', React)

const seeded = (n: number) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648 }
const Q = (id: string, options: string[], correctIndex: number) => ({ id, type: 'multiple-choice' as const, questionText: `${id}?`, options, correctIndex, explanation: '' })
const ALL = Array.from({ length: 6 }, (_, i) => Q(`q${i}`, ['one', 'two', 'three', 'four'].map(w => `${w} ${i}`), i % 4))
describe('the order of a course\'s test (D635)', () => {
  it('no question is lost, and the right answer stays the right one wherever it stands', () => {
    for (let s = 1; s < 60; s++) {
      const out = orderedAnew(ALL, seeded(s)); expect(out.map(q => q.id).sort()).toEqual(ALL.map(q => q.id))
      for (const q of out) { const was = ALL.find(x => x.id === q.id)!; expect(q.options[q.correctIndex]).toBe(was.options[was.correctIndex]); expect([...q.options].sort()).toEqual([...was.options].sort()) }
    }
    expect(ALL[0].options[0]).toBe('one 0')
  })
  it('each try has another order, and the right answer has no favourite place', () => {
    const orders = new Set(Array.from({ length: 40 }, (_, s) => orderedAnew(ALL, seeded(s + 1)).map(q => q.id).join())); expect(orders.size).toBeGreaterThan(30)
    const places = [0, 0, 0, 0]; for (let s = 1; s <= 400; s++) places[orderedAnew([ALL[0]], seeded(s * 7919))[0].correctIndex] += 1; for (const n of places) expect(n).toBeGreaterThan(60)
    expect(shuffled([], seeded(1))).toEqual([])
  })
  it('options that speak of one another keep their order; so does a question without options, or without a right one', () => {
    for (const tied of ['All of the above', 'Both A and B', 'None of these', 'Option b', 'a and c']) expect(orderedAnew([Q('t', ['w', 'x', 'y', tied], 3)], seeded(5))[0].options).toEqual(['w', 'x', 'y', tied])
    expect(orderedAnew([Q('w', [], 0), Q('n', ['a1', 'b1'], -1)], seeded(3)).find(q => q.id === 'n')).toEqual(Q('n', ['a1', 'b1'], -1))
  })
  it('the server\'s page stands in the written order, and each new try is laid anew', () => {
    expect(renderToStaticMarkup(<CourseTestPlayer data={{ title: 'T', showTimer: false, showMap: true, theme: 'light', quizQuestions: ALL }} course={null} />)).toContain('q0?')
    const source = readFileSync('components/course/CourseTestPlayer.tsx', 'utf8'); expect(source).toContain('useEffect(() => { anew() }, [anew])'); expect(source).toContain('setScore(s); if (s === null) anew()')
  })
})
