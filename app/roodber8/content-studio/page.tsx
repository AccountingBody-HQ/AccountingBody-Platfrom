import ContentStudio from '@/components/content-studio/ContentStudio'
import { requireAdmin } from '@/lib/admin-auth'

// The Content Studio (D373 E2; D414 adds the Social posting tab): plan, make, check and share content.
// All logic lives in components/content-studio and lib/content-studio.
export default async function ContentStudioPage() {
  await requireAdmin()
  return (
    <ContentStudio
      apiBase="/api/roodber8/content-studio"
      publishUrl="/api/roodber8/questions/publish"
      socialUrl="/api/roodber8/studio/post-social"
      subjectsUrl="/api/roodber8/subjects"
    />
  )
}
