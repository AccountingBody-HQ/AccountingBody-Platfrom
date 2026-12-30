// WK6: an employer's words become the fields the filters compare; the choices of the filter; migration 0074.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { employerCountry, employerSalary } from './employer-job-details'
import { readEmployerJob } from './employer-job'
import { JOB_QUALIFICATIONS, jobQualificationsOn } from '@/app/jobs/listings/urlState'

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const s = (min: number, max: number, cur: string) => ({ salary_min: min, salary_max: max, salary_currency: cur })

describe('a salary written as words', () => {
  it.each([
    ['£40,000 – £50,000 per annum', s(40000, 50000, 'GBP')], ['£40,000-50,000', s(40000, 50000, 'GBP')], ['£45,000', s(45000, 45000, 'GBP')], ['45,000 GBP pa', s(45000, 45000, 'GBP')],
    ['£45k', s(45000, 45000, 'GBP')], ['£40-50k', s(40000, 50000, 'GBP')], ['£40k to £50k p.a.', s(40000, 50000, 'GBP')], ['$90,000 - $110,000 a year', s(90000, 110000, 'USD')],
    ['EUR 60000.00', s(60000, 60000, 'EUR')], ['600,000 ETB per year', s(600000, 600000, 'ETB')], ['  C$70,000   annually ', s(70000, 70000, 'CAD')],
  ])('%s', (text, want) => { expect(employerSalary(text)).toEqual(want) })
  it.each(['', 'Competitive', '45,000', '45,000 per annum', '£20 per hour', '£300 a day', '£3,000 per month', '£45,000 + £5,000 bonus', 'up to £45,000', 'from £45,000', '£45,000 - $50,000', '£50,000 - £40,000', '30,000 ETB', '30,000 Birr per month',
    '£300', '£45,000 plus car', '£45,00', '£40,000 – £50,000 (OTE £70,000)', '£99,999,999,999'])('is not guessed from: %s', (text) => { expect(employerSalary(text)).toBeNull() })
  it('nothing at all is nothing', () => { expect(employerSalary(undefined)).toBeNull(); expect(employerSalary(null)).toBeNull() })
})

describe('the country of a place written as words', () => {
  it.each([['London, UK', false, 'United Kingdom'], ['Addis Ababa, Ethiopia', false, 'Ethiopia'], ['Ethiopia', true, 'Ethiopia'], ['London', false, null], ['Leeds, West Yorkshire', false, null], ['Remote', true, 'Worldwide'], ['', true, 'Worldwide'], ['Remote', false, null], ['London', true, null], ['x, constructor', false, null], [undefined, false, null]] as const)('%s (remote %s)', (place, remote, want) => {
    expect(employerCountry(place, remote)).toBe(want)
  })
})

describe('the job an employer sends', () => {
  const body = { title: 'Accountant', company_name: 'X', description: 'y', location_text: 'London, UK', employer_email: 'a@example.com', employer_name: 'A', employer_company: 'X', application_url: 'https://example.com/apply', apply_method: 'external', salary_text: '£40,000 – £50,000 per annum' }
  it('carries the numbers and the country, and keeps the words', () => {
    const r = readEmployerJob(body, false)
    expect(r.ok && r.job).toMatchObject({ salary_text: body.salary_text, ...s(40000, 50000, 'GBP'), location_text: 'London, UK', location_country: 'United Kingdom' })
  })
  it('what is sent as a field stands before what is read from the words', () => {
    const r = readEmployerJob({ ...body, salary_min: 1, location_country: 'France' }, false)
    expect(r.ok && r.job).toMatchObject({ salary_min: 1, salary_max: undefined, salary_currency: undefined, location_country: 'France' })
  })
  it('an unclear salary and place stay empty', () => {
    const r = readEmployerJob({ ...body, salary_text: 'Competitive', location_text: 'London' }, false)
    expect(r.ok && r.job).toMatchObject({ salary_min: undefined, salary_max: undefined, salary_currency: undefined, location_country: undefined })
  })
  it('PA5: the place says which dollar is meant', () => {
    const of = (location_text: string) => { const r = readEmployerJob({ ...body, salary_text: '$90,000 per annum', location_text }, false); return r.ok && [r.job.salary_min, r.job.salary_currency] }
    expect(['Toronto, Canada', 'New York, United States', 'Leeds, UK', 'Somewhere'].map(of)).toEqual([[90000, 'CAD'], [90000, 'USD'], [undefined, undefined], [undefined, undefined]])
  })
  it('the currency is written only when it is known', () => { expect(read('lib/jobs.ts')).toContain('...(data.salary_currency ? { salary_currency: data.salary_currency } : {}),') })
})

describe('the choices', () => {
  it('EthioTax does not offer ETICPA twice', () => {
    expect(jobQualificationsOn(false)).toEqual([...JOB_QUALIFICATIONS])
    expect(jobQualificationsOn(true)).toEqual(JOB_QUALIFICATIONS.filter(q => q !== 'ETICPA'))
  })
  it('every qualification the form offers can be filtered, and the other way round', () => {
    const form = /const QUALIFICATIONS = \[([^\]]+)\]/.exec(read('app/jobs/post-a-job/PostAJobClient.tsx'))?.[1].match(/[A-Z]{3,}/g) ?? []
    expect([...form].sort()).toEqual([...JOB_QUALIFICATIONS].sort())
  })
})

describe('migration 0074', () => {
  const file = read('migrations/0074_job_filters_by_word_and_day.sql')
  it('stands as proven', () => { expect(createHash('sha256').update(file).digest('hex').slice(0, 16)).toBe('f6abab506ae45366') })
  it('changes only the bodies that 0073 left', () => {
    for (const md5 of ['f7bd5a4a0fab7ab6562aef8316104eb4', 'dad521f83fc92098fcfca666ca9b844c', 'e65ae09516ffd9a50a2e6abd20eeb606', 'e672e470e3d95c73337effa8182a9711']) expect(file).toContain(`'${md5}'`)
  })
})
