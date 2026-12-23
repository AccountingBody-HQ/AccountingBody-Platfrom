// app/get-help/_services-data.ts — Accounting Body's own service pages
// (/get-help/<slug>): their words, shared by the page (client) and its
// title/description (server). Moved unchanged out of _service-page-client.tsx
// so the server can read the names and taglines (BL-1, D458/D459).
import type { Metadata } from 'next'

export const services: Record<string, {
  name: string
  tagline: string
  intro: string
  bullets: string[]
  whoFor: string
  // 'deliver' = our own service (payroll); every other service is an introduction.
  model?: 'deliver'
}> = {
  'tax-advice': {
    name: 'Tax Advice',
    tagline: 'Stay compliant, reduce your liability and keep more of what you earn.',
    intro: 'Tax is one of the most complex areas of managing a business or personal finances. Whether you are a sole trader, a company director, a landlord, or an individual with multiple income sources, getting your tax right is essential — not just to stay compliant, but to make sure you are never paying more than you need to.',
    bullets: [
      'Personal and business tax return preparation and submission',
      'Tax authority correspondence and enquiry handling',
      'Tax planning to legally minimise your liability',
      'Capital gains tax advice on property and investments',
      'Corporate tax computation and filing',
      'Contractor and freelancer tax status reviews',
    ],
    whoFor: 'Ideal for self-employed individuals, company directors, landlords, investors, and anyone who wants their tax affairs handled correctly and efficiently — wherever they are based.',
  },
  'bookkeeping': {
    name: 'Bookkeeping',
    tagline: 'Accurate books, real-time visibility, and no surprises at year end.',
    intro: 'Good bookkeeping is the foundation of every healthy business. Without accurate, up-to-date financial records, you cannot make informed decisions, file your returns, or understand how your business is truly performing. Yet for most business owners, keeping on top of the books is one of the most time-consuming tasks they face.',
    bullets: [
      'Day-to-day transaction recording and categorisation',
      'Bank reconciliation — monthly or weekly',
      'Accounts payable and receivable management',
      'Sales tax-ready bookkeeping aligned with local compliance requirements',
      'Management reports so you always know where you stand',
      'Setup and training on cloud software such as Xero or QuickBooks',
    ],
    whoFor: 'Perfect for small business owners, sole traders, and growing companies who want their finances kept in order — without spending hours doing it themselves.',
  },
  'payroll': {
    model: 'deliver',
    name: 'Payroll',
    tagline: 'Pay your team correctly, on time, every time — fully compliant.',
    intro: 'Running payroll is more than just transferring salaries. Employers must calculate income tax, social contributions, statutory entitlements, and pension obligations — and submit accurate reports to the relevant authorities every single pay period. A single mistake can result in penalties, unhappy employees, or both.',
    bullets: [
      'Monthly or weekly payroll processing for any team size',
      'Statutory submissions to tax authorities on time, every pay period',
      'Payslip generation and distribution',
      'Pension scheme setup and ongoing management',
      'Statutory pay calculations — sick pay, maternity, paternity',
      'Year-end reporting and benefits documentation',
    ],
    whoFor: 'Suitable for any employer — from a business with one employee to a company with hundreds of staff — who wants payroll handled professionally and compliantly.',
  },
  'financial-planning': {
    name: 'Financial Planning',
    tagline: 'An introduction to an accountant for clear figures behind your business decisions.',
    intro: 'Most businesses react to their finances rather than planning ahead. Financial planning changes that. An accountant can help you understand where your money is going, where it needs to go, and what it would take to get from where you are now to where you want to be. Accounting Body introduces you to an independent accountant for this work. We do not give financial advice, and we do not introduce investment, pension or insurance advisers.',
    bullets: [
      'Cash flow forecasting — 3, 6, and 12-month projections',
      'Budget preparation and variance analysis',
      'Scenario planning for growth, investment, or downturns',
      'Profitability analysis by product, service, or department',
      'Business plan financial modelling for investors or lenders',
      'KPI dashboards so you track what actually matters',
    ],
    whoFor: 'Built for founders, directors, and business owners who want to make smarter financial decisions and build a business that is genuinely sustainable and scalable.',
  },
  'audit': {
    name: 'Audit',
    tagline: 'An introduction to an independent, registered audit firm.',
    intro: 'An audit gives an independent opinion on whether your financial statements are accurate. Whether required by law or chosen voluntarily, it builds credibility with banks, investors and partners. Accounting Body does not carry out audits. We introduce you to an independent audit firm that has confirmed its registration to us, and your agreement is with that firm.',
    bullets: [
      'Statutory audits for companies that meet the legal audit threshold',
      'Voluntary audits for credibility with lenders or investors',
      'Internal audits to identify process weaknesses and risks',
      'Non-profit and charity audits',
      'Group audit coordination across multiple entities',
      'Post-audit recommendations to strengthen financial controls',
    ],
    whoFor: 'Essential for organisations required by law to be audited, and invaluable for any business that wants to demonstrate financial transparency to stakeholders, investors, or grant bodies.',
  },
  'business-advisory': {
    name: 'Business Advisory',
    tagline: 'Expert guidance to help you grow, protect, and future-proof your business.',
    intro: 'Running a business means constantly making decisions with incomplete information. A trusted business adviser gives you the experienced perspective you need — someone who has seen the challenges you are facing before, knows what works, and can help you avoid costly mistakes. This is practical, hands-on support tailored to your specific situation.',
    bullets: [
      'Strategic business reviews and growth planning',
      'Profitability improvement and cost reduction analysis',
      'Funding and investment readiness preparation',
      'Business restructuring and turnaround advisory',
      'Mergers, acquisitions, and exit planning',
      'Board-level financial mentoring for founders and directors',
    ],
    whoFor: 'For ambitious founders and directors who want more than just compliance — they want a trusted partner helping them build something that lasts.',
  },
  'company-formation': {
    name: 'Company Formation',
    tagline: 'Get your business set up correctly from the very first day.',
    intro: 'Forming a company can appear straightforward — but getting the structure, shareholding, governance, and director responsibilities right from the start makes an enormous difference. Mistakes made at formation can be expensive and time-consuming to unwind later. A professional handles it properly so you can focus on building your business.',
    bullets: [
      'Company incorporation — correctly structured from day one',
      'Shareholder and director setup and documentation',
      'Bespoke articles of association or equivalent governance documents',
      'Tax registration with the relevant authorities',
      'Registered address and corporate secretarial services',
      'Advice on the most tax-efficient ownership structure',
    ],
    whoFor: 'Perfect for anyone starting a new business, transitioning from sole trader to incorporated company, or restructuring an existing business.',
  },
  'vat': {
    name: 'VAT & Sales Tax',
    tagline: 'Indirect tax done right — compliant, optimised, and stress-free.',
    intro: 'VAT, GST, and sales tax are among the most error-prone areas of business finance globally. The rules are complex, vary significantly by jurisdiction, and the penalties for mistakes can be severe. Whether you are registering for the first time, managing ongoing returns, or trading across borders, professional support makes all the difference.',
    bullets: [
      'VAT, GST or sales tax registration when required',
      'Regular return preparation and submission',
      'Digital tax compliance setup and management',
      'Tax scheme selection to optimise cash flow',
      'Cross-border and international indirect tax advice',
      'Tax authority enquiry and investigation support',
    ],
    whoFor: 'Any business that is registered for indirect tax, approaching a registration threshold, or trading internationally — and wants to make sure they are fully compliant and on the most efficient scheme.',
  },
  'self-assessment': {
    name: 'Self Assessment',
    tagline: 'Your personal tax return filed accurately, on time, and stress-free.',
    intro: 'Millions of individuals around the world are required to file a personal tax return each year — including the self-employed, landlords, company directors, investors, and those with multiple income sources. Missing deadlines, making errors, or failing to claim allowable deductions can cost you significantly. A qualified professional makes sure your return is complete, correct, and optimised.',
    bullets: [
      'Full personal tax return preparation and submission',
      'Identification of all allowable expenses and deductions',
      'Rental income, foreign income, and investment income reporting',
      'Capital gains computation and reporting',
      'Tax payment planning and cashflow advice',
      'Tax authority query and penalty appeal handling',
    ],
    whoFor: 'Sole traders, landlords, company directors, freelancers, investors, and anyone required to file a personal tax return — wherever they are in the world.',
  },
}

export const allServices = [
  { name: 'Tax Advice', slug: 'tax-advice' },
  { name: 'Bookkeeping', slug: 'bookkeeping' },
  { name: 'Payroll', slug: 'payroll' },
  { name: 'Financial Planning', slug: 'financial-planning' },
  { name: 'Audit', slug: 'audit' },
  { name: 'Business Advisory', slug: 'business-advisory' },
  { name: 'Company Formation', slug: 'company-formation' },
  { name: 'VAT & Sales Tax', slug: 'vat' },
  { name: 'Self Assessment', slug: 'self-assessment' },
]

// BL-1 (D459, wording approved by the owner 9 Dec 2026): each Accounting Body
// service page's own title and description, built from its live name and
// tagline. Accounting Body only; the EthioTax view keeps its own metadata.
export const AB_SERVICE_DESCRIPTION_TAIL = "Managed by Accounting Body's network of verified specialists."
export const AB_INTRODUCTION_DESCRIPTION_TAIL = 'A free introduction through Accounting Body. Your agreement is with the professional.'

export function abServiceMetadata(slug: string, url: string): Metadata | null {
  const service = services[slug]
  if (!service) return null
  const delivered = service.model === 'deliver'
  const title = delivered ? `${service.name} Services | Accounting Body` : `${service.name} — Find a Professional | Accounting Body`
  const description = `${service.tagline} ${delivered ? AB_SERVICE_DESCRIPTION_TAIL : AB_INTRODUCTION_DESCRIPTION_TAIL}`
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      siteName: 'Accounting Body',
      locale: 'en_GB',
      type: 'website',
      url,
    },
  }
}
