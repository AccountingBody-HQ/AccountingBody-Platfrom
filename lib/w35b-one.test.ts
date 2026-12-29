// W3-5b (D570 (4), D575): the Bookkeeping lesson addresses. Migration 0046 renames the 18 lessons
// test-3-chN-l1 to the house pattern <course>-chN-l1; the lesson page forwards each old address (308);
// saved progress under an old address still counts; the course pages read under new cache keys.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { currentLessonSlugs, movedLessonSlug } from '@/lib/course-display'

const read = (p: string) => readFileSync(p, 'utf8')
const BK = 'bookkeeping-essentials-recording-financial-transactions'
const FILE = read('migrations/0046_bookkeeping_lesson_addresses.sql')

/** Part B as `sed -n '/^BEGIN;/,/^COMMIT;/p'` extracts it. */
function partB(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^BEGIN;/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return lines.slice(start, end + 1).join('\n') + '\n'
}

describe('movedLessonSlug', () => {
  it('maps each of the 18 old Bookkeeping addresses to its new one', () => {
    for (let n = 1; n <= 18; n++) expect(movedLessonSlug(BK, `test-3-ch${n}-l1`)).toBe(`${BK}-ch${n}-l1`)
  })
  it('keeps the chapter and lesson numbers as they are', () => {
    expect(movedLessonSlug(BK, 'test-3-ch12-l3')).toBe(`${BK}-ch12-l3`)
  })
  it('leaves everything else alone', () => {
    expect(movedLessonSlug(BK, `${BK}-ch1-l1`)).toBeNull()
    expect(movedLessonSlug(BK, 'test-3-ch1-l1-x')).toBeNull()
    expect(movedLessonSlug(BK, 'test-3-ch0-l1')).toBeNull()
    expect(movedLessonSlug(BK, 'test-3-ch01-l1')).toBeNull()
    expect(movedLessonSlug(BK, 'test-3-')).toBeNull()
    expect(movedLessonSlug(BK, 'test-3-intro')).toBeNull()
    expect(movedLessonSlug(BK, 'TEST-3-ch1-l1')).toBeNull()
    expect(movedLessonSlug(BK, 'test-4-ch1-l1')).toBeNull()
    expect(movedLessonSlug('costing-foundations-management-information-for-beginners', 'test-3-ch1-l1')).toBeNull()
    expect(movedLessonSlug('test-3', 'test-3-ch1-l1')).toBeNull()
    expect(movedLessonSlug('constructor', 'test-3-ch1-l1')).toBeNull()
    expect(movedLessonSlug('__proto__', 'test-3-ch1-l1')).toBeNull()
  })
})

describe('currentLessonSlugs (saved progress)', () => {
  it('turns old Bookkeeping addresses into new ones, each address once, order kept', () => {
    expect(currentLessonSlugs(BK, ['test-3-ch1-l1', `${BK}-ch2-l1`, `${BK}-ch1-l1`, 'test-3-ch2-l1', 'test-3-ch3-l1']))
      .toEqual([`${BK}-ch1-l1`, `${BK}-ch2-l1`, `${BK}-ch3-l1`])
  })
  it('leaves other courses as saved (repeats removed)', () => {
    const c = 'costing-foundations-management-information-for-beginners'
    expect(currentLessonSlugs(c, [`${c}-ch1-l1`, 'test-3-ch1-l1', `${c}-ch1-l1`])).toEqual([`${c}-ch1-l1`, 'test-3-ch1-l1'])
  })
  it('a damaged saved value gives no ticks rather than an error', () => {
    expect(currentLessonSlugs(BK, null)).toEqual([])
    expect(currentLessonSlugs(BK, 'test-3-ch1-l1')).toEqual([])
    expect(currentLessonSlugs(BK, { a: 1 })).toEqual([])
    expect(currentLessonSlugs(BK, [1, null, 'test-3-ch4-l1', { x: 1 }])).toEqual([`${BK}-ch4-l1`])
  })
})

describe('the code that uses them', () => {
  it('the lesson page forwards a moved lesson only when the address is not found', () => {
    const page = read('app/free-courses/[slug]/learn/[lessonSlug]/page.tsx')
    expect(page).toContain("import { notFound, permanentRedirect } from 'next/navigation'")
    expect(page).toContain("import { courseTitleFor, movedLessonSlug } from '@/lib/course-display'")
    expect(page).toContain([
      '  const data = siteTexts(await getPublicLessonData(slug, lessonSlug), isEthioTax)',
      '  if (!data) {',
      "    // W3-5b (D575): a renamed lesson's old address forwards permanently (308) to its new one.",
      '    // Only when the new address really is a lesson, so a mistyped old address is still a plain 404.',
      '    const moved = movedLessonSlug(slug, lessonSlug)',
      '    if (moved && (await getPublicLessonData(slug, moved))) permanentRedirect(`/free-courses/${slug}/learn/${moved}`)',
      '    notFound()',
      '  }',
    ].join('\n'))
    expect(page).not.toContain('if (!data) notFound()')
  })
  it('saved progress is read through currentLessonSlugs, under the same device key', () => {
    const tracker = read('components/course/ProgressTracker.tsx')
    expect(tracker).toContain("import { currentLessonSlugs } from '@/lib/course-display'")
    expect(tracker).toContain('const now = stored ? currentLessonSlugs(courseSlug, JSON.parse(stored)) : []')
    expect(tracker).toContain('const getKey = (courseSlug: string) => `course_progress_${courseSlug}`')
    expect(tracker).not.toContain('setCompleted(JSON.parse(stored))')
  })
  it('the public course and lesson reads use the new cache keys; the course list key is unchanged', () => {
    const lib = read('lib/coursesNew.ts')
    expect(lib).toContain("const PUBLIC_COURSE_KEY = ['public-course-by-slug', 'v2']")
    expect(lib).toContain("const PUBLIC_LESSON_KEY = ['public-lesson-data', 'v2']")
    expect(lib).toContain("const PUBLISHED_COURSES_KEY = ['published-courses']")
  })
})

describe('migration 0046', () => {
  it('says NOT APPLIED and why', () => {
    const header = FILE.split('\n').filter(l => l.startsWith('--')).slice(0, 30).join('\n')
    for (const words of ['NOT APPLIED', 'W3-5b', 'D575', 'test-3-chN-l1 -> bookkeeping-essentials-recording-financial-transactions-chN-l1']) expect(header).toContain(words)
  })
  it('Part B changes only the slug of the Bookkeeping lessons, once, and checks itself before COMMIT', () => {
    const b = partB(FILE)
    expect(b.startsWith("BEGIN;\nSET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '30s';\n")).toBe(true)
    expect(b.endsWith("SELECT 'b|done|moved|18';\nCOMMIT;\n")).toBe(true)
    expect(b.match(/^\s*UPDATE /gm)).toHaveLength(1)
    expect(b).toContain("     SET slug = 'bookkeeping-essentials-recording-financial-transactions-' || substring(slug FROM 8)\n   WHERE course_id = c_id\n")
    expect(b).toContain("RAISE EXCEPTION 'w35b_stop: % courses with the Bookkeeping address, expected 1', n_course;")
    expect(b).toContain('IF n_all <> 18 OR n_old <> 18 OR n_new <> 0 THEN')
    expect(b).toContain('IF n_moved <> 18 OR n_old <> 0 OR n_new <> 18 OR n_all <> 18 THEN')
    expect(b).not.toMatch(/\b(INSERT|DELETE|DROP|ALTER|GRANT|REVOKE|TRUNCATE)\b/)
    expect('test-3-'.length + 1).toBe(8)
    expect(`${BK}-`.length + 1).toBe(57)
  })
  it('keeps the undo as comments only', () => {
    const c = FILE.slice(FILE.indexOf('-- Part C'))
    expect(c).toContain("--      SET slug = 'test-3-' || substring(l.slug FROM 57)")
    expect(c.split('\n').filter(l => l.trim() && !l.startsWith('--'))).toEqual([])
  })
  it('is listed once in the README, directly below 0045', () => {
    const lines = read('migrations/README.md').split('\n')
    const rows = lines.filter(l => l.startsWith('| `0046_bookkeeping_lesson_addresses.sql` |'))
    expect(rows).toHaveLength(1)
    expect(lines[lines.indexOf(rows[0]) - 1].startsWith('| `0045_article_regions.sql` |')).toBe(true)
    expect(rows[0]).toContain('(D570, D575, D576)') // ET-H2: the row now says when Part B really ran (D576)
  })
  it('Part B is the proven text', () => {
    expect(createHash('sha256').update(partB(FILE)).digest('hex').slice(0, 16)).toBe('71d2d68ed21deaed')
  })
})
