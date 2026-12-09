import type { Metadata } from 'next'
import { getRequestBrand } from '@/lib/brand-server'
import { brandText } from '@/lib/et-wording'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'

export const metadata: Metadata = {
  title: 'Page Not Found',
}

// PAGE STANDARD (D453/D454): quiet header + the standard empty state.
export default async function NotFound() {
  const { isEthioTax } = await getRequestBrand()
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
              { label: 'ACCA', href: '/study/acca' },
              { label: 'CIMA', href: '/study/cima' },
              { label: brandText(isEthioTax, 'ICAEW'), href: brandText(isEthioTax, '/study/icaew') },
              { label: 'AAT', href: '/study/aat' },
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
