import { describe, it, expect, vi, afterEach } from 'vitest'

// The job reader is replaced so the route's answer to each result is tested
// on its own; the articles read gets a small fake client.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}))
vi.mock('@/lib/jobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/jobs')>()),
  getJobSitemapEntries: vi.fn(),
}))
// Each table answers what the test sets (default: no rows); the reads are recorded.
const DB = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  fail: {} as Record<string, boolean>,
  reads: [] as { table: string; in?: unknown[] }[],
}))
const S = vi.hoisted(() => ({ read: true }))
vi.mock('@/lib/scholarships-public', async (orig) => ({ ...(await orig<typeof import('@/lib/scholarships-public')>()), readPublishedScholarships: async () => ({ list: [], ok: S.read }) }))
vi.mock('@/lib/supabase-server', async (importOriginal) => {
  const client = {
    from: (table: string) => {
      const read: { table: string; in?: unknown[] } = { table }
      DB.reads.push(read)
      const answer = () => Promise.resolve(DB.fail[table] ? { data: null, error: { code: 'XX000' } } : { data: DB.rows[table] ?? [], error: null })
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: (_column: string, values: unknown[]) => { read.in = values; return answer() },
        order: () => answer(),
      }
      return builder
    },
  }
  return {
    ...(await importOriginal<typeof import('@/lib/supabase-server')>()),
    getServerSupabase: vi.fn(() => client),
  }
})

afterEach(() => {
  vi.clearAllMocks()
  DB.rows = {}
  DB.fail = {}
  DB.reads = []
})

describe('/et-sitemap GET', () => {
  it('C4: without the list of scholarships the file is given and is not kept', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })
    S.read = false
    try { const res = await GET(); expect([res.status, res.headers.get('cache-control')]).toEqual([200, 'no-store']) } finally { S.read = true }
  })
  it('lists ethiotax.com-owned notes and the practice sets of those notes only (D396)', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })
    DB.rows.articles = [
      { slug: 'et-vat', updated_at: '2026-12-01T00:00:00Z', category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] },
      // Not confirmed (no 'et' in its sites): not EthioTax's, so neither it nor its set is listed.
      { slug: 'unconfirmed', updated_at: '2026-12-01T00:00:00Z', category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab'] },
    ]
    DB.rows.question_sets = [{ id: 's-et', slug: 'et-vat-practice-questions', updated_at: '2026-12-02T00:00:00Z', article_slug: 'et-vat' }]

    const res = await GET()
    const xml = await res.text()

    expect(res.status).toBe(200)
    expect(xml).toMatch(/<loc>https:\/\/ethiotax\.com\/[^<]*et-vat<\/loc>/)
    expect(xml).toContain('<loc>https://ethiotax.com/practice-questions/et-vat-practice-questions</loc>')
    expect(xml).toContain('<lastmod>2026-12-02T00:00:00.000Z</lastmod>')
    expect(xml).not.toContain('unconfirmed')
    expect(DB.reads.find(r => r.table === 'question_sets')?.in).toEqual(['et-vat'])
    // D401: the explainers of those sets are read (none here)
    expect(DB.reads.find(r => r.table === 'question_explainers')?.in).toEqual(['s-et'])
    expect(xml.match(/<url>/g)).toHaveLength(32 + 2) // the consent release: + the customer's Introduction Terms; A1-2: + the two terms pages of the network
  })

  it('lists the published explainers of its practice sets at their own addresses (D401)', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })
    DB.rows.articles = [{ slug: 'et-vat', updated_at: '2026-12-01T00:00:00Z', category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] }]
    DB.rows.question_sets = [{ id: 's-et', slug: 'et-vat-practice-questions', updated_at: '2026-12-02T00:00:00Z', article_slug: 'et-vat' }]
    DB.rows.question_explainers = [{ set_id: 's-et', slug: 'how-to-charge-vat-on-a-mixed-supply', updated_at: '2026-12-06T00:00:00Z' }]

    const xml = await (await GET()).text()

    expect(xml).toContain('<loc>https://ethiotax.com/practice-questions/et-vat-practice-questions/explained/how-to-charge-vat-on-a-mixed-supply</loc>')
    expect(xml).toContain('<lastmod>2026-12-06T00:00:00.000Z</lastmod>')
    expect(xml.match(/<url>/g)).toHaveLength(32 + 3)
  })

  it('reads no explainers when ethiotax.com owns no practice set', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })
    DB.rows.articles = [{ slug: 'et-vat', updated_at: '2026-12-01T00:00:00Z', category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] }]

    expect((await GET()).status).toBe(200)
    expect(DB.reads.map(r => r.table)).toEqual(['articles', 'question_sets'])
  })

  it('reads no practice sets when ethiotax.com owns no note', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })

    expect((await GET()).status).toBe(200)
    expect(DB.reads.map(r => r.table)).toEqual(['articles'])
  })

  it('answers 500 that is never cached when the notes, the sets or the explainers read fails', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })
    DB.fail.articles = true
    let res = await GET()
    expect([res.status, res.headers.get('cache-control')]).toEqual([500, 'no-store'])

    DB.fail = { question_sets: true }
    DB.rows.articles = [{ slug: 'et-vat', updated_at: '2026-12-01T00:00:00Z', category: 'taxation', canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] }]
    res = await GET()
    expect([res.status, res.headers.get('cache-control')]).toEqual([500, 'no-store'])
    expect(await res.text()).not.toContain('<urlset')

    // D401: a failed explainer read is a 500 too, not a list that leaves them out
    DB.fail = { question_explainers: true }
    DB.rows.question_sets = [{ id: 's-et', slug: 'et-vat-practice-questions', updated_at: '2026-12-02T00:00:00Z', article_slug: 'et-vat' }]
    res = await GET()
    expect([res.status, res.headers.get('cache-control')]).toEqual([500, 'no-store'])
    expect(await res.text()).not.toContain('<urlset')
  })

  it('answers 500 that is never cached, not a 200 list without jobs, when the job read fails', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: false })

    const res = await GET()

    expect(res.status).toBe(500)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).not.toContain('<urlset')
    expect(jobs.getJobSitemapEntries).toHaveBeenCalledWith('et')
  })

  it('lists every job ethiotax.com owns with the usual hourly cache when the read works', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({
      ok: true,
      entries: [
        { slug: 'job-a', lastModified: new Date('2026-11-01T00:00:00.000Z'), platform: ['et'], canonical_owner: 'accountingbody' },
        { slug: 'job-b', lastModified: new Date('2026-11-02T00:00:00.000Z'), platform: ['ab', 'et'], canonical_owner: 'ethiotax' },
      ],
    })

    const res = await GET()
    const xml = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600, must-revalidate')
    expect(res.headers.get('content-type')).toBe('application/xml')
    expect(xml).toContain('<loc>https://ethiotax.com/jobs/job-a</loc>')
    expect(xml).toContain('<loc>https://ethiotax.com/jobs/job-b</loc>')
    expect(xml).toContain('<lastmod>2026-11-02T00:00:00.000Z</lastmod>')
    // 29 fixed pages: 18 EthioTax pages + 11 owner-pending pages (ET-9, D272; VF-2 left out one that redirects;
    // SEO-1 S6 added the EthioTax mock exams, /study/mock-exams).
    expect(xml.match(/<url>/g)).toHaveLength(32 + 2) // the consent release: + the customer's Introduction Terms; A1-2: + the two terms pages of the network
    expect(xml).toContain('<loc>https://ethiotax.com/study/mock-exams</loc>')
  })

  it('still answers 200 for a real empty job list', async () => {
    const { GET } = await import('./route')
    const jobs = await import('@/lib/jobs')
    vi.mocked(jobs.getJobSitemapEntries).mockResolvedValue({ ok: true, entries: [] })

    const res = await GET()

    expect(res.status).toBe(200)
    expect((await res.text()).match(/<url>/g)).toHaveLength(32)
  })
})
