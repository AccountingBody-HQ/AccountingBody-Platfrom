import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The practice set page's explainer links (E4b-3, D401): one flat read of the
// set's published explainers (question id and slug only), cached behind the
// cache guard; a failure is reported and gives no links (never cached).
const S = vi.hoisted(() => ({
  calls: [] as unknown[][],
  answer: { data: null as unknown, error: null as unknown, status: 200 },
  cacheCalls: [] as { keyParts: unknown; options: unknown }[],
  reports: [] as unknown[][],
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
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => S.reports.push(args) }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: (context: string) => {
    S.calls.push(['client', context])
    const builder = {
      from: (t: string) => { S.calls.push(['from', t]); return builder },
      select: (c: string) => { S.calls.push(['select', c]); return builder },
      eq: (c: string, v: unknown) => { S.calls.push(['eq', c, v]); return builder },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(S.answer).then(resolve, reject),
    }
    return builder
  },
}))

import { resetCacheGuard } from '@/lib/cache-guard'
import { explainerHrefs, getPublicExplainerLinks, getPublishedExplainerLinks } from './explainer'

const SET = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const Q1 = '0b3c7c1e-4d2a-4f7e-9a51-2c6d8e1f0a11'
const Q2 = '5e9f2a7c-1b3d-4c8e-8f60-7a2b9c0d1e22'

beforeEach(() => {
  S.calls = []
  S.cacheCalls = []
  S.reports = []
  S.answer = { data: null, error: null, status: 200 }
  resetCacheGuard()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('the explainer links of a practice set (E4b-3)', () => {
  it('reads flat, published only, two columns, with the public read limit', async () => {
    S.answer = { data: [{ question_id: Q1, slug: 'how-to-record-an-accrual' }], error: null, status: 200 }
    expect(await getPublishedExplainerLinks(SET)).toEqual([{ question_id: Q1, slug: 'how-to-record-an-accrual' }])
    expect(S.calls).toEqual([
      ['client', 'publicRead'],
      ['from', 'question_explainers'],
      ['select', 'question_id, slug'],
      ['eq', 'set_id', SET],
      ['eq', 'status', 'published'],
    ])
  })

  it('drops a row with a bad slug or no question id, and answers [] for none', async () => {
    S.answer = { data: [{ question_id: Q1, slug: 'Bad Slug' }, { question_id: null, slug: 'ok' }, { question_id: Q2, slug: 'ok-slug' }], error: null, status: 200 }
    expect(await getPublishedExplainerLinks(SET)).toEqual([{ question_id: Q2, slug: 'ok-slug' }])
    S.answer = { data: [], error: null, status: 200 }
    expect(await getPublishedExplainerLinks(SET)).toEqual([])
  })

  it('throws on a failed read, so nothing wrong is ever cached', async () => {
    S.answer = { data: null, error: { code: '57014', message: 'x' }, status: 500 }
    await expect(getPublishedExplainerLinks(SET)).rejects.toThrow('getPublishedExplainerLinks: question_explainers query failed (status 500)')
  })

  it('the page read is cached for an hour with the explainer tags, and a failure gives no links and one report', async () => {
    S.answer = { data: [{ question_id: Q1, slug: 'a-b' }], error: null, status: 200 }
    expect(await getPublicExplainerLinks(SET)).toEqual([{ question_id: Q1, slug: 'a-b' }])
    expect(S.cacheCalls).toContainEqual({ keyParts: ['public-explainer-links-by-set'], options: { revalidate: 3600, tags: ['question-explainers', `question-explainers-set:${SET}`] } })
    resetCacheGuard()
    S.answer = { data: null, error: { code: '57014', message: 'x' }, status: 500 }
    expect(await getPublicExplainerLinks('another-set')).toEqual([])
    expect(S.reports).toHaveLength(1)
    expect(S.reports[0][0]).toBe('explainer links read failed')
    expect(S.reports[0][2]).toEqual({ area: 'public' })
  })

  it('maps each explained question to its page address', () => {
    expect(explainerHrefs('accruals-practice-questions', [{ question_id: Q1, slug: 'a-b' }, { question_id: Q2, slug: 'c' }])).toEqual({
      [Q1]: '/practice-questions/accruals-practice-questions/explained/a-b',
      [Q2]: '/practice-questions/accruals-practice-questions/explained/c',
    })
  })

  it('the practice set page passes the links to the quiz; the questions under a study note pass none', () => {
    const page = readFileSync('app/practice-questions/[slug]/page.tsx', 'utf8')
    expect(page).toContain('getPublicExplainerLinks(qset.id),')
    expect(page).toContain('buildQuizJson(qset.question_type, questions, cases, explainerHrefs(qset.slug, explainerLinks))')
    const note = readFileSync('lib/note-practice.ts', 'utf8')
    expect(note).not.toContain('explainer')
  })
})
