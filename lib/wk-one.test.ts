// WK1: a long text leaves for EthioTax with the Worker's own words in it (its length travels with it), and the marks of
// a course are told to the whole page.
import { describe, expect, it } from 'vitest'
import * as ReactModule from 'react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ET_WORDING_PAIRS, LONG_TEXT, siteTexts, workerWords } from '@/lib/et-wording'

;(globalThis as { React?: unknown }).React = ReactModule

// The replacements of the EthioTax Worker (its applyReplacements, 29 Dec 2026), without its two form keys and owner tags,
// which no stored text holds.
function worker(text: string): string {
  const mails: string[] = []
  let t = text.replace(/[A-Za-z0-9._%+-]+@accountingbody\.com/gi, (m) => { mails.push(m); return `§§MAIL${mails.length - 1}§§` })
  for (const [a, b] of [['accountingbody.com', 'ethiotax.com'], ['/study/icaew', '/study/eticpa'], ['ICAEW / ACA', 'ETICPA / CPA'], ['ICAEW/ACA', 'ETICPA/CPA'], ['ICAEW', 'ETICPA'], ['ACCOUNTING BODY', 'ETHIOTAX'], ['Accounting Body', 'EthioTax'], ['AccountingBody', 'EthioTax'], ['@accountingbody', '@ethiotax'], ['@AccountingBody', '@EthioTax']]) t = t.split(a).join(b)
  return t.replace(/§§MAIL(\d+)§§/g, (_, i) => mails[Number(i)])
}
const HARD = [
  'ICAEW members, ICAEW / ACA, ICAEW/ACA and ACCOUNTING BODY, Accounting Body, AccountingBody.',
  'See https://accountingbody.com/study/icaew/note and www.accountingbody.com or @accountingbody and @AccountingBody.',
  'Write to info@accountingbody.com, INFO@AccountingBody.com or first.last@accountingbody.com about ICAEW.',
  'info@accountingbody.com', 'nothing of ours here £2,400', '', 'ICAEW@accountingbody.com ICAEW',
]

describe('workerWords', () => {
  it('gives exactly what the Worker would make, so the Worker finds nothing left to change', () => {
    for (const text of HARD) {
      expect(workerWords(text), text).toBe(worker(text))
      expect(worker(workerWords(text)), text).toBe(workerWords(text))
    }
  })
  it('keeps our e-mail addresses and changes the address of the site', () => {
    expect(workerWords('info@accountingbody.com · https://accountingbody.com/x')).toBe('info@accountingbody.com · https://ethiotax.com/x')
  })
  it('holds every pair of the site wording', () => {
    for (const [from, to] of ET_WORDING_PAIRS) expect(workerWords(from)).toBe(to)
  })
})

describe('siteTexts', () => {
  const long = 'ICAEW rules. '.repeat(20)
  const row = { title: 'ICAEW', exam_body: ['ICAEW', 'ACCA'], content: long, deep: [{ text: long, n: 3, none: null }], at: new Date(0) }
  it('gives Accounting Body the very same value', () => { expect(siteTexts(row, false)).toBe(row) })
  it('changes the long texts at every depth, never a name, a code or a key, and never the read row itself', () => {
    const before = JSON.stringify(row), out = siteTexts(row, true)
    expect(out.content).toBe(long.split('ICAEW').join('ETICPA'))
    expect(out.deep[0]).toEqual({ text: out.content, n: 3, none: null })
    expect([out.title, out.exam_body, out.at]).toEqual(['ICAEW', ['ICAEW', 'ACCA'], row.at])
    expect(JSON.stringify(row)).toBe(before)
  })
  it('a missing value stays missing', () => { expect([siteTexts(null, true), siteTexts(undefined, true)]).toEqual([null, undefined]) })
  it('a text counts as long well before the length that travels', () => {
    expect(LONG_TEXT).toBeLessThanOrEqual(512)
    expect(siteTexts('ICAEW'.padEnd(LONG_TEXT, '.'), true)).toContain('ETICPA')
    expect(siteTexts('ICAEW'.padEnd(LONG_TEXT - 1, '.'), true)).toContain('ICAEW')
  })
})

describe('the hidden labels', () => {
  const label = { '@type': 'Article', description: 'ICAEW and Accounting Body </script>' + ' A long text.'.repeat(80), url: 'https://accountingbody.com/articles/x' }
  const html = async (et: boolean) => {
    const { default: StructuredData } = await import('@/components/StructuredData')
    const { renderToStaticMarkup } = await import('react-dom/server')
    return renderToStaticMarkup(ReactModule.createElement(StructuredData, { data: label, isEthioTax: et }))
  }
  it('are ready for the Worker on EthioTax and unchanged on Accounting Body', async () => {
    const ab = await html(false), et = await html(true)
    expect(ab).toContain('ICAEW and Accounting Body \\u003c/script>')
    expect(et).toBe(worker(ab)); expect(worker(et)).toBe(et)
  })
  it('of a job too', async () => {
    const { JobPostingStructuredData } = await import('@/app/jobs/[slug]/structured-data')
    const job = { id: '1', title: 'ICAEW Accountant', company_name: 'X', description: 'ICAEW', created_at: '2026-12-01T00:00:00Z', published_at: null, location_country: null, location_remote: false, employment_type: null, expires_at: null }
    const json = (brandName: string) => (JobPostingStructuredData({ job: job as never, brandName }) as { props: { dangerouslySetInnerHTML: { __html: string } } }).props.dangerouslySetInnerHTML.__html
    expect(json('EthioTax')).not.toContain('ICAEW'); expect(json('Accounting Body')).toContain('ICAEW')
  })
})

describe('every page that prints a stored text prepares it', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)])
  it('each read of a stored text on a page of both sites goes through siteTexts: a note, its film and its questions, a job, a lesson, a course, a set', () => {
    // A read for the site map, for the address or for a yes or no prints nothing: those lines stand here by name
    // (app/[slug] only forwards old addresses; the explainer page prepares its set with its explainer).
    const quiet = /getPublicQuestionSetBySlug\(setSlug\)|generateStaticParams|getCourseBySlug\(c\.slug\)|\.catch\(\(\) => null\)|&& \(await getPublicLessonData/
    const read = /await (?:getArticleBySlug|videoOf|notePracticeQuiz|getJobById|getPublicLessonData|getPublicCourseBySlug|getPublicQuestionSetBySlug|getPlannedCourse|findListing)\(/
    const bare = files('app').filter((f) => f.endsWith('page.tsx') && f !== join('app', '[slug]', 'page.tsx') && !/admin|content/.test(f)).flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => read.test(l) && !quiet.test(l) && !l.includes('siteTexts(')).map((l) => `${f}: ${l.trim()}`))
    expect(bare).toEqual([])
  })
  it('a page that shows a text through HtmlRenderer or the question player uses siteTexts', () => {
    const pages = files('app').filter((f) => f.endsWith('page.tsx'))
      .filter((f) => /<(HtmlRenderer|QuizRenderer|CourseTestPlayer|PlannedLesson)\b/.test(readFileSync(f, 'utf8')))
    expect(pages.length).toBeGreaterThanOrEqual(5)
    for (const f of pages) expect(readFileSync(f, 'utf8'), f).toContain('siteTexts(')
  })
})

describe('the marks of a course', () => {
  const src = readFileSync('components/course/ProgressTracker.tsx', 'utf8')
  it('are told to this page after each change, and a reset says that they are gone', () => {
    // The marks themselves are sent: a device that refuses to keep one does not take it from the page.
    expect(src.match(/tellPage\(courseSlug, last\)\n/g)).toHaveLength(4)
    expect(src).toContain('setCompleted([])\n    last.current = []\n    tellPage(courseSlug, last)')
    expect(src.match(/      last\.current = next\n/g)).toHaveLength(3)
    expect(src).toContain('detail: { courseSlug, marks: marks.current }')
    expect(src).toContain('window.removeEventListener(CHANGED, here)')
    // What the device refused to keep is not read again over the page's own marks.
    expect(src).toContain('if (refused.has(courseSlug)) return'); expect(src.match(/      keep\(courseSlug, next\)\n/g)).toHaveLength(3)
  })
  it('the last lesson does not say that the course is complete', () => {
    const page = readFileSync('app/free-courses/[slug]/learn/[lessonSlug]/page.tsx', 'utf8')
    expect(page).not.toContain('Course Complete'); expect(page).toContain('This is the last lesson')
  })
})
