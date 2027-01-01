// WK3: the qualification filter of the job list also finds a job whose employer ticked the qualification in the form.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => [] as unknown[][])
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T): T => fn }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@supabase/supabase-js', () => {
  const builder: Record<string, unknown> = new Proxy({}, {
    get: (_, name: string) => name === 'then' ? (done: (v: unknown) => void) => done({ data: [], count: 0, error: null }) : (...args: unknown[]) => { calls.push([name, ...args]); return builder },
  })
  return { createClient: () => builder }
})
import { getActiveDirectJobs, getCachedListingJobs, normaliseListingFilters } from './jobs'

beforeEach(() => { calls.length = 0; process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'k' })
const ors = () => calls.filter(([n]) => n === 'or').map(([, text]) => String(text)).filter((t) => t.includes('ilike'))
const ACCA = 'and(title.ilike.%acca%,title.imatch."[[:<:]]acca[[:>:]]"),and(description.ilike.%acca%,description.imatch."[[:<:]]acca[[:>:]]"),qualifications_required.ov.{"ACCA"}'

describe('the plain list and its count', () => {
  it('look at the title, the description and the ticked qualifications', async () => {
    await getCachedListingJobs({ platform: 'ab', qualifications: ['ACCA'], limit: 20, offset: 0 })
    await getActiveDirectJobs({ platform: 'ab', qualifications: ['acca'], countOnly: true })
    await getActiveDirectJobs({ platform: 'ab', qualifications: ['icaew'], countOnly: true })
    // The import stores ACA for ICAEW.
    // The list asks twice (DJ1): the direct jobs that stand first, then the rest, both under the same words.
    expect(ors()).toEqual([ACCA, ACCA, ACCA, ACCA.replaceAll('acca', 'icaew').replace('"ACCA"', '"ICAEW","ACA"')])
  })
  it('a word that could break out of the filter keeps only its letters', async () => {
    await getActiveDirectJobs({ platform: 'ab', qualifications: ['a"}),x.eq.1'], countOnly: true })
    expect(ors()[0]).toContain('qualifications_required.ov.{"AXEQ1"}')
    calls.length = 0; await getActiveDirectJobs({ platform: 'ab', qualifications: ['"{}'], countOnly: true })
    expect(ors()).toEqual([])
  })
})

describe('posted within', () => {
  it('compares the day the card shows, in the list and in its number', async () => {
    await getCachedListingJobs({ platform: 'ab', postedWithin: 7, limit: 20, offset: 0 })
    await getActiveDirectJobs({ platform: 'ab', postedWithin: 7, countOnly: true })
    expect(calls.filter(([n]) => n === 'gte').map(([, c]) => c)).toEqual(['published_at', 'published_at', 'published_at', 'published_at']) // the direct jobs: the chosen days and their own thirty
  })
})

describe('ICAEW on EthioTax reads ETICPA', () => {
  it('so the one choice looks for both words there, and only there', () => {
    expect(normaliseListingFilters({ platform: 'et', qualifications: ['ICAEW', 'ACCA'] }).qualifications).toEqual(['acca', 'eticpa', 'icaew'])
    expect(normaliseListingFilters({ platform: 'ab', qualifications: ['ICAEW'] }).qualifications).toEqual(['icaew'])
    expect(normaliseListingFilters({ platform: 'et', qualifications: ['ACCA'] }).qualifications).toEqual(['acca'])
    expect(normaliseListingFilters({ platform: 'et' }).qualifications).toBeUndefined()
  })
})

describe('migration 0073', () => {
  const file = readFileSync(join(process.cwd(), 'migrations/0073_job_search_qualifications.sql'), 'utf8')
  it('stands as proven', () => { expect(createHash('sha256').update(file).digest('hex').slice(0, 16)).toBe('97e340e63c4f4560') })
  it('changes the two bodies on record only, and the words it changes stand in both files', () => {
    for (const md5 of ['562f61be14d4f61b16bb023067641559', 'a5bc6944b543e9b322ad41cdd6e1b91d', '2082c3161c4bfb3a1d5c7f67be4566ba', '29cc00fd0901be8e52aa188b36a20450']) expect(file).toContain(`'${md5}'`)
    const old = "OR j.description ILIKE ''%%'' || q || ''%%'')"
    for (const f of ['0010_search_jobs_ranked_v2_and_countries.sql', '0021_duplicate_adverts_counts_and_search.sql']) expect(readFileSync(join(process.cwd(), 'migrations', f), 'utf8').split(old)).toHaveLength(2)
  })
})
