// D625: the A–Z notes list of a qualification home comes from the topics of its
// SHOWN papers (the same notes the paper pages list); a qualification with no
// shown paper, or whose papers cannot be read, keeps its exam_body list; a
// subject keeps its category list.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// vitest compiles pages with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({
  rows: [] as unknown[],
  papers: [] as unknown[],
  papersFail: false,
  pages: [] as unknown[][],
  readError: null as unknown,
  calls: [] as [string, ...unknown[]][],
  tables: [] as string[],
  oldReads: [] as unknown[][],
}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...args: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: false, name: 'Accounting Body' }) }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => H.rows }))
vi.mock('@/lib/read-retry', () => ({ withOneRetry: <T,>(fn: () => Promise<T>) => fn() }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: (table: string) => {
      H.tables.push(table)
      const builder: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'contains', 'overlaps', 'order', 'range', 'limit']) {
        builder[m] = (...args: unknown[]) => { H.calls.push([m, ...args]); return builder }
      }
      builder.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
        if (table !== 'articles') return Promise.resolve({ data: [], error: null, status: 200 }).then(res, rej)
        const page = H.pages.shift() ?? []
        const answer = H.readError ? { data: null, error: H.readError, status: 503 } : { data: page, error: null, status: 200 }
        return Promise.resolve(answer).then(res, rej)
      }
      return builder
    },
  }),
}))
vi.mock('@/lib/papers', async (orig) => {
  const real = await orig<typeof import('@/lib/papers')>()
  return {
    ...real,
    getShownPapers: async () => { if (H.papersFail) throw new Error('read failed'); return H.papers },
    papersOfQualification: async (q: string) => {
      if (H.papersFail) return []
      return (H.papers as { qualificationSlug: string }[]).filter(p => p.qualificationSlug === q)
    },
  }
})
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getArticlesByCategory: async (...args: unknown[]) => {
    H.oldReads.push(args)
    return [
      { id: 'o1', title: 'Old tag note one', slug: 'old-1', excerpt: 'From the old tag.', read_time: 3 },
      { id: 'o2', title: 'Old tag note two', slug: 'old-2' },
    ]
  },
}))

import { notesOfShownPapers, type PublicPaper } from '@/lib/papers'
import { resetCacheGuard } from '@/lib/cache-guard'
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'

const paper = (slug: string, q: string, topics: string[]): PublicPaper => ({
  slug, short: slug.slice(q.length + 1), qualificationSlug: q, code: '', name: slug, stage: 'Stage',
  topics: topics.map(t => ({ slug: t, name: t })),
})
const row = (id: string, title: string, slug: string) => ({ id, title, slug, excerpt: `About ${title}.`, category: 'financial-accounting', read_time: 4 })
const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Certified Public Accountant.', sortOrder: 5, shown: true,
  hasMockExam: false, aiRules: '', market: 'us', fullName: 'Certified Public Accountant', pathway: [], colour: 'green',
}

let CategoryPage: typeof import('@/app/study/[category]/page').default
beforeAll(async () => { CategoryPage = (await import('@/app/study/[category]/page')).default })
beforeEach(() => {
  H.rows = [...BUILT_IN_SUBJECTS, US_CPA]
  H.papers = [paper('acca-fa', 'acca', ['inventory', 'depreciation']), paper('acca-fr', 'acca', ['leases', 'inventory']), paper('aat-x', 'aat', [])]
  H.papersFail = false
  H.pages = [[row('a', 'Accruals', 'accruals'), row('b', 'Leases explained', 'leases-explained'), row('a', 'Accruals', 'accruals')]]
  H.readError = null
  H.calls = []; H.tables = []; H.oldReads = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); resetCacheGuard() })

async function html(category: string): Promise<string> {
  const el = await CategoryPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({}) })
  return renderToStaticMarkup(el as ReactElement)
}

describe('notesOfShownPapers (D625)', () => {
  it('reads published Accounting Body notes overlapping the sorted union of the papers\' topics, A–Z, each note once', async () => {
    const notes = await notesOfShownPapers(H.papers.slice(0, 2) as PublicPaper[])
    expect(notes?.map(n => n.slug)).toEqual(['accruals', 'leases-explained'])
    expect(H.tables).toEqual(['articles'])
    expect(H.calls).toContainEqual(['select', 'id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at, author_name'])
    expect(H.calls).toContainEqual(['eq', 'status', 'published'])
    expect(H.calls).toContainEqual(['contains', 'show_on_sites', ['ab']])
    expect(H.calls).toContainEqual(['overlaps', 'topics', ['depreciation', 'inventory', 'leases']])
    expect(H.calls).toContainEqual(['order', 'title', { ascending: true }])
  })
  it('null (keep the old list) when there is no shown paper or no topic; nothing is read', async () => {
    expect(await notesOfShownPapers([])).toBeNull()
    expect(await notesOfShownPapers([paper('aat-x', 'aat', [])])).toBeNull()
    expect(H.tables).toEqual([])
  })
  it('reads every page of a long list', async () => {
    H.pages = [Array.from({ length: 1000 }, (_, i) => row(`p${i}`, `Note ${String(i).padStart(4, '0')}`, `n-${i}`)), [row('z', 'Zero coupon bond', 'zero-coupon')]]
    expect((await notesOfShownPapers([paper('acca-fa', 'acca', ['inventory'])]))?.length).toBe(1001)
    expect(H.calls.filter(c => c[0] === 'range')).toEqual([['range', 0, 999], ['range', 1000, 1999]])
  })
  it('a failed read is thrown, never shown as an empty list', async () => {
    H.readError = { code: '', message: 'Service Unavailable' }
    await expect(notesOfShownPapers([paper('acca-fa', 'acca', ['inventory'])])).rejects.toThrow('paper items: articles read failed (status 503)')
  })
})

describe('the qualification home A–Z list (D625)', () => {
  it('ACCA (shown papers): the notes of its papers, the count fact from them, the old tag not read', async () => {
    const s = await html('acca')
    expect(s).toContain('2 study notes')
    expect(s).toContain('Accruals')
    expect(s).not.toContain('Old tag note')
    expect(H.oldReads).toEqual([])
    expect(s).toContain('href="/study/acca/accruals"')
  })
  it('a qualification with no shown paper (US CPA) keeps its exam_body list', async () => {
    const s = await html('us-cpa')
    expect(s).toContain('Old tag note one')
    expect(H.oldReads).toEqual([['us-cpa', true]])
    expect(H.tables).toEqual([])
  })
  it('papers whose topics are all gone keep the exam_body list (AAT here)', async () => {
    const s = await html('aat')
    expect(s).toContain('Old tag note one')
    expect(H.oldReads).toEqual([['aat', true]])
  })
  it('when the papers cannot be read the home keeps its exam_body list (no worse than before)', async () => {
    H.papersFail = true
    const s = await html('acca')
    expect(s).toContain('Old tag note two')
    expect(H.oldReads).toEqual([['acca', true]])
  })
  it('a subject is unchanged: its category list, no papers and no topic read', async () => {
    const s = await html('financial-accounting')
    expect(s).toContain('Old tag note one')
    expect(H.oldReads).toEqual([['financial-accounting', false]])
    expect(H.tables).toEqual([])
  })
  it('a failed notes read shows the error page, not an empty qualification', async () => {
    H.readError = { code: '57014', message: 'timeout' }
    await expect(html('acca')).rejects.toThrow('paper items: articles read failed (status 503)')
  })
})
