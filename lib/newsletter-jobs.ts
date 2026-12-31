// W2-2 (D470): the week's new jobs of one site, as plain lines for an issue of the newsletter. Server only (it reads the jobs).
// The lines go into the issue's text, where the team can change them; the e-mail's own rule turns a line that holds only an
// address of one of our sites into a button (lib/newsletter-words.ts) and escapes every sign (lib/newsletter-send.ts).
import { getActiveDirectJobs } from './jobs'
import { reportServerError } from './report-error'
import { newsletterDomain, type NewsletterPlatform } from './newsletter-tokens'
import { SITE_NAMES } from './newsletter-words'

export const JOBS_DAYS = 7
/** How many jobs a block names: an e-mail is read on a phone. The block's first line says how many there are in all. */
export const JOBS_MOST = 10
export const JOB_TITLE_MOST = 120

export type BlockJob = { title: string; company_name: string | null; location_text: string | null; slug: string }

/** Other people's words on one line: no control signs, no line ends, single spaces, and cut at a length. */
export function oneLine(value: unknown, most: number): string {
  const text = typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim() : ''
  return text.length > most ? text.slice(0, most - 1).trimEnd() + '…' : text
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/

/** The block of lines for the issue's text; null when no job can be named. */
export function jobsBlock(platform: NewsletterPlatform, jobs: readonly BlockJob[], total: number): { text: string; named: number; total: number } | null {
  const domain = newsletterDomain(platform)
  const named = jobs.filter(job => SLUG.test(job.slug) && oneLine(job.title, JOB_TITLE_MOST)).slice(0, JOBS_MOST)
  if (named.length === 0) return null
  const all = Math.max(total, named.length)
  const lines = [`New jobs this week on ${SITE_NAMES[platform]} (${all.toLocaleString('en-GB')} in the last seven days):`]
  for (const job of named) {
    const employer = oneLine(job.company_name, 80), place = oneLine(job.location_text, 80)
    const words = oneLine(job.title, JOB_TITLE_MOST) + (employer ? ', ' + employer : '') + (place ? ' (' + place + ')' : '')
    // nl3: a title that is nothing but an address would stand alone and become a button of its own: it gets a word before it.
    lines.push(/^https?:\/\//i.test(words) ? 'Job: ' + words : words, `https://${domain}/jobs/${job.slug}`)
  }
  lines.push(all > named.length ? `All ${all.toLocaleString('en-GB')} are on the site:` : 'All jobs are on the site:', `https://${domain}/jobs/listings`)
  // An address stands alone between empty lines, so that the e-mail shows it as a button under its job.
  const text = lines.map((line, i) => (line.startsWith('https://') ? '\n' + line + (i < lines.length - 1 ? '\n' : '') : line)).join('\n').replace(/\n{3,}/g, '\n\n')
  return { text, named: named.length, total: all }
}

/** `none`: no job in the week. `unwritable`: there are jobs, and none of the newest can be written (no title, or an address that does not fit). */
export type JobsResult = { kind: 'block'; text: string; named: number; total: number } | { kind: 'none' } | { kind: 'unwritable' } | { kind: 'server-error' }

/** The week's new jobs of the site, the newest first. A failed read is said as such, never as "no jobs". */
export async function weekJobsBlock(platform: NewsletterPlatform, read: typeof getActiveDirectJobs = getActiveDirectJobs): Promise<JobsResult> {
  try {
    const [jobs, total] = await Promise.all([
      read({ platform, postedWithin: JOBS_DAYS, limit: JOBS_MOST, sortBy: 'recent' }),
      read({ platform, postedWithin: JOBS_DAYS, countOnly: true }),
    ])
    const block = jobsBlock(platform, jobs, total)
    return block ? { kind: 'block', ...block } : jobs.length === 0 && total === 0 ? { kind: 'none' } : { kind: 'unwritable' }
  } catch (error) {
    reportServerError('admin newsletter jobs not read', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
}
