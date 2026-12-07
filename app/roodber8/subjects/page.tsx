import SubjectsAdmin from '@/components/subjects/SubjectsAdmin'
import { requireAdmin } from '@/lib/admin-auth'

// The admin "Subjects" screen (S-1a, D443): the one list of study subjects and exam bodies.
// All logic lives in components/subjects and lib/subjects-*.
export default async function SubjectsPage() {
  await requireAdmin()
  return <SubjectsAdmin apiUrl="/api/roodber8/subjects" />
}
