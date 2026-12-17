import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { PageHeader } from '@/components/page/PageHeader'
import MockExamClient from '@/components/course/MockExamClient'
export const dynamic = 'force-dynamic'
export default async function FinancialAccountingMockExamPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  if (!isEthioTax) redirect('/study')
  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        kind="detail"
        isEthioTax
        titleTag="p"
        crumbs={[{ label: 'Home', href: '/' }, { label: 'ETICPA', href: '/study/eticpa' }, { label: 'ATQ Level 2', href: '/study/eticpa/atq/level-2' }, { label: 'Financial Accounting', href: '/study/eticpa/atq/level-2/financial-accounting' }, { label: 'Mock Exam' }]}
        eyebrow="Mock Exam · ATQ Level 2"
        title="Financial Accounting"
      />
      <div className="container-site py-10 md:py-16">
        <MockExamClient
          level="level-2"
          module="financial-accounting"
          moduleName="Financial Accounting"
          backHref="/study/eticpa/atq/level-2/financial-accounting"
        />
      </div>
    </div>
  )
}
