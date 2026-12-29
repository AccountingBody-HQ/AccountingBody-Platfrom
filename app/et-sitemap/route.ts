import { NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase-server'
import { getJobSitemapEntries } from '@/lib/jobs'
import { contentOwner, jobCanonicalOwner, questionSetOwner, resolveArticleCanonicalUrl } from '@/lib/canonical'
import { explainerPath } from '@/lib/explainer'
import { ETHIOPIA, SCHOLARSHIPS_HUB, isOpenTo, readPublishedScholarships } from '@/lib/scholarships-public'

const ET_BASE_URL = 'https://ethiotax.com'

// Same underlying cause as app/sitemap.ts, see that file's comment for the
// full mechanism: getJobSitemapEntries' internal pagination (commit
// 6dda4b5, ~10 round trips for ~9,871 jobs) exceeded Next's 60s
// static-generation budget against this project's Supabase NANO instance
// and failed `next build` outright. `dynamic = 'force-dynamic'` keeps this
// route out of the build's static-export worker pool entirely (Next only
// adds a route there when `appConfig.revalidate !== 0`, and force-dynamic
// unconditionally zeroes that — node_modules/next/dist/build/utils.js),
// so it can no longer coexist with `revalidate = 3600`, which is removed.
//
// Unlike app/sitemap.ts, this is a plain custom Route Handler, not the
// special `sitemap.ts` file convention — its own `Cache-Control` header,
// set explicitly on the NextResponse below, is sent as-is with no
// framework override. That header (public, max-age=3600) is what now
// provides this route's only caching: with revalidate forced to 0, the
// hourly cache lives entirely at the HTTP/CDN layer, not in Next's own
// data cache.
export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next 14.2 caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). This froze the sitemap
// at 13 Sept 2026. Do not remove. See Session 15 handover.
export const fetchCache = 'force-no-store'

function url(path: string, priority: number, changefreq: string, lastmod?: Date): string {
  return `  <url>
    <loc>${ET_BASE_URL}${path}</loc>
    <lastmod>${(lastmod ?? new Date()).toISOString()}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`
}

// A failed read answers 500 and is never cached.
function sitemapFailed(): NextResponse {
  return new NextResponse('Internal Server Error', {
    status: 500,
    headers: { 'Cache-Control': 'no-store' },
  })
}

// Lists only what ethiotax.com owns (owner rule D272): the EthioTax pages,
// the owner-pending pages (get-help, firms-freelancers, terms — unchanged
// until their owner is decided), EthioTax-owned articles, the practice sets
// of those articles (D396) and EthioTax-owned jobs. Shared Accounting Body pages are listed in accountingbody.com's
// sitemaps only.
export async function GET() {
  const staticUrls = [
    // Core
    url('',                                        1.0,  'daily'),
    // Get Help services
    url('/get-help',                               0.9,  'weekly'),
    url('/get-help/tax-filing-compliance',         0.9,  'weekly'),
    url('/get-help/accounting-bookkeeping',        0.9,  'weekly'),
    url('/get-help/business-consulting',           0.9,  'weekly'),
    url('/get-help/payroll-services',              0.9,  'weekly'),
    url('/get-help/company-formation',             0.9,  'weekly'),
    url('/get-help/audit-assurance',               0.9,  'weekly'),
    url('/get-help/financial-planning-advisory',   0.9,  'weekly'),
    // About & info
    url('/how-it-works',                           0.8,  'monthly'),
    url('/about-ethiotax',                         0.7,  'monthly'),
    url('/faq',                                    0.7,  'monthly'),
    // Study
    url('/study/eticpa',                           0.85, 'weekly'),
    url('/study/mock-exams',                       0.8,  'weekly'),
    // ETICPA ATQ Level 1
    url('/study/eticpa/atq/level-1',                              0.85, 'weekly'),
    url('/study/eticpa/atq/level-1/introduction-to-accounting',   0.85, 'weekly'),
    url('/study/eticpa/atq/level-1/cost-accounting',              0.85, 'weekly'),
    url('/study/eticpa/atq/level-1/business-skills',              0.85, 'weekly'),
    url('/study/eticpa/atq/level-1/ethiopian-business-law',       0.85, 'weekly'),
    // ETICPA ATQ Level 2
    url('/study/eticpa/atq/level-2',                                      0.85, 'weekly'),
    url('/study/eticpa/atq/level-2/financial-accounting',                 0.85, 'weekly'),
    url('/study/eticpa/atq/level-2/management-accounting',                0.85, 'weekly'),
    url('/study/eticpa/atq/level-2/assurance-controls-ethics',            0.85, 'weekly'),
    url('/study/eticpa/atq/level-2/ethiopian-taxation',                   0.85, 'weekly'),
    url('/study/eticpa/atq/level-2/ethiopian-public-sector-accounting',   0.85, 'weekly'),
    // ETICPA CPA
    url('/study/eticpa/cpa',                       0.8,  'monthly'),
    // Firms & freelancers
    url('/firms-freelancers',                      0.7,  'weekly'),
    url('/firms-freelancers/join',                 0.65, 'monthly'),
    // Legal
    url('/terms',                                  0.3,  'yearly'),
    url('/firms-freelancers/membership-terms',     0.3,  'yearly'),
    url('/firms-freelancers/introduction-terms',   0.3,  'yearly'),
    url('/get-help/introduction-terms',            0.3,  'yearly'),
  ]

  const supabase = getServerSupabase('publicRead')
  const etArticlesRead = await supabase
    .from('articles')
    .select('slug, updated_at, category, canonical_owner, show_on_sites')
    .eq('status', 'published')
    .eq('canonical_owner', 'ethiotax')
    .order('updated_at', { ascending: false })
  // A failed read is a 500 that is never cached, not a list that quietly leaves
  // EthioTax's own notes out for an hour (the same rule as the jobs read below).
  if (etArticlesRead.error || !etArticlesRead.data) return sitemapFailed()

  // Only articles whose one owner is ethiotax.com (the same rule the article
  // pages use), so the sitemap and the page always agree.
  const etArticles = etArticlesRead.data.filter(a => contentOwner(a) === 'ethiotax')
  const articleUrls = etArticles.map(a =>
    `  <url>
    <loc>${resolveArticleCanonicalUrl(a)}</loc>
    <lastmod>${new Date(a.updated_at).toISOString()}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.75</priority>
  </url>`
  )

  // The practice sets of those notes: a set takes its study note's owner (D396).
  const noteBySlug = new Map(etArticles.map(a => [a.slug, a]))
  let setUrls: string[] = []
  if (noteBySlug.size > 0) {
    const setsRead = await supabase
      .from('question_sets')
      .select('id, slug, updated_at, article_slug')
      .eq('status', 'published')
      .eq('platform', 'ab')
      .in('article_slug', Array.from(noteBySlug.keys()))
    if (setsRead.error || !setsRead.data) return sitemapFailed()
    const etSets = setsRead.data
      .filter(p => questionSetOwner(p.article_slug ? noteBySlug.get(p.article_slug) : null) === 'ethiotax')
    setUrls = etSets
      .map(p => url(`/practice-questions/${p.slug}`, 0.65, 'monthly', p.updated_at ? new Date(p.updated_at) : undefined))

    // Their published question explainers (D401): an explainer follows its set's owner.
    if (etSets.length > 0) {
      const setById = new Map(etSets.map(p => [p.id, p]))
      const explainersRead = await supabase
        .from('question_explainers')
        .select('set_id, slug, updated_at')
        .eq('status', 'published')
        .in('set_id', Array.from(setById.keys()))
      if (explainersRead.error || !explainersRead.data) return sitemapFailed()
      for (const e of explainersRead.data) {
        const set = setById.get(e.set_id)
        if (set) setUrls.push(url(explainerPath(set.slug, e.slug), 0.6, 'monthly', e.updated_at ? new Date(e.updated_at) : undefined))
      }
    }
  }

  const jobResult = await getJobSitemapEntries('et')
  if (!jobResult.ok) {
    // Same as app/sitemaps/jobs/[file]/route.ts: a failed job read is a 500
    // that is never cached, not a 200 list without jobs kept for an hour.
    return sitemapFailed()
  }
  // Only jobs whose one owner is ethiotax.com (the job page's own rule).
  const jobUrls = jobResult.entries
    .filter(j => jobCanonicalOwner(j) === 'ethiotax')
    .map(j => url(`/jobs/${j.slug}`, 0.7, 'daily', j.lastModified))

  // SC-3 (D709 (7)): the EthioTax directory (its own page, canonical ethiotax.com) when it has listings; the listings are accountingbody.com's.
  const { list: scholarships, ok: scholarshipsRead } = await readPublishedScholarships()
  const scholarshipUrls = scholarships.some(s => isOpenTo(s, ETHIOPIA)) ? [url(SCHOLARSHIPS_HUB, 0.8, 'weekly')] : []

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...scholarshipUrls, ...articleUrls, ...setUrls, ...jobUrls].join('\n')}
</urlset>`

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml',
      // C4: without its scholarships address the file is not kept.
      'Cache-Control': scholarshipsRead ? 'public, max-age=3600, must-revalidate' : 'no-store',
    },
  })
}
