// W2-2: the week's new jobs as plain lines for an issue of the newsletter.
import { describe, expect, it } from 'vitest'
import { JOBS_DAYS, JOBS_MOST, JOB_TITLE_MOST, jobsBlock, oneLine, weekJobsBlock, type BlockJob } from './newsletter-jobs'
import { issueParts } from './newsletter-words'
import { issueHtml } from './newsletter-send'
import { AB_CONTACT_BRAND } from './contact-brand'

const job = (n: number, over: Partial<BlockJob> = {}): BlockJob => ({ title: `Accountant ${n}`, company_name: `Firm ${n}`, location_text: 'Leeds', slug: `accountant-${n}-ab12`, ...over })

describe('other people\'s words on one line', () => {
  it('loses line ends and control signs, keeps single spaces, and is cut with a sign that says so', () => {
    expect(oneLine('  Senior\r\nTax \t Manager' + String.fromCharCode(0, 7) + ' ', 50)).toBe('Senior Tax Manager')
    expect(oneLine('x'.repeat(JOB_TITLE_MOST), JOB_TITLE_MOST)).toBe('x'.repeat(JOB_TITLE_MOST))
    const cut = oneLine('x'.repeat(JOB_TITLE_MOST + 1), JOB_TITLE_MOST)
    expect([cut.length, cut.endsWith('…')]).toEqual([JOB_TITLE_MOST, true])
    expect([oneLine('ab   cdef', 6), oneLine('abcd  efgh', 6)]).toEqual(['ab cd…', 'abcd…'])
    expect([oneLine(null, 9), oneLine(7, 9), oneLine('   ', 9)]).toEqual(['', '', ''])
  })
})

describe('the block', () => {
  it('names the site and the number, then each job on one line with its address alone on the next, then the listings', () => {
    const block = jobsBlock('ab', [job(1), job(2, { company_name: null }), job(3, { location_text: ' ' })], 3)
    expect(block).toEqual({ named: 3, total: 3, text: 'New jobs this week on AccountingBody (3 in the last seven days):\nAccountant 1, Firm 1 (Leeds)\n\nhttps://accountingbody.com/jobs/accountant-1-ab12\n\nAccountant 2 (Leeds)\n\nhttps://accountingbody.com/jobs/accountant-2-ab12\n\nAccountant 3, Firm 3\n\nhttps://accountingbody.com/jobs/accountant-3-ab12\n\nAll jobs are on the site:\n\nhttps://accountingbody.com/jobs/listings' })
  })
  it('the other site has its own name and addresses', () => {
    const text = jobsBlock('et', [job(1)], 1)?.text ?? ''
    expect(text).toContain('New jobs this week on EthioTax (1 in the last seven days):')
    expect(text).toContain('\nhttps://ethiotax.com/jobs/accountant-1-ab12\n')
    expect(text.endsWith('\nhttps://ethiotax.com/jobs/listings')).toBe(true)
    expect(text).not.toContain('accountingbody.com')
  })
  it('names ten at most and says how many there are in all', () => {
    const block = jobsBlock('ab', Array.from({ length: JOBS_MOST + 5 }, (_, i) => job(i + 1)), 1234)
    expect([block?.named, block?.total]).toEqual([JOBS_MOST, 1234])
    expect(block?.text).toContain('(1,234 in the last seven days):')
    expect(block?.text).toContain('All 1,234 are on the site:')
    expect(block?.text.match(/\/jobs\/accountant-/g)).toHaveLength(JOBS_MOST)
    expect(block?.text).not.toContain(`accountant-${JOBS_MOST + 1}-`)
    // A count that is smaller than what was read is not believed.
    expect(jobsBlock('ab', [job(1), job(2)], 0)).toMatchObject({ total: 2 })
    expect(jobsBlock('ab', [job(1), job(2)], 0)?.text).toContain('(2 in the last seven days):')
  })
  it('a job whose address or title cannot be written is left out, and no job at all gives no block', () => {
    const block = jobsBlock('ab', [job(1, { slug: 'Bad Slug' }), job(2, { slug: 'a/../b' }), job(3, { title: ' \n ' }), job(4, { slug: '' }), job(5)], 5)
    expect(block?.named).toBe(1)
    expect(block?.text.match(/\/jobs\/[a-z]/g)).toHaveLength(2)
    expect([jobsBlock('ab', [], 0), jobsBlock('ab', [job(1, { slug: 'x y' })], 9)]).toEqual([null, null])
  })
  it('a title that is nothing but an address, with no employer and no place, is words and no button of its own', () => {
    const text = jobsBlock('ab', [job(1, { title: 'https://ethiotax.com/elsewhere', company_name: null, location_text: null }), job(2, { title: 'HTTP://x.example', company_name: '', location_text: '' })], 2)?.text ?? ''
    expect(text).toContain('\nJob: https://ethiotax.com/elsewhere\n')
    expect(text).toContain('\nJob: HTTP://x.example\n')
    expect(issueParts(text).filter(p => p.kind === 'button').map(p => p.value)).toEqual(['https://accountingbody.com/jobs/accountant-1-ab12', 'https://accountingbody.com/jobs/accountant-2-ab12', 'https://accountingbody.com/jobs/listings'])
    expect(jobsBlock('ab', [job(1)], 1)?.text).not.toContain('Job: ')
  })
  it('in the e-mail every address of the block is a button and every other line is words, and a title\'s signs are not HTML', () => {
    const text = jobsBlock('ab', [job(1, { title: 'Head of <b>Tax</b> & Audit\nhttps://evil.example/', company_name: 'A "firm"' }), job(2)], 2)?.text ?? ''
    const parts = issueParts(text)
    expect(parts.filter(p => p.kind === 'button').map(p => p.value)).toEqual(['https://accountingbody.com/jobs/accountant-1-ab12', 'https://accountingbody.com/jobs/accountant-2-ab12', 'https://accountingbody.com/jobs/listings'])
    expect(parts.filter(p => p.kind === 'words')).toHaveLength(3)
    const html = issueHtml(AB_CONTACT_BRAND, 'S', text, 'u')
    expect(html).toContain('Head of &lt;b&gt;Tax&lt;/b&gt; &amp; Audit https://evil.example/, A &quot;firm&quot; (Leeds)')
    expect(html).not.toMatch(/<b>Tax|href="https:\/\/evil/)
  })
})

describe('reading the week', () => {
  const reader = (jobs: BlockJob[] | Error, total: number | Error) => (async (params: { countOnly?: boolean }) => {
    asked.push(params as Record<string, unknown>)
    const out = params.countOnly ? total : jobs
    if (out instanceof Error) throw out
    return out
  }) as never
  const asked: Record<string, unknown>[] = []
  it('asks for the newest jobs of the site in the last seven days, and for their number', async () => {
    asked.length = 0
    expect(await weekJobsBlock('et', reader([job(1)], 41))).toMatchObject({ kind: 'block', named: 1, total: 41 })
    expect(asked).toEqual([{ platform: 'et', postedWithin: JOBS_DAYS, limit: JOBS_MOST, sortBy: 'recent' }, { platform: 'et', postedWithin: JOBS_DAYS, countOnly: true }])
    expect([JOBS_DAYS, JOBS_MOST]).toEqual([7, 10])
  })
  it('no job in the week is said as none, and a failed read as a fault, never as none', async () => {
    expect(await weekJobsBlock('ab', reader([], 0))).toEqual({ kind: 'none' })
    // Jobs there are, and none of the newest can be written: that is said as such, not as no jobs.
    expect(await weekJobsBlock('ab', reader([job(1, { slug: 'Bad Slug' })], 1))).toEqual({ kind: 'unwritable' })
    expect(await weekJobsBlock('ab', reader([], 4))).toEqual({ kind: 'unwritable' })
    expect(await weekJobsBlock('ab', reader([job(1, { slug: 'Bad Slug' })], 0))).toEqual({ kind: 'unwritable' })
    expect(await weekJobsBlock('ab', reader(new Error('down'), 3))).toEqual({ kind: 'server-error' })
    expect(await weekJobsBlock('ab', reader([job(1)], new Error('down')))).toEqual({ kind: 'server-error' })
  })
})
