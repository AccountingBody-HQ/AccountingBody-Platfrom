// lib/ab-forward.ts — BL-1 (D458/D459). A few EthioTax pages live in the
// shared code, so accountingbody.com used to answer their addresses with the
// EthioTax page (brand leak A5-26). On Accounting Body each such address now
// forwards permanently to Accounting Body's own nearest page; on EthioTax the
// page shows exactly as before. Accounting Body's menu, footer and sitemap
// never link to these addresses; visitors arrive from old links or search.
import { permanentRedirect } from 'next/navigation'
import { getRequestBrand } from '@/lib/brand-server'

export const AB_FORWARDS = {
  '/faq': '/about',
  '/how-it-works': '/get-help',
  '/about-ethiotax': '/about',
  '/get-help/accounting-bookkeeping': '/get-help/bookkeeping',
  '/get-help/tax-filing-compliance': '/get-help/tax-advice',
  '/get-help/business-consulting': '/get-help/business-advisory',
  '/get-help/payroll-services': '/get-help/payroll',
  '/get-help/audit-assurance': '/get-help/audit',
  '/get-help/financial-planning-advisory': '/get-help/financial-planning',
} as const

export type EthioTaxOnlyPath = keyof typeof AB_FORWARDS

// Call at the top of the EthioTax-only page or layout. On Accounting Body it
// never returns (permanentRedirect throws); on EthioTax it returns at once.
export async function forwardOnAccountingBody(path: EthioTaxOnlyPath): Promise<void> {
  const { isEthioTax } = await getRequestBrand()
  if (!isEthioTax) permanentRedirect(AB_FORWARDS[path])
}
