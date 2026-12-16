// app/search/page.tsx
// Server page: reads the brand from the request (lib/brand.ts) and passes it to the client part,
// so the first HTML of /search already carries the right site name on both brands.
import { Suspense } from 'react'
import { headers } from 'next/headers'
import { isEthioTaxHeader } from '@/lib/brand'
import { SearchInner, type SearchQualification } from './SearchClient'
import { getShownExamBodies } from '@/lib/study-subjects'
import { brandQualifications } from '@/lib/qualification-links'
import { studyStyle } from '@/lib/study-styles'

export default async function SearchPage() {
  const isEthioTax = isEthioTaxHeader(await headers())
  // QF-4a part 2 (D525): the "browse by qualification" links and the result
  // colours follow the admin list (only public fields go to the client part).
  const examBodies = await getShownExamBodies()
  const colours = new Map(examBodies.map(b => [b.slug, b.colour]))
  const qualifications: SearchQualification[] = brandQualifications(isEthioTax, examBodies).map(q => ({
    slug: q.slug,
    name: q.name,
    accent: q.slug === 'eticpa' ? 'bg-[#1A4731]' : studyStyle(q.slug, colours.get(q.slug)).accent,
  }))
  return (
    <Suspense fallback={
      <div className="bg-navy-950 min-h-screen flex items-center justify-center">
        <h1 className="sr-only">Find what you need</h1>
        <svg className="w-8 h-8 text-gold-400 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    }>
      <SearchInner isEthioTax={isEthioTax} qualifications={qualifications} />
    </Suspense>
  )
}
