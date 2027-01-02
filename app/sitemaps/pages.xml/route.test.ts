import { describe, it, expect, vi, afterEach } from 'vitest'

// The pages reader is replaced so the route's answer to each result is tested
// on its own (the reads, log line and report are tested in lib/db.test.ts).
vi.mock('@/lib/db', () => ({
  getPagesSitemapContent: vi.fn(),
}))
// The mock-exam pool sizes (ME-1 S3): every subject open unless a test says otherwise.
const P = vi.hoisted(() => ({ sizes: new Map<string, number | null>() }))
vi.mock('@/lib/mock-exam-pool', () => ({
  getAbMockPoolSize: vi.fn(async (category: string) => (P.sizes.has(category) ? P.sizes.get(category) : 500)),
  getEticpaMockPoolSize: vi.fn(async () => 300),
}))

// S-1b: the study pages come from the subjects list (today's 15 rows).
vi.mock('@/lib/study-subjects', async (orig) => ({
  ...(await orig<typeof import('@/lib/study-subjects')>()),
  getStudyLists: async () => (await import('@/lib/test-helpers/study-lists')).builtInStudyLists(),
}))

// The smaller lists of the file (C4): each can be read, or not.
const S = vi.hoisted(() => ({ subjects: true, papers: true, scholarships: true, news: true, podcast: true, episodes: [] as unknown[] }))
vi.mock('@/lib/subjects', async (orig) => ({ ...(await orig<typeof import('@/lib/subjects')>()), readSubjectsWithSource: async () => ({ subjects: [], fromTable: S.subjects }) }))
vi.mock('@/lib/papers', async (orig) => ({ ...(await orig<typeof import('@/lib/papers')>()), getShownPapers: async () => { if (!S.papers) throw new Error('papers'); return [] } }))
vi.mock('@/lib/scholarships-public', async (orig) => ({ ...(await orig<typeof import('@/lib/scholarships-public')>()), readPublishedScholarships: async () => ({ list: [], ok: S.scholarships }) }))
vi.mock('@/lib/news-public', async (orig) => ({ ...(await orig<typeof import('@/lib/news-public')>()), readNews: async () => ({ list: [], ok: S.news }) }))
vi.mock('@/lib/podcast/public', async (orig) => ({ ...(await orig<typeof import('@/lib/podcast/public')>()), readEpisodes: async () => ({ list: S.episodes, ok: S.podcast }) }))

import { GET } from './route'
import { getPagesSitemapContent } from '@/lib/db'
import { MOCK_EXAM_SUBJECTS } from '@/lib/mock-exam-subjects'

afterEach(() => {
  vi.clearAllMocks()
  P.sizes.clear()
})

describe('/sitemaps/pages.xml GET', () => {
  it.each(['subjects', 'papers', 'scholarships', 'news', 'podcast'] as const)('C4: when the list of %s cannot be read, the file is given without it and is not kept', async (list) => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: true, articles: [], questionSets: [], explainers: [], courses: [] })
    S[list] = false
    try {
      const res = await GET()
      expect([res.status, res.headers.get('cache-control'), (await res.text()).includes('<loc>https://accountingbody.com/study</loc>')]).toEqual([200, 'no-store', true])
    } finally { S[list] = true }
  })
  it('C4: names the podcast and its episodes once one stands, and nothing of it before', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: true, articles: [], questionSets: [], explainers: [], courses: [] })
    const named = async () => Array.from((await (await GET()).text()).matchAll(/<loc>([^<]*podcast[^<]*)</g), m => m[1])
    expect(await named()).toEqual([])
    S.episodes = [{ slug: 'accruals-in-plain-words', publishedAt: '2026-12-29T10:00:00Z', changedAt: '' }]
    try { expect(await named()).toEqual(['https://accountingbody.com/podcast', 'https://accountingbody.com/podcast/accruals-in-plain-words']) } finally { S.episodes = [] }
  })
  it('answers 500 that is never cached, not a sitemap without articles, when a read fails', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: false })

    const res = await GET()

    expect(res.status).toBe(500)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).not.toContain('<urlset')
  })

  it('lists static pages, articles and question sets with the usual hourly cache when the reads work', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({
      ok: true,
      articles: [{ slug: 'fixed-costs', updated_at: '2026-10-01T00:00:00Z', category: 'cost', show_on_sites: ['ab'] }],
      questionSets: [{ id: 's-1', slug: 'variance-quiz', updated_at: '2026-10-02T00:00:00Z', article_slug: 'fixed-costs' }],
      explainers: [],
      courses: [],
    })

    const res = await GET()
    const body = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/xml')
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
    expect(body).toContain('<urlset')
    expect(body).toContain('<loc>https://accountingbody.com/study</loc>')
    expect(body).toMatch(/<loc>https:\/\/accountingbody\.com\/[^<]*fixed-costs<\/loc>/)
    expect(body).toContain('<loc>https://accountingbody.com/practice-questions/variance-quiz</loc>')
  })

  it('lists a practice set only when its study note is owned by accountingbody.com (D396)', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({
      ok: true,
      articles: [
        { slug: 'ab-note', updated_at: null, category: 'taxation', canonical_owner: 'accountingbody', show_on_sites: ['ab', 'et'] },
        { slug: 'et-note', updated_at: null, category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] },
      ],
      questionSets: [
        { id: 's-ab', slug: 'ab-set', updated_at: null, article_slug: 'ab-note' },
        { id: 's-et', slug: 'et-set', updated_at: null, article_slug: 'et-note' },
        // A note not in the list (or no note) keeps accountingbody (D272's default).
        { id: 's-lost', slug: 'lost-note-set', updated_at: null, article_slug: 'not-listed' },
        { id: 's-none', slug: 'no-note-set', updated_at: null, article_slug: null },
      ],
      explainers: [],
      courses: [],
    })

    const body = await (await GET()).text()
    const setLocs = Array.from(body.matchAll(/<loc>([^<]*\/practice-questions\/[^<]*)<\/loc>/g)).map(m => m[1])

    expect(setLocs).toEqual([
      'https://accountingbody.com/practice-questions/ab-set',
      'https://accountingbody.com/practice-questions/lost-note-set',
      'https://accountingbody.com/practice-questions/no-note-set',
    ])
    expect(body).not.toContain('et-note')
  })

  it('lists a question explainer only when its practice set is owned by accountingbody.com (D401, D396)', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({
      ok: true,
      articles: [
        { slug: 'ab-note', updated_at: null, category: 'taxation', canonical_owner: 'accountingbody', show_on_sites: ['ab', 'et'] },
        { slug: 'et-note', updated_at: null, category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] },
      ],
      questionSets: [
        { id: 's-ab', slug: 'ab-set', updated_at: null, article_slug: 'ab-note' },
        { id: 's-et', slug: 'et-set', updated_at: null, article_slug: 'et-note' },
      ],
      explainers: [
        { set_id: 's-ab', slug: 'how-to-accrue', updated_at: '2026-12-05T00:00:00Z' },
        { set_id: 's-et', slug: 'how-to-withhold', updated_at: null },
        // A set that is not published (not in the list) lists nothing.
        { set_id: 's-gone', slug: 'orphan', updated_at: null },
      ],
      courses: [],
    })

    const body = await (await GET()).text()
    const locs = Array.from(body.matchAll(/<loc>([^<]*\/explained\/[^<]*)<\/loc>/g)).map(m => m[1])

    expect(locs).toEqual(['https://accountingbody.com/practice-questions/ab-set/explained/how-to-accrue'])
    expect(body).toContain('<lastmod>2026-12-05T00:00:00.000Z</lastmod>')
    expect(body).not.toContain('how-to-withhold')
    expect(body).not.toContain('orphan')
  })

  it('lists each course and its lessons once, at the addresses their own canonicals name (VF-2)', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({
      ok: true,
      articles: [],
      questionSets: [],
      explainers: [],
      courses: [
        { slug: 'costing', updated_at: '2026-10-03T00:00:00Z', canonical_owner: 'accountingbody', show_on_sites: ['ab', 'et'], lessonSlugs: ['intro', 'overheads'] },
        { slug: 'no-owner', updated_at: null, canonical_owner: null, show_on_sites: ['ab'], lessonSlugs: [] },
        // Owned by ethiotax.com: its pages name that domain, so it is not listed here.
        { slug: 'et-owned', updated_at: null, canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'], lessonSlugs: ['one'] },
      ],
    })

    const body = await (await GET()).text()
    const courseLocs = Array.from(body.matchAll(/<loc>([^<]*\/free-courses\/[^<]*)<\/loc>/g)).map(m => m[1])

    expect(courseLocs).toEqual([
      'https://accountingbody.com/free-courses/costing',
      'https://accountingbody.com/free-courses/costing/learn/intro',
      'https://accountingbody.com/free-courses/costing/learn/overheads',
      'https://accountingbody.com/free-courses/no-owner',
    ])
    expect(body.match(/<lastmod>2026-10-03T00:00:00.000Z<\/lastmod>/g)).toHaveLength(3)
    expect(body).not.toContain('et-owned')
  })

  it('still answers 200 with the static pages when there are no articles or question sets', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: true, articles: [], questionSets: [], explainers: [], courses: [] })

    const res = await GET()
    const body = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
    expect(body).toContain('<loc>https://accountingbody.com/about</loc>')
    expect(body).not.toContain('/practice-questions/')
  })

  // SEO-1 S6 (D350): the mock-exam hub and the subjects it lists; EthioTax-owned
  // pages (get-help services, /faq, /how-it-works, /study/mock-exams) stay in the
  // EthioTax sitemap only, because their canonicals name ethiotax.com.
  it('lists /mock-exams and each subject the hub lists, once, and no EthioTax-owned page', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: true, articles: [], questionSets: [], explainers: [], courses: [] })
    const body = await (await GET()).text()
    const locs = Array.from(body.matchAll(/<loc>([^<]+)<\/loc>/g)).map(m => m[1])
    expect(locs.filter(l => l.includes('/mock-exams'))).toEqual([
      'https://accountingbody.com/mock-exams',
      ...['financial-accounting', 'financial-management', 'management-accounting', 'financial-market',
        'business-management', 'audit-assurance', 'taxation', 'economics'].map(s => `https://accountingbody.com/mock-exams/${s}`),
    ])
    // S-1b: 31 + the ten subject pages of the subjects list.
    expect(locs).toHaveLength(58) // CG3: + six countries; the consent release: + the customer's Introduction Terms; A1-2: + the two terms pages of the network; W3-4 (D505): /glossary forwards to /dictionary; W4-1: + /countries and the two guides (D653); CN-1: + /contributors and /contributors/apply (D673); batch 2 (D777): + four guides
    expect(new Set(locs).size).toBe(locs.length)
    // The Get Help service pages stay out; the customer's Introduction Terms (a document, not a service page) are in.
    expect(locs.some(l => /\/get-help\/(?!introduction-terms$)|\/faq$|\/how-it-works$|\/study\/mock-exams$/.test(l))).toBe(false)
    expect(locs).toContain('https://accountingbody.com/get-help/introduction-terms')
    // The subjects are exactly the ones the hub lists (the one list, ME-1 S3).
    const hubSlugs = MOCK_EXAM_SUBJECTS.map(s => s.slug)
    expect(locs.filter(l => l.includes('/mock-exams/')).map(l => l.split('/').pop())).toEqual(hubSlugs)
  })

  // ME-1 S3: a subject still under 50 questions ("Coming soon") is left out;
  // the open ones stay exactly as before. A failed pool read keeps it in.
  it('leaves out a Coming soon subject and keeps the open ones', async () => {
    vi.mocked(getPagesSitemapContent).mockResolvedValue({ ok: true, articles: [], questionSets: [], explainers: [], courses: [] })
    for (const slug of ['financial-market', 'business-management', 'taxation', 'economics']) P.sizes.set(slug, 0)
    P.sizes.set('audit-assurance', null)
    const body = await (await GET()).text()
    const locs = Array.from(body.matchAll(/<loc>([^<]+)<\/loc>/g)).map(m => m[1])
    expect(locs.filter(l => l.includes('/mock-exams'))).toEqual([
      'https://accountingbody.com/mock-exams',
      ...['financial-accounting', 'financial-management', 'management-accounting', 'audit-assurance']
        .map(s => `https://accountingbody.com/mock-exams/${s}`),
    ])
    expect(locs).toHaveLength(54) // CG3: + six countries; the consent release: + the customer's Introduction Terms; A1-2: + the two terms pages of the network; S-1b: + the ten subject pages; W3-4: − /glossary; W4-1: + the hub and the two guides; CN-1: + the two contributor pages; batch 2 (D777): + four guides
  })
})
