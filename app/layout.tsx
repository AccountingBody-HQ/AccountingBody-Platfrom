// app/layout.tsx
// AccountingBody.com — Root Layout
// Includes: GTM, AdSense meta, Open Graph, Navigation, Footer, CookieConsent
// Added: Vercel Analytics, Vercel Speed Insights

import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { NavigationWrapper } from '@/components/layout/NavigationWrapper'
import { Footer } from '@/components/layout/Footer'
import { EthioTaxWhatsAppButton } from '@/components/layout/EthioTaxWhatsAppButton'
import { getCachedBrowsableJobsCount } from '@/lib/jobs'
import { getCachedPublishedArticleCount, getCachedPublishedQuestionCount } from '@/lib/db'
import { getShownExamBodies } from '@/lib/study-subjects'
import { joinNames, publicQualificationRows } from '@/lib/qualification-links'
import StructuredData from '@/components/StructuredData'
import { organizationSchema, websiteSchema } from '@/lib/structured-data'
import CookieConsent from '@/components/CookieConsent'
import { CONSENT_EARLY, adsenseClientId } from '@/lib/consent'
import VercelStatistics from '@/components/VercelStatistics'
import ScrollToTop from '@/components/ScrollToTop'
import RouteProgressBar from '@/components/RouteProgressBar'
import NavigationWatch from '@/components/NavigationWatch'
import { forBrand, readPublishedScholarships } from '@/lib/scholarships-public'
import { newsShown } from '@/lib/news-public'
import { podcastShown } from '@/lib/podcast/public'
import TeamFrame, { teamMetadata } from '@/components/layout/TeamFrame'
import { TEAM_FRAME_HEADER } from '@/lib/team-frame'
// The site fonts are served from this site. The two files that render the html tag (this
// one and app/global-error.tsx) import them, and never by @import in app/globals.css: when an imported
// stylesheet cannot load, the browser marks the whole importing stylesheet as failed, and React
// rejects its own promise for that stylesheet when it inserts it itself (the not-found page).
import './_fonts/fonts.css'
import './globals.css'

const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID
const AB_URL = 'https://accountingbody.com'
const ET_URL = 'https://ethiotax.com'
// LG-1: browsers keep tab icons in a store of their own and can go on showing an old drawing, so a changed
// drawing gets a changed address. Raise the number whenever app/icon.svg changes (lib/lg1-one.test.ts L6 holds the pair).
const AB_ICON_QUERY = '?v=3'

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const SITE_URL = isEthioTax ? ET_URL : AB_URL
  // FR1: a page of the team's area is in no search result and has no words for a shared link.
  if (headersList.get(TEAM_FRAME_HEADER) === '1') {
    return teamMetadata(SITE_URL, '/icon.svg' + AB_ICON_QUERY)
  }
  // QF-4a part 2 (D525): Accounting Body's description names the qualifications of the admin list.
  const abDescription = `Study notes and practice questions for ${joinNames((await getShownExamBodies()).map(b => b.name))}, accounting and finance jobs, and introductions to independent accountants and tax advisers.`

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: isEthioTax
        ? 'EthioTax — Accounting, Tax & Finance for the Ethiopian Community'
        : 'Accounting Body — Everything You Need for Accounting & Finance',
      template: isEthioTax ? '%s | EthioTax' : '%s | Accounting Body',
    },
    description: isEthioTax
      ? 'Knowledge, free study material, jobs and introductions to independent accountants and tax advisers, built for the Ethiopian community.'
      : abDescription,
    keywords: [
      'accounting education', 'ACCA study', 'CIMA study', 'AAT study notes',
      'ICAEW ACA', 'accounting practice questions', 'finance qualifications',
      'bookkeeping courses', 'accounting glossary', 'hire accountant',
    ],
    authors: [{ name: isEthioTax ? 'EthioTax' : 'AccountingBody', url: SITE_URL }],
    creator: isEthioTax ? 'EthioTax' : 'AccountingBody',
    publisher: isEthioTax ? 'EthioTax' : 'Accounting Body Ltd',
    openGraph: {
      type: 'website',
      locale: 'en_GB',
      url: SITE_URL,
      siteName: isEthioTax ? 'EthioTax' : 'Accounting Body',
      title: isEthioTax
        ? 'EthioTax — Accounting, Tax & Finance for the Ethiopian Community'
        : 'Accounting Body — Everything You Need for Accounting & Finance',
      description: isEthioTax
        ? 'Knowledge, free study material, jobs and introductions to independent accountants and tax advisers, built for the Ethiopian community.'
        : abDescription,
      images: [{ url: '/og-default.png', width: 1200, height: 630, alt: isEthioTax ? 'EthioTax' : 'Accounting Body' }],
    },
    twitter: {
      card: 'summary_large_image',
      site: isEthioTax ? '@ethiotax' : '@accountingbody',
      creator: isEthioTax ? '@ethiotax' : '@accountingbody',
      title: isEthioTax
        ? 'EthioTax — Accounting, Tax & Finance for the Ethiopian Community'
        : 'Accounting Body — Everything You Need for Accounting & Finance',
      description: isEthioTax
        ? 'Knowledge, free study material, jobs and introductions to independent accountants and tax advisers, built for the Ethiopian community.'
        : abDescription,
      images: ['/og-default.png'],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, 'max-video-preview': -1, 'max-image-preview': 'large', 'max-snippet': -1 },
    },
    icons: {
      icon: [{ url: isEthioTax ? '/ethiotax-icon.svg' : '/icon.svg' + AB_ICON_QUERY, type: 'image/svg+xml' }],
    },
    verification: { google: process.env.NEXT_PUBLIC_ADSENSE_VERIFICATION },
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const platform = isEthioTax ? 'et' : 'ab'
  // FR1: the team's pages hold people's details, in their words and in their addresses (a search by name or e-mail). So
  // nothing that counts visits, shows ads or calls another company is loaded round them, and no public menu or footer.
  if (headersList.get(TEAM_FRAME_HEADER) === '1') return <TeamFrame>{children}</TeamFrame>
  // Three independent, cheap (HEAD-only) COUNT queries, run concurrently —
  // not sequentially — so this stays roughly the same wall-clock latency
  // as the single jobCount query alone; see the P5 report for the actual
  // round-trip accounting (footer report: 1 round trip before this change,
  // 3 after, all in parallel). questionCount is individual questions (its
  // own table, counted through the parent set for status/host — see
  // getPublishedQuestionCount in lib/db.ts), not question SETS — P7
  // corrected this after the footer was found showing the set count
  // (181, "100+") under a "Practice Questions" label that actually claims
  // individual questions.
  const [jobCount, articleCount, questionCount, examBodies, scholarships, news, podcast] = await Promise.all([
    getCachedBrowsableJobsCount(platform),
    getCachedPublishedArticleCount(platform),
    getCachedPublishedQuestionCount(),
    getShownExamBodies(),
    readPublishedScholarships(),
    newsShown('ab'),
    podcastShown(),
  ])
  // QF-4a part 2: only the public fields go to the (client) footer.
  const footerQualifications = publicQualificationRows(examBodies)

  return (
      <html lang="en-GB" data-brand={isEthioTax ? 'ethiotax' : undefined} suppressHydrationWarning>
        <head>
          {/* SP1: before the first drawing; it marks the html tag when the visitor has chosen about cookies already. */}
          <script dangerouslySetInnerHTML={{ __html: CONSENT_EARLY }} />
          <noscript><style>{'#cookie-banner{display:none}'}</style></noscript>
          {process.env.NEXT_PUBLIC_ADSENSE_ID && (
            <>
            <meta name="google-adsense-account" content={process.env.NEXT_PUBLIC_ADSENSE_ID} />
            </>
          )}
          {/* GTM and the ads script are loaded by CookieConsent only after the visitor accepts */}
          <StructuredData isEthioTax={isEthioTax} data={[organizationSchema(isEthioTax), websiteSchema(isEthioTax)]} />
        </head>
        <body className="antialiased bg-surface text-slate-900 min-h-screen flex flex-col">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-950 focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-navy-950"
          >
            Skip to main content
          </a>
          <CookieConsent gtmId={GTM_ID ?? ''} adsenseId={adsenseClientId()} isEthioTax={isEthioTax} />
          <RouteProgressBar />
          <NavigationWatch />
          <NavigationWrapper />
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 focus:outline-none"
            style={{ paddingTop: 'var(--nav-height, 64px)' }}
          >
            {children}
          </main>
          <Footer
            isEthioTax={isEthioTax}
            jobCount={jobCount}
            articleCount={articleCount}
            questionCount={questionCount}
            qualifications={footerQualifications}
            newsShown={news && !isEthioTax}
            podcastShown={podcast && !isEthioTax}
            scholarshipsShown={forBrand(scholarships.list, isEthioTax).length > 0}
          />
          <ScrollToTop />
          <VercelStatistics />
          {isEthioTax && <EthioTaxWhatsAppButton />}
        </body>
      </html>
  )
}
