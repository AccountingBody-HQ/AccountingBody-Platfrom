import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'

// vitest compiles the page with the classic JSX transform, which reads a
// global React; Next's own build does not need this.
;(globalThis as { React?: typeof React }).React = React

// /study/<category>: a category that is in neither known list and has no
// published articles must call notFound() (404). A known category keeps its
// empty state, any category with articles keeps working, and a database error
// must reach the error page (500), so notFound() must not be called then.

const NOT_FOUND = vi.hoisted(() => new Error('NEXT_NOT_FOUND'))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw NOT_FOUND }),
  redirect: vi.fn(),
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/canonical', () => ({
  ownerCanonical: () => ({}),
}))
vi.mock('@/lib/db', () => ({
  getArticlesByCategory: vi.fn(async () => []),
}))
const H = vi.hoisted(() => ({ map: new Headers(), reads: 0, listRead: true }))
// C4: "not found" is said only when the list of subjects could be read.
vi.mock('@/lib/subjects', async (orig) => ({ ...(await orig<typeof import('@/lib/subjects')>()), mustKnowSubjects: async () => { if (!H.listRead) throw new Error('the subjects list could not be read') } }))
vi.mock('next/headers', () => ({ headers: async () => { H.reads += 1; return H.map } }))

import { notFound } from 'next/navigation'
import { getArticlesByCategory } from '@/lib/db'
import CategoryPage, { generateMetadata } from '@/app/study/[category]/page'

const reader = vi.mocked(getArticlesByCategory)
const dbError = new Error('getArticlesByCategory: articles query failed (status 504)')

const oneArticle = [{
  id: 'a1', title: 'Accruals', slug: 'accruals', excerpt: null, category: 'zz-unlisted',
  category_title: null, exam_body: null, read_time: null, published_at: null, author_name: null,
}] as unknown as Awaited<ReturnType<typeof getArticlesByCategory>>

const callers = [
  { name: 'page', call: (category: string) => CategoryPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({}) }) },
  { name: 'generateMetadata', call: (category: string) => generateMetadata({ params: Promise.resolve({ category }), searchParams: Promise.resolve({}) }) },
]

beforeEach(() => {
  H.listRead = true
  vi.mocked(notFound).mockClear()
  reader.mockReset()
  reader.mockResolvedValue([])
  H.map = new Headers()
  H.reads = 0
})

// B2 F5 (D318): ETICPA hubs are EthioTax only.
describe.each(callers)('/study/<category> $name: ETICPA hubs', ({ call }) => {
  it.each(['eticpa-atq', 'eticpa-cpa', 'ETICPA-ATQ', 'eticpa-anything'])('%s is not found on Accounting Body, with no database read', async (category) => {
    reader.mockResolvedValue(oneArticle)
    await expect(call(category)).rejects.toBe(NOT_FOUND)
    expect(notFound).toHaveBeenCalledTimes(1)
    expect(reader).not.toHaveBeenCalled()
  })

  it.each(['eticpa-atq', 'ETICPA-ATQ'])('%s is unchanged on EthioTax', async (category) => {
    H.map = new Headers({ 'x-et-platform': 'ethiotax' })
    reader.mockResolvedValue(oneArticle)
    await expect(call(category)).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('an unknown ETICPA address with 0 articles stays not found on EthioTax', async () => {
    H.map = new Headers({ 'x-et-platform': 'ethiotax' })
    await expect(call('eticpa-zz')).rejects.toBe(NOT_FOUND)
    expect(reader).toHaveBeenCalledTimes(1)
  })

  it.each(['acca', 'taxation'])('%s never reads the brand', async (category) => {
    await expect(call(category)).resolves.toBeDefined()
    expect(H.reads).toBe(0)
  })
})

describe.each(callers)('/study/<category> $name', ({ call }) => {
  it('(a) unknown category with 0 articles calls notFound once', async () => {
    await expect(call('zz-not-a-category')).rejects.toBe(NOT_FOUND)
    expect(notFound).toHaveBeenCalledTimes(1)
  })

  it('(b) known exam body with 0 articles keeps the empty state', async () => {
    await expect(call('acca')).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('(c) known subject with 0 articles keeps the empty state', async () => {
    await expect(call('mock-exams')).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('(d) unknown category with 1 article keeps working', async () => {
    reader.mockResolvedValue(oneArticle)
    await expect(call('zz-unlisted')).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('(e) upper-case known category with 0 articles keeps the empty state', async () => {
    await expect(call('ACCA')).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })

  it('(f) an object prototype key is not a known category', async () => {
    await expect(call('constructor')).rejects.toBe(NOT_FOUND)
    expect(notFound).toHaveBeenCalledTimes(1)
  })

  it('(g) a database error propagates and notFound is not called', async () => {
    reader.mockRejectedValue(dbError)
    await expect(call('zz-not-a-category')).rejects.toBe(dbError)
    expect(notFound).not.toHaveBeenCalled()
  })
})

describe('C4: a study page while the list of subjects cannot be read', () => {
  it.each(callers)('$name: an address the list may hold is an error, not "not found"; a known one keeps its page', async ({ call }) => {
    H.listRead = false
    await expect(call('zz-added-qualification')).rejects.toThrow('the subjects list could not be read')
    expect(notFound).not.toHaveBeenCalled()
    await expect(call('acca')).resolves.toBeDefined()
  })
})
