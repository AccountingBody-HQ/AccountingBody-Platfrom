import ScholarshipsAdmin from '@/components/scholarships/ScholarshipsAdmin'
import { requireAdmin } from '@/lib/admin-auth'

// The admin "Scholarships" screen (SC-1, D691, D692): add, draft from the official page, check and publish.
// All logic lives in components/scholarships and lib/scholarships-*.
export default async function ScholarshipsPage() {
  await requireAdmin()
  return <ScholarshipsAdmin apiUrl="/api/roodber8/scholarships" />
}
