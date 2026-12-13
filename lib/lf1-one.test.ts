import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getServerSupabase } from './supabase-server'
import { getLatestForSite, LATEST_LIMIT } from './articles-list'
import { ARTICLE_LABELS, cleanLabels } from './article-labels'
import { HOME_LATEST_COUNT, topUpLatest } from './featured-articles'
import { resetCacheGuard } from './cache-guard'
import { getAdminPath } from './middleware-logic'

// LF-1 (D499, D501): the "Latest" label — the list of labels, the cleaning
// rule both admin routes use, the reader of labelled items, the home top-up
// rule, and the two admin screens that send the label.

vi.mock('./supabase-server', () => ({ getServerSupabase: vi.fn() }))
vi.mock('./report-error', () => ({ reportServerError: vi.fn() }))
// Same reasons as lib/study-category-read.test.ts: no real React cache() or
// Next incremental cache outside a Next server.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}))

type Result = { data: unknown; error: unknown; status: number }
type Call = [method: string, ...args: unknown[]]

// A fake client in the style of lib/articles-list.test.ts.
function use(result: Result) {
  const contexts: unknown[] = []
  const tables: string[] = []
  const calls: Call[] = []
  const client = {
    from: (table: string) => {
      tables.push(table)
      const builder: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order', 'contains', 'limit', 'range']) {
        builder[m] = (...args: unknown[]) => {
          calls.push([m, ...args])
          return builder
        }
      }
      builder.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
      return builder
    },
  }
  vi.mocked(getServerSupabase).mockImplementation(((context: unknown) => {
    contexts.push(context)
    return client
  }) as unknown as typeof getServerSupabase)
  return { contexts, tables, calls }
}

beforeEach(() => {
  vi.mocked(getServerSupabase).mockReset()
  resetCacheGuard()
})
afterEach(() => {
  resetCacheGuard()
})

describe('the labels a piece of content can carry', () => {
  it('has one label today, Latest, with its help line', () => {
    expect(ARTICLE_LABELS.map(l => [l.value, l.label])).toStrictEqual([['latest', 'Latest']])
    expect(ARTICLE_LABELS[0].hint).toBe('Home page "Latest from …" and the Articles page')
  })

  it('every value fits the database rule (lower-case word, 1 to 30 of a-z and -, starting with a letter)', () => {
    for (const l of ARTICLE_LABELS) expect(l.value).toMatch(/^[a-z][a-z-]{0,29}$/)
    expect(ARTICLE_LABELS.length).toBeLessThanOrEqual(10)
  })

  it('cleanLabels keeps only known labels, each once, trimmed and lower-cased', () => {
    expect(cleanLabels(['latest'])).toStrictEqual(['latest'])
    expect(cleanLabels([' LATEST ', 'latest', 'Latest'])).toStrictEqual(['latest'])
    expect(cleanLabels(['featured', 'news', '', 'lat est'])).toStrictEqual([])
    expect(cleanLabels([1, null, undefined, {}, ['latest']])).toStrictEqual([])
    expect(cleanLabels([])).toStrictEqual([])
  })

  it('cleanLabels answers an empty list for anything that is not a list', () => {
    for (const v of [undefined, null, 'latest', 1, true, { latest: true }]) expect(cleanLabels(v)).toStrictEqual([])
  })
})

describe('getLatestForSite: the newest items labelled Latest for one site', () => {
  it.each(['ab', 'et'] as const)('%s: one public read, published, for that site, labelled latest, newest first, at most six', async (site) => {
    const rows = [{ id: 'n1', title: 'Budget day', slug: 'budget-day' }]
    const seen = use({ data: rows, error: null, status: 200 })
    expect(await getLatestForSite(site)).toStrictEqual(rows)
    expect(seen.contexts).toStrictEqual(['publicRead'])
    expect(seen.tables).toStrictEqual(['articles'])
    expect(seen.calls).toStrictEqual([
      ['select', 'id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at'],
      ['eq', 'status', 'published'],
      ['contains', 'show_on_sites', [site]],
      ['contains', 'labels', ['latest']],
      ['order', 'published_at', { ascending: false }],
      ['order', 'id', { ascending: true }],
      ['limit', LATEST_LIMIT],
    ])
    expect(LATEST_LIMIT).toBe(6)
  })

  it('a database error is thrown with fixed text and the short code only', async () => {
    use({ data: null, error: { code: '42703', message: 'column articles.labels does not exist', details: 'x' }, status: 400 })
    const error = await getLatestForSite('ab').then(() => null, (e: unknown) => e as Error & { code?: string })
    expect(error?.message).toBe('getLatestForSite: articles query failed (status 400)')
    expect(error?.code).toBe('42703')
  })

  it('no data and no error is thrown, never shown as an empty list', async () => {
    use({ data: null, error: null, status: 200 })
    await expect(getLatestForSite('et')).rejects.toThrow('getLatestForSite: empty response')
  })

  it('a genuine empty answer is an empty list', async () => {
    use({ data: [], error: null, status: 200 })
    expect(await getLatestForSite('ab')).toStrictEqual([])
  })
})

describe('topUpLatest: the home section is labelled items first, then the newest', () => {
  const item = (id: string) => ({ id })
  const ids = (list: { id: string }[]) => list.map(i => i.id)
  const NEWEST = ['n1', 'n2', 'n3', 'n4'].map(item)

  it('nothing labelled: the four newest, as before LF-1', () => {
    expect(ids(topUpLatest([], NEWEST, 4))).toStrictEqual(['n1', 'n2', 'n3', 'n4'])
    expect(HOME_LATEST_COUNT).toBe(8) // LF-3 (D513): eight places; the rule below is checked with four
  })

  it('labelled items lead, the newest fill the rest, each item once', () => {
    expect(ids(topUpLatest([item('L1')], NEWEST, 4))).toStrictEqual(['L1', 'n1', 'n2', 'n3'])
    expect(ids(topUpLatest([item('n2')], NEWEST, 4))).toStrictEqual(['n2', 'n1', 'n3', 'n4'])
    expect(ids(topUpLatest([item('n4'), item('n1')], NEWEST, 4))).toStrictEqual(['n4', 'n1', 'n2', 'n3'])
    expect(ids(topUpLatest([item('L1'), item('L2'), item('L3')], NEWEST, 4))).toStrictEqual(['L1', 'L2', 'L3', 'n1'])
  })

  it('four or more labelled: the four newest labelled only', () => {
    const latest = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'].map(item)
    expect(ids(topUpLatest(latest, NEWEST, 4))).toStrictEqual(['L1', 'L2', 'L3', 'L4'])
  })

  it('always four while four newest exist, whatever is labelled', () => {
    const pool = ['n1', 'n2', 'n3', 'n4', 'L1', 'L2', 'L3', 'L4', 'L5']
    for (let mask = 0; mask < 1 << pool.length; mask++) {
      const latest = pool.filter((_, i) => mask & (1 << i)).map(item)
      const out = ids(topUpLatest(latest, NEWEST, 4))
      expect(out).toHaveLength(4)
      expect(new Set(out).size).toBe(4)
      expect(out.slice(0, Math.min(4, latest.length))).toStrictEqual(ids(latest).slice(0, 4))
    }
  })

  it('fewer items than places: all of them, no repeats', () => {
    expect(ids(topUpLatest([item('n1')], [item('n1'), item('n2')]))).toStrictEqual(['n1', 'n2'])
    expect(topUpLatest([], [])).toStrictEqual([])
  })
})

describe('the admin screens send the label (source; the routes clean it: lib/lf1-routes.test.ts)', () => {
  vi.stubEnv('ADMIN_PATH', undefined)
  const ADMIN = getAdminPath()
  vi.unstubAllEnvs()
  const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

  it('the article editor lists labels among the saved fields and shows the "Also Show In" switches', () => {
    const s = read(`app/${ADMIN}/articles/[articleId]/page.tsx`)
    expect(s).toContain("'eticpa_topic', 'content_type', 'difficulty', 'labels',")
    expect(s).toContain("import { ARTICLE_LABELS } from '@/lib/article-labels'")
    expect(s).toContain('>Also Show In</p>')
    expect(s).toContain('{ARTICLE_LABELS[0].hint}. Its subject and qualifications stay as they are.')
  })

  it('the import screen starts with no label, sends its labels and clears them after a publish', () => {
    const s = read(`app/${ADMIN}/articles/import/page.tsx`)
    expect(s).toContain('const [labels, setLabels]                 = useState<string[]>([])')
    expect(s).toContain('          labels,\n')
    expect(s).toContain("setShowOnSites(['accountingbody', 'ethiotax']); setLabels([]); setCanonical('accountingbody')")
    expect(s).toContain('>Also Show In</p>')
  })

  it('both routes accept labels only through cleanLabels', () => {
    const patch = read(`app/api/${ADMIN}/articles/[articleId]/route.ts`)
    expect(patch).toContain("'eticpa_topic', 'content_type', 'difficulty', 'labels',")
    expect(patch).toContain("if ('labels' in sanitised) sanitised.labels = cleanLabels(sanitised.labels)")
    const publish = read(`app/api/${ADMIN}/articles/publish/route.ts`)
    expect(publish).toContain('labels:              cleanLabels(body.labels),')
  })
})
