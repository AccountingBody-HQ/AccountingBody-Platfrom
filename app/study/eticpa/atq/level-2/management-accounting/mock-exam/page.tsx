import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { PageHeader } from '@/components/page/PageHeader'
import MockExamClient from '@/components/course/MockExamClient'
export const dynamic = 'force-dynamic'
export default async function ManagementAccountingMockExamPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  if (!isEthioTax) redirect('/study')
  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        kind="detail"
        isEthioTax
        titleTag="p"
        crumbs={[{ label: 'Home', href: '/' }, { label: 'ETICPA', href: '/study/eticpa' }, { label: 'ATQ Level 2', href: '/study/eticpa/atq/level-2' }, { label: 'Management Accounting', href: '/study/eticpa/atq/level-2/management-accounting' }, { label: 'Mock Exam' }]}
        eyebrow="Mock Exam · ATQ Level 2"
        title="Management Accounting"
      />
      <div className="container-site py-10 md:py-16">
        <MockExamClient
          level="level-2"
          module="management-accounting"
          moduleName="Management Accounting"
          backHref="/study/eticpa/atq/level-2/management-accounting"
        />
      </div>
    </div>
  )
}
