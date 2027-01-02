// app/mock-exams/[category]/page.tsx
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import MockExamClient from '@/components/course/MockExamClient'
import type { Metadata } from 'next'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import { findMockExamSubject, isMockExamSubjectOpen, pickQualificationFromList } from '@/lib/mock-exam-subjects'
import { PageHeader } from '@/components/page/PageHeader'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params
  const cat = await findMockExamSubject(category)
  // An unknown subject is sent on to the list of subjects; until then the page has the list's own name.
  if (!cat) return { title: 'Mock Exams' }
  const title = cat.title
  return {
    title: `${title} Mock Exam`,
    description: `Free timed mock exam for ${title}. 50 questions, 75 minutes, 60% pass mark. Unlimited attempts.`,
    ...ownerCanonical('accountingbody', `/mock-exams/${category}`),
  }
}

export default async function CategoryMockExamPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>
  searchParams?: Promise<{ qualification?: string }>
}) {
  const { category } = await params

  const headersList = await headers()
  const isEthioTax  = headersList.get('x-et-platform') === 'ethiotax'

  // ET users stay on their own mock exams
  if (isEthioTax) redirect('/study/mock-exams')

  // An unknown subject goes back to the hub; a subject whose bank is under
  // 50 questions keeps its address and says it is not open yet.
  const cat = await findMockExamSubject(category)
  if (!cat) redirect('/mock-exams')
  // QF-2b (D542): a known qualification draws only from the sets that suit it
  // (open when those hold 50 questions); anything else = every set, as before.
  const qual = await pickQualificationFromList((await searchParams)?.qualification)
  const open = await isMockExamSubjectOpen(cat, qual?.market)
  const hubHref = qual ? `/mock-exams?qualification=${qual.slug}` : '/mock-exams'

  // Hidden labels: the breadcrumb as shown (Accounting Body only; EthioTax redirects above).
  const pageUrl = ownerUrl('accountingbody', `/mock-exams/${category}`)

  return (
    <div className="min-h-screen bg-slate-50">
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'WebPage', name: cat.title, url: pageUrl }),
        breadcrumbSchema([
          { name: 'Home', url: ownerUrl('accountingbody', '/') },
          { name: 'Study', url: ownerUrl('accountingbody', '/study') },
          { name: 'Mock Exams', url: ownerUrl('accountingbody', '/mock-exams') },
          { name: cat.title, url: pageUrl },
        ]),
      ]} />
      {/* HEADER — the PAGE STANDARD detail header (D460). The exam card below holds the
          page's one h1 in every phase, so the band's title is not a heading here. */}
      <PageHeader
        kind="detail"
        titleTag="p"
        crumbs={[
          { label: 'Home', href: '/' },
          { label: 'Study', href: '/study' },
          { label: 'Mock Exams', href: hubHref },
          { label: cat.title },
        ]}
        eyebrow={qual ? `Mock Exam · for ${qual.name}` : 'Mock Exam'}
        title={cat.title}
      />

      {/* EXAM */}
      <div className="container-site py-10 md:py-16">
        <MockExamClient
          level="ab"
          module={category}
          moduleName={cat.title}
          backHref={hubHref}
          apiPath="/api/mock-exam"
          notOpen={!open}
          qualification={qual?.slug}
        />
      </div>
    </div>
  )
}
