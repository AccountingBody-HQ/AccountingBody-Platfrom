// W3-6: the module page is components/eticpa/ModulePage.tsx; its texts are in lib/eticpa-modules.ts.
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import EticpaModulePage from '@/components/eticpa/ModulePage'

export const revalidate = 3600

export default async function EthiopianPublicSectorAccountingPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  if (!isEthioTax) redirect('/study')
  return <EticpaModulePage slug="ethiopian-public-sector-accounting" />
}
