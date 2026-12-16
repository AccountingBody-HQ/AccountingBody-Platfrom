import type { Metadata } from 'next'
import { getRequestBrand } from '@/lib/brand-server'
import { getShownExamBodies } from '@/lib/study-subjects'
import { brandQualifications } from '@/lib/qualification-links'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'

const NOT_FOUND_QUALIFICATIONS = 4

export const metadata: Metadata = {
  title: 'Page Not Found',
}

// PAGE STANDARD (D453/D454): quiet header + the standard empty state.
export default async function NotFound() {
  const { isEthioTax } = await getRequestBrand()
  // QF-4a part 2 (D525): the quick links name the first qualifications of the
  // admin list; at most four, so the seven links (D461) always keep Practice
  // Questions, Get Help and Study notes (the study hub lists every one).
  const qualifications = brandQualifications(isEthioTax, await getShownExamBodies()).slice(0, NOT_FOUND_QUALIFICATIONS)
  return (
    <>
      <PageHeader
        kind="quiet"
        isEthioTax={isEthioTax}
        eyebrow="Error 404"
        title="Page not found"
        intro="The page you are looking for does not exist or may have moved."
      />
      <section className="bg-slate-50 section-sm">
        <div className="container-site max-w-3xl">
          <EmptyState
            icon={
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
            }
            title="Let's get you back on track"
            text="Try browsing our study notes, exploring our services, or returning to the homepage."
            action={{ label: 'Go to homepage', href: '/' }}
            linksLabel="Looking for something specific?"
            links={[
              ...qualifications.map(q => ({ label: q.name, href: `/study/${q.slug}` })),
              { label: 'Practice Questions', href: '/practice-questions' },
              { label: 'Get Help', href: '/get-help' },
              { label: 'Study notes', href: '/study' },
            ]}
          />
        </div>
      </section>
    </>
  )
}
