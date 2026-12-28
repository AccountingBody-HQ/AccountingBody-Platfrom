import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CERTIFICATE_WORDING as W, NAME_MAX, PASS_MARK, certificateFile, certificateLines, certificateName, certificateState } from './course-certificate'
import { wrap } from './certificate-pdf'
import { PLANNED_WORDING } from './course-planned-wording'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('the certificate of completion', () => {
  it('needs every lesson marked complete and the pass mark in the final test, and says which is missing', () => {
    const l = ['a', 'b']
    expect([certificateState(null, l, ['a']), certificateState(null, l, ['b', 'a']), certificateState(100, l, ['a']), certificateState(PASS_MARK - 1, l, l), certificateState(PASS_MARK, l, [...l, 'gone'])]).toEqual(['lessons', 'open', 'lessons', 'score', 'ready'])
    // A course without lessons is no completed course.
    expect(certificateState(100, [], [])).toBe('lessons')
    expect(PASS_MARK).toBe(70)
    expect(PLANNED_WORDING.certificate).toContain(`(${PASS_MARK}% or more)`)
  })
  it('prints a name in any alphabet as one line, and none that is too short or too long', () => {
    expect([certificateName('  Alex   Example '), certificateName('አበበ በቀለ'), certificateName('Zoë\u0000\u202eO’Neill\n')]).toEqual(['Alex Example', 'አበበ በቀለ', 'ZoëO’Neill'])
    expect([certificateName(''), certificateName(' x '), certificateName('\u200b\u200b\u200b'), certificateName('n'.repeat(NAME_MAX + 1))]).toEqual([null, null, null, null])
    expect(certificateName('n'.repeat(NAME_MAX))).toHaveLength(NAME_MAX)
  })
  it('its lines say what was completed, and that it is no qualification', () => {
    const lines = certificateLines({ name: 'Alex Example', course: 'Books of a Small Firm', lessons: 12, time: '6 hours', day: '28 December 2026', site: 'Accounting Body' })
    expect(lines).toEqual(['Certificate of Completion', 'Alex Example', 'has completed the free online course', 'Books of a Small Firm', '12 lessons · about 6 hours · 28 December 2026', 'Accounting Body', W.note])
    expect(certificateLines({ name: 'A B', course: 'C', lessons: 1, time: '', day: '1 May 2027', site: 'S' })[4]).toBe('1 lesson · 1 May 2027')
    expect(W.note).toContain('It is not a qualification, an accreditation or a licence')
    expect(JSON.stringify({ ...W, note: '' })).not.toMatch(/accredit|qualif|award|diploma|certified|recogni/i)
    // The file is named by the course, never by the person.
    expect([certificateFile('books-of-a-small-firm'), certificateFile('../x')]).toEqual(['certificate-books-of-a-small-firm.pdf', 'certificate-x.pdf'])
  })
  it('breaks a long title into lines that fit', () => {
    expect(wrap(t => t.length, 'one two three four', 9)).toEqual(['one two', 'three', 'four'])
    expect(wrap(t => t.length, 'just fits it', 9)).toEqual(['just fits', 'it'])
    expect(wrap(t => t.length, 'unbreakable x', 5)).toEqual(['unbreakable', 'x'])
  })
  // UK GDPR and PECR: the name is typed for one paper made here.
  it('sends nothing and stores nothing: no request, no device storage, in any file of it', () => {
    for (const f of ['lib/course-certificate.ts', 'lib/certificate-pdf.ts', 'components/course/CourseTestPlayer.tsx']) expect([f, /fetch\(|sendBeacon|XMLHttp|localStorage|sessionStorage|indexedDB|document\.cookie|gtag|dataLayer/.test(read(f))]).toEqual([f, false])
    expect(W.privacy).toContain('not sent to us and not saved')
  })
  it('is offered on the course\'s last marked test only, and the player tells the score when it is submitted or started again', () => {
    const page = read('app/free-courses/[slug]/test/[item]/page.tsx')
    expect(page).toContain("const isFinal = planned.items.filter(i => i.kind !== 'exercise').at(-1)?.key === item")
    expect(page).toContain('site: name } : null}')
    const player = read('components/QuizBankRenderer.tsx')
    expect(player).toContain('onClick={() => { setSubmitted(true); onScore?.(marksOf(questions, answers).pct) }}')
    expect(player).toContain('    onScore?.(null)\n')
  })
})
