// Test helper (S-1b): the study lists as the pages see them with today's 15
// rows and a published note in every subject, for tests that render a page or
// the sitemap without a database. Use as
//   vi.mock('@/lib/study-subjects', async (orig) => ({ ...(await orig()), getStudyLists: async () => builtInStudyLists() }))
import type { StudyLists } from '@/lib/study-subjects'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'

export function builtInStudyLists(count = 5): StudyLists {
  const subjects = BUILT_IN_SUBJECTS.filter(s => s.kind === 'subject')
  return {
    subjects: [...subjects],
    examBodies: BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body'),
    subjectCounts: Object.fromEntries(subjects.filter(s => s.slug !== 'mock-exams').map(s => [s.slug, count])),
  }
}
