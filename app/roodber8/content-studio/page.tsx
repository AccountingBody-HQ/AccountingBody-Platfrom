import ContentStudio from '@/components/content-studio/ContentStudio'
import { studioTabOf } from '@/components/content-studio/tools'
import { requireAdmin } from '@/lib/admin-auth'

// The Content Studio (D373 E2; D414 adds the Social posting tab): plan, make, check and share content.
// All logic lives in components/content-studio and lib/content-studio.
// The hub (D1048): `?tool=` names the tab to open, so a course tool's page can link back to one of the Studio's own tools.
export default async function ContentStudioPage({ searchParams }: { searchParams: Promise<{ tool?: string | string[] }> }) {
  await requireAdmin()
  const { tool } = await searchParams
  return (
    <ContentStudio
      apiBase="/api/roodber8/content-studio"
      publishUrl="/api/roodber8/questions/publish"
      socialUrl="/api/roodber8/studio/post-social"
      subjectsUrl="/api/roodber8/subjects"
      toolsBase="/roodber8"
      initialTab={studioTabOf(tool)}
    />
  )
}
