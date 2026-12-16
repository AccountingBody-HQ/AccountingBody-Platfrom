// W3-5b (D575): the lesson page itself: a moved Bookkeeping lesson's old address gives a permanent (308)
// forward to its new one; any other unknown lesson is still a 404; a found lesson never forwards.
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// vitest compiles JSX with the classic runtime, which needs React in scope.
(globalThis as { React?: unknown }).React = React

const reads = vi.hoisted(() => ({ lesson: vi.fn() }))
vi.mock('@/lib/coursesNew', () => ({
  getPublicLessonData: reads.lesson,
  getCourseBySlug: vi.fn(),
  getPublishedCourses: vi.fn(async () => []),
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))

import LessonPage from '@/app/free-courses/[slug]/learn/[lessonSlug]/page'

const BK = 'bookkeeping-essentials-recording-financial-transactions'
const call = (slug: string, lessonSlug: string) => LessonPage({ params: Promise.resolve({ slug, lessonSlug }) })
async function digestOf(p: Promise<unknown>): Promise<string> {
  try { await p } catch (e) { return String((e as { digest?: string }).digest ?? (e as Error).message) }
  return 'rendered'
}

describe('the lesson page', () => {
  const found = { course: { slug: BK }, lesson: { slug: 'x' } }
  beforeEach(() => {
    reads.lesson.mockReset()
    // After migration 0046: only the new addresses are lessons.
    reads.lesson.mockImplementation(async (_c: string, l: string) => (l.startsWith(`${BK}-ch`) && l !== `${BK}-ch99-l1` ? found : null))
  })
  it('an old Bookkeeping address forwards permanently to its new one', async () => {
    expect(await digestOf(call(BK, 'test-3-ch1-l1'))).toBe(`NEXT_REDIRECT;replace;/free-courses/${BK}/learn/${BK}-ch1-l1;308;`)
    expect(await digestOf(call(BK, 'test-3-ch18-l1'))).toBe(`NEXT_REDIRECT;replace;/free-courses/${BK}/learn/${BK}-ch18-l1;308;`)
    expect(reads.lesson).toHaveBeenCalledWith(BK, 'test-3-ch1-l1')
    expect(reads.lesson).toHaveBeenCalledWith(BK, `${BK}-ch1-l1`)
  })
  it('an old-style address whose new address is not a lesson is a plain 404, not a forward', async () => {
    expect(await digestOf(call(BK, 'test-3-ch99-l1'))).toBe('NEXT_HTTP_ERROR_FALLBACK;404')
  })
  it('any other unknown lesson is still not found', async () => {
    expect(await digestOf(call(BK, 'no-such-lesson'))).toBe('NEXT_HTTP_ERROR_FALLBACK;404')
    expect(await digestOf(call('costing-foundations-management-information-for-beginners', 'test-3-ch1-l1'))).toBe('NEXT_HTTP_ERROR_FALLBACK;404')
  })
  it('a lesson that is found is never forwarded, even at an old-style address', async () => {
    const lesson = { id: 'l1', title: 'Types of Business Transactions', slug: 'test-3-ch1-l1', articles: [] }
    reads.lesson.mockResolvedValue({
      course: { slug: BK, title: 'Bookkeeping Essentials', chapters: [{ id: 'c1', title: 'Types', lessons: [lesson] }], canonicalOwner: 'ab', showOnSites: ['ab'] },
      lesson, prevLesson: null, nextLesson: null,
    })
    expect(await digestOf(call(BK, 'test-3-ch1-l1'))).toBe('rendered')
  })
})
