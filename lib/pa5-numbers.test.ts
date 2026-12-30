import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { lessonsBefore } from './lesson-numbers'

it('lessons are numbered through the whole course', () => {
  const chapters = [{ lessons: [1, 2, 3] }, { lessons: null }, {}, { lessons: [4, 5] }, { lessons: [6] }]
  expect([0, 1, 2, 3, 4].map(i => lessonsBefore(chapters, i))).toEqual([0, 3, 3, 3, 5])
})
it.each(['app/free-courses/[slug]/page.tsx', 'components/course/CourseSidebar.tsx', 'components/course/MobileNavDrawer.tsx'])('%s counts through', f => {
  const s = readFileSync(f, 'utf8'); expect(s).toMatch(/lessonsBefore\((course\.)?chapters, ci\) \+ li \+ 1/); expect(s).not.toMatch(/\{li \+ 1\}/)
})
it('and so do the module pages of ETICPA', () => { expect(readFileSync('components/eticpa/ModulePage.tsx', 'utf8')).toContain('{lessonsBefore(course.chapters, chapterIndex) + lessonIndex + 1}') })
