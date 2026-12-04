import { beforeEach, describe, expect, it, vi } from 'vitest'

// The public explainer read (E4b-1, D401): flat, published only, cached behind
// the cache guard; a failure is thrown, a genuine not-found is null.
const S = vi.hoisted(() => ({
  calls: [] as unknown[][],
  answer: { data: null as unknown, error: null as unknown, status: 200 },
  cacheCalls: [] as { keyParts: unknown; options: unknown }[],
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown, keyParts: unknown, options: unknown) => {
    S.cacheCalls.push({ keyParts, options })
    return fn
  },
}))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: (context: string) => {
    S.calls.push(['client', context])
    const builder = {
      from: (t: string) => { S.calls.push(['from', t]); return builder },
      select: (c: string) => { S.calls.push(['select', c]); return builder },
      eq: (c: string, v: unknown) => { S.calls.push(['eq', c, v]); return builder },
      limit: (n: number) => { S.calls.push(['limit', n]); return builder },
      maybeSingle: async () => S.answer,
    }
    return builder
  },
}))

import { resetCacheGuard } from '@/lib/cache-guard'
import { explainerPath, getPublicExplainer, getPublishedExplainer, normaliseExplainerSlug } from './explainer'

beforeEach(() => {
  S.calls = []
  S.cacheCalls = []
  S.answer = { data: null, error: null, status: 200 }
  resetCacheGuard()
})

describe('explainer addresses', () => {
  it('lives under its practice set', () => {
    expect(explainerPath('accruals-practice-questions', 'how-to-record-an-accrual')).toBe('/practice-questions/accruals-practice-questions/explained/how-to-record-an-accrual')
  })

  it('accepts only a stored slug shape', () => {
    expect(normaliseExplainerSlug('how-to-record-an-accrual')).toBe('how-to-record-an-accrual')
    expect(normaliseExplainerSlug('a1')).toBe('a1')
    for (const bad of ['', 'Upper-Case', 'two--hyphens', '-start', 'end-', 'with space', 'a/b', 'x'.repeat(101), 7, null]) {
      expect(normaliseExplainerSlug(bad)).toBeNull()
    }
    expect(normaliseExplainerSlug('x'.repeat(100))).toBe('x'.repeat(100))
  })
})

describe('getPublishedExplainer', () => {
  const ROW = { id: 'e1', question_id: 'q1', set_id: 's1', slug: 'how-to', title: 'How to', summary: 'S', content: '<p>x</p>', published_at: null, updated_at: null }

  it('reads one published explainer of the set, flat, with the public read limit', async () => {
    S.answer = { data: ROW, error: null, status: 200 }
    expect(await getPublishedExplainer('s1', 'how-to')).toEqual(ROW)
    expect(S.calls).toEqual([
      ['client', 'publicRead'],
      ['from', 'question_explainers'],
      ['select', 'id, question_id, set_id, slug, title, summary, content, published_at, updated_at'],
      ['eq', 'set_id', 's1'],
      ['eq', 'slug', 'how-to'],
      ['eq', 'status', 'published'],
      ['limit', 1],
    ])
  })

  it('answers null for no row, and throws (with the short code only) on a failed read', async () => {
    expect(await getPublishedExplainer('s1', 'none')).toBeNull()
    S.answer = { data: null, error: { code: '57014', message: 'database detail' }, status: 500 }
    const error = await getPublishedExplainer('s1', 'how-to').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('getPublishedExplainer: question_explainers query failed (status 500)')
    expect((error as Error & { code?: string }).code).toBe('57014')
    expect((error as Error).message).not.toContain('database detail')
  })

  it('is cached for an hour with the explainer tags of its set', async () => {
    S.answer = { data: ROW, error: null, status: 200 }
    expect(await getPublicExplainer('s1', 'how-to')).toEqual(ROW)
    expect(S.cacheCalls).toEqual([{
      keyParts: ['public-explainer-by-set-and-slug'],
      options: { revalidate: 3600, tags: ['question-explainers', 'question-explainers-set:s1'] },
    }])
  })
})
