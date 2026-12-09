import { SAVED_JOBS_RETENTION_DAYS } from '@/lib/saved-jobs'
import SavedJobsClient from './SavedJobsClient'
import { PageHeader } from '@/components/page/PageHeader'
import { getRequestBrand } from '@/lib/brand-server'

export const metadata = {
  title: 'Saved jobs',
  // Private, per-device list with nothing here for a crawler to rank —
  // same reasoning as the other self-service job routes (e.g.
  // app/jobs/manage-listing). Those routes don't set their own canonical
  // either (confirmed live: manage-listing emits no <link rel="canonical">
  // at all), so none is added here — matching, not inventing, that
  // pattern. `follow: true` because the saved-job rows link out to
  // /jobs/[slug] detail pages that ARE indexable, same as manage-listing.
  robots: { index: false, follow: true },
}

export const dynamic = 'force-dynamic'

export default async function SavedJobsPage() {
  const { isEthioTax } = await getRequestBrand()
  return (
    <>
      <PageHeader
        kind="quiet"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/jobs' }, { label: 'Saved jobs' }]}
        eyebrow="Jobs"
        title="Saved jobs"
        intro={`Saved jobs are kept on this device for ${SAVED_JOBS_RETENTION_DAYS} days after your last visit.`}
      />
      <section className="bg-slate-50 section-sm min-h-[50vh]">
        <div className="container-site max-w-3xl">
          <SavedJobsClient />
        </div>
      </section>
    </>
  )
}
