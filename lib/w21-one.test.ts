import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readEmployerJob } from '@/lib/employer-job'

// W2-1 (D465, building D306): free employer posting. The Post a Job form sends
// the listing to /api/jobs/employer/submit: person check first, then the
// listing is saved as "pending approval" with payment status "free"; nothing
// goes live until an admin approves it. The £9 wording is gone everywhere.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const GOOD = {
  title: ' Financial Accountant ', company_name: 'Example Ltd', description: 'A role.', location_text: 'London',
  employer_email: 'Boss@Example.com ', employer_name: 'Sam Boss', employer_company: 'Example Ltd',
}

describe('readEmployerJob', () => {
  it('reads a complete listing as a free employer listing for the right site', () => {
    const r = readEmployerJob({ ...GOOD, employment_type: 'permanent', seniority_level: 'senior', qualifications_required: ['ACCA', 3] }, false)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.job.title).toBe('Financial Accountant')
    expect(r.job.employer_email).toBe('boss@example.com')
    expect(r.job.source).toBe('employer')
    expect(r.job.free_listing).toBe(true)
    expect(r.job.platform).toEqual(['ab'])
    expect(r.job.employment_type).toBe('permanent')
    expect(r.job.seniority_level).toBe('senior')
    expect(r.job.qualifications_required).toEqual(['ACCA'])
    expect(typeof r.job.manage_token).toBe('string')
    expect(readEmployerJob(GOOD, true).ok && (readEmployerJob(GOOD, true) as { job: { platform: string[] } }).job.platform).toEqual(['et'])
  })
  it('refuses a missing required field, and anything that is not an object', () => {
    for (const field of Object.keys(GOOD)) {
      const r = readEmployerJob({ ...GOOD, [field]: '  ' }, false)
      expect(r).toEqual({ ok: false, error: `Missing required field: ${field}` })
    }
    expect(readEmployerJob(null, false).ok).toBe(false)
    expect(readEmployerJob([GOOD], false).ok).toBe(false)
  })
  it('drops values the database would refuse; unknown apply methods become external', () => {
    const r = readEmployerJob({ ...GOOD, employment_type: 'gig', seniority_level: 'boss', apply_method: 'fax' }, false)
    expect(r.ok && r.job.employment_type).toBeUndefined()
    expect(r.ok && r.job.seniority_level).toBeUndefined()
    expect(r.ok && r.job.apply_method).toBe('external')
    expect(readEmployerJob({ ...GOOD, apply_method: 'platform' }, false).ok).toBe(false)
  })
})

describe('the submit route', () => {
  const route = read('app/api/jobs/employer/submit/route.ts')
  it('checks the person first, then saves, then emails', () => {
    const check = route.indexOf('verifyHumanCheck(')
    const save = route.indexOf('createJob(')
    expect(check).toBeGreaterThan(-1)
    expect(save).toBeGreaterThan(check)
    expect(route.indexOf('sendJobConfirmationEmail(')).toBeGreaterThan(save)
    expect(route.indexOf('sendAdminJobNotificationEmail(')).toBeGreaterThan(save)
    expect(route).toContain("if (!humanCheck.ok) return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })")
    expect(route).not.toMatch(/lemon|checkout|stripe/i)
  })
  it('createJob: a free employer listing waits for approval, a paid one for payment', () => {
    const jobs = read('lib/jobs.ts')
    expect(jobs).toContain("const awaitsPayment = source === 'employer' && data.free_listing !== true")
    expect(jobs).toContain("const status: JobStatus = awaitsPayment ? 'pending_payment' : 'pending_approval'")
    expect(jobs).toContain("const paymentStatus: PaymentStatus = awaitsPayment ? 'unpaid' : 'free'")
  })
})

describe('the form and the wording (D465)', () => {
  it('Post a Job sends to the free route with the person check, and names no price', () => {
    const client = read('app/jobs/post-a-job/PostAJobClient.tsx')
    expect(client).toContain("fetch('/api/jobs/employer/submit'")
    expect(client).not.toContain('/api/jobs/employer/checkout')
    expect(client).toContain('<PersonCheck ref={personCheck} onToken={setPersonCheckToken} isEthioTax={isEthioTax} />')
    expect(client).toContain("'cf-turnstile-response': personCheckToken,")
    expect(client).toContain("{ number: 3, label: 'Your Details & Submit', shortLabel: 'Submit' },")
    expect(client).toContain('<p className="text-white font-display text-4xl mb-2">Free</p>')
    expect(client).toContain('Our team checks every listing before it goes live, usually within 24 hours.')
    expect(client).toContain('Submit for review')
  })
  it('no £9 or payment-provider words on any public page, the menu or the home page', () => {
    for (const f of ['app/jobs/post-a-job/PostAJobClient.tsx', 'app/jobs/post-a-job/page.tsx', 'components/layout/nav-data.ts', 'app/page.tsx']) {
      const s = read(f)
      expect(s).not.toContain('£9')
      expect(s).not.toContain('Lemon Squeezy')
    }
    expect(read('components/layout/nav-data.ts').split("description: 'List your own vacancy free — checked by our team, live for 60 days' },").length - 1).toBe(2)
    expect(read('app/page.tsx').split('<span>Post a job free →</span>').length - 1).toBe(2)
    expect(read('app/jobs/post-a-job/page.tsx')).toContain("facts={['Free to post', 'Reviewed within 24 hours', 'Live for 60 days']}")
  })
  it('employer email: no payment thanks; employer-typed text is escaped', () => {
    const emails = read('lib/jobEmails.ts')
    expect(emails).not.toContain('Thank you for your payment.')
    expect(emails).toContain('Thank you. Your job listing has been received and is now with our team for review.')
    expect(emails).toContain('${escapeHtml(job.title)}')
    expect(emails).toContain('${escapeHtml(job.employer_name)}')
    expect(emails).toContain('${escapeHtml(firstName)}')
    // In HTML parts only the escaped forms are used for employer-typed text.
    const html = emails.split('\n').filter(l => !l.includes('subject:'))
    for (const l of html) expect(l).not.toMatch(/\$\{job\.(title|company_name|location_text|employer_name|employer_email|employer_company|rejection_reason)\}/)
  })
})
