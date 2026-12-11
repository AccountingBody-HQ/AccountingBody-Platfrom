import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

// RJ-1 (D472 plan, D473 approval): four small job page fixes — the trailing
// job-board tag is not shown or kept, hybrid jobs say "Hybrid", no salary
// means one quiet line instead of a big card, and a Save button sits beside
// Share on open jobs. No database step; stored rows are unchanged.

import { stripTrailingBoardTag, workModeLabel } from '@/lib/job-display'
import { normalise } from '@/lib/ingestion/normalise'
import { makeProvider } from '@/lib/test-helpers/provider-fixture'
import { SaveJobButton } from '@/app/jobs/[slug]/SaveJobButton'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const count = (s: string, sub: string) => s.split(sub).length - 1

describe('stripTrailingBoardTag', () => {
  it('removes a trailing tag after a space, a full stop or on its own last line', () => {
    expect(stripTrailingBoardTag('Ensure statutory compliance. J-18808-Ljbffr')).toBe('Ensure statutory compliance.')
    expect(stripTrailingBoardTag('First line.\nSecond line.\nJ-123-Ljbffr\n')).toBe('First line.\nSecond line.')
    expect(stripTrailingBoardTag('Done.J-1234567-Ljbffr')).toBe('Done.')
    expect(stripTrailingBoardTag('DoneJ-1234567-Ljbffr')).toBe('DoneJ-1234567-Ljbffr')
  })
  it('never touches the middle of a text, other shapes or text without a tag', () => {
    expect(stripTrailingBoardTag('Ref J-18808-Ljbffr then more words.')).toBe('Ref J-18808-Ljbffr then more words.')
    expect(stripTrailingBoardTag('Ends with J-18808-Other')).toBe('Ends with J-18808-Other')
    expect(stripTrailingBoardTag('Ends with J-12-Ljbffr')).toBe('Ends with J-12-Ljbffr')
    expect(stripTrailingBoardTag('Plain description.')).toBe('Plain description.')
    expect(stripTrailingBoardTag('')).toBe('')
  })
})

describe('workModeLabel', () => {
  const job = (location_remote: boolean, title: string, location_text: string) => ({ location_remote, title, location_text })
  it('remote stays Remote', () => {
    expect(workModeLabel(job(true, 'Tax Manager', 'Remote'))).toBe('Remote')
    expect(workModeLabel(job(true, 'Tax Manager (Hybrid)', 'London'))).toBe('Remote')
  })
  it('the word hybrid in the title or the place gives Hybrid (any letter case)', () => {
    expect(workModeLabel(job(false, 'Management Accountant (Hybrid)', 'London'))).toBe('Hybrid')
    expect(workModeLabel(job(false, 'Management Accountant', 'London - HYBRID'))).toBe('Hybrid')
  })
  it('otherwise On-site, also for words that only contain "hybrid"', () => {
    expect(workModeLabel(job(false, 'Management Accountant', 'London'))).toBe('On-site')
    expect(workModeLabel(job(false, 'Hybridisation Analyst', 'Leeds'))).toBe('On-site')
  })
})

describe('the importer', () => {
  const provider = makeProvider({ field_mapping: { title: 'title', company_name: 'company_name', location_text: 'location_text', description: 'description', application_url: 'application_url' } })
  const run = (description: string) =>
    normalise({ title: 'Client Portfolio Accountant', company_name: 'Acme Corp', location_text: 'Cape Town, South Africa', description, application_url: 'https://example.com/a' }, provider)
  it('does not keep a trailing job-board tag (description and excerpt)', () => {
    const job = run('<p>Manage a client portfolio and ensure statutory compliance.</p><p>J-18808-Ljbffr</p>')
    expect(job.description).toBe('Manage a client portfolio and ensure statutory compliance.')
    expect(job.excerpt ?? '').not.toContain('Ljbffr')
  })
  it('keeps every other description exactly as before (list items keep a bullet since RJ-2, D476)', () => {
    expect(run('<p>Own the ledgers.</p><ul><li>Close</li><li>Report</li></ul>').description).toBe('Own the ledgers.\n \n• Close\n\n• Report')
  })
})

describe('the job page source', () => {
  const src = read('app/jobs/[slug]/page.tsx')
  it('shows the stored text without the trailing tag, and the noindex rule still reads the stored length', () => {
    expect(src).toContain('description: stripTrailingBoardTag(job.description),')
    expect(src).toContain('excerpt: job.excerpt === null ? null : stripTrailingBoardTag(job.excerpt),')
    expect(src).toContain('storedDescriptionLength: job.description.length,')
    expect(src).toContain("robots: lifecycle === 'closed_noindex' || storedDescriptionLength < SHORT_DESCRIPTION_CHARS")
    expect(src).not.toContain('job.description.length < SHORT_DESCRIPTION_CHARS')
  })
  it('the facts use the work-mode label', () => {
    expect(src).toContain('    workModeLabel(job),\n    `Posted ${formatRelativeDate(postedDate)}`,\n')
    expect(src).not.toContain("job.location_remote ? 'Remote' : 'On-site'")
  })
  it('a salary keeps the big card; no salary is one quiet line', () => {
    expect(src).toContain('{salary ? (')
    expect(src).toContain('<p className="text-[15px] text-slate-500">Salary not listed</p>')
    expect(count(src, 'Salary not listed')).toBe(2)
    expect(src).toContain('<span className="text-[14.5px] text-slate-500">a year</span>')
    expect(src).toContain('Estimated, not confirmed by the employer')
  })
  it('Save sits beside Share, on open jobs only', () => {
    expect(src).toContain('{isOpen && <SaveJobButton jobId={job.id} jobTitle={displayTitle} brandColor={brandColor} />}')
    expect(src).toContain('<ShareButton url={shareUrl} jobTitle={displayTitle} brandColor={brandColor} />')
  })
})

describe('the listings card summary', () => {
  it('shows the excerpt without the trailing tag', () => {
    const src = read('app/jobs/listings/JobListingsClient.tsx')
    expect(src).toContain('{stripTrailingBoardTag(job.excerpt)}</p>')
  })
})

describe('SaveJobButton', () => {
  it('starts as Save, pressed false, with the job title in its label', () => {
    const out = renderToStaticMarkup(React.createElement(SaveJobButton, { jobId: 'j1', jobTitle: 'Tax Manager', brandColor: '#0C1A3D' }))
    expect(out).toContain('aria-pressed="false"')
    expect(out).toContain('aria-label="Save Tax Manager to saved jobs"')
    expect(out).toContain('<span>Save</span>')
    expect(out).not.toContain('role="alert"')
  })
  it('uses the shared saved-jobs hook (nothing new kept on the device)', () => {
    const src = read('app/jobs/[slug]/SaveJobButton.tsx')
    expect(src).toContain("import { useSavedJobs } from '@/app/jobs/saved/useSavedJobs'")
    for (const bad of ['localStorage', 'sessionStorage', 'document.cookie', 'fetch(']) expect(src).not.toContain(bad)
  })
})
