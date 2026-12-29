import { NextResponse } from 'next/server'
import { getPagesSitemapContent } from '@/lib/db'
import { contentOwner, ownerUrl, questionSetOwner, resolveArticleCanonicalUrl } from '@/lib/canonical'
import { buildUrlset, type UrlsetEntry } from '@/lib/sitemap-chunks'
import { getOpenMockExamSubjects } from '@/lib/mock-exam-subjects'
import { explainerPath } from '@/lib/explainer'
import { getStudyLists, MOCK_EXAMS_SLUG } from '@/lib/study-subjects'
import { readSubjectsWithSource } from '@/lib/subjects'
import { PODCAST_HUB, episodePath } from '@/lib/podcast/episode'
import { readEpisodes } from '@/lib/podcast/public'
import { getShownPapers, paperHref } from '@/lib/papers'
import { shownCountries } from '@/lib/countries'
import { SCHOLARSHIP_REGIONS } from '@/lib/scholarships-rules'
import { NEWS_CORRECTIONS, NEWS_HUB, newsPath, readNews } from '@/lib/news-public'
import { SCHOLARSHIPS_HUB, byRegion, listingPath, readPublishedScholarships, regionPath } from '@/lib/scholarships-public'

const AB_BASE_URL = 'https://accountingbody.com'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next 14.2 caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). This froze the sitemap
// at 13 Sept 2026. Do not remove. See Session 15 handover.
export const fetchCache = 'force-no-store'

// Static pages, published articles, practice-question sets, and published
// courses with their lessons. If any of those reads fails, this answers 500
// and is never cached, instead of a sitemap that leaves those pages out (the
// reads, their log line and report live in getPagesSitemapContent in
// lib/db.ts). When only one of the smaller lists below cannot be read, the file is
// given without it and is not kept, so the next reader asks again (C4). Jobs live in app/sitemaps/jobs/[file]/route.ts instead.
export async function GET() {
  const result = await getPagesSitemapContent()
  if (!result.ok) {
    return new NextResponse('Internal Server Error', {
      status: 500,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
  const { articles, questionSets, explainers, courses } = result
  // The open mock-exam subjects, in the hub's order; a subject still under
  // 50 questions ("Coming soon") is left out (lib/mock-exam-subjects.ts).
  const mockExamSubjects = await getOpenMockExamSubjects()
  // The study pages of the subjects list (S-1b, D443): each shown exam body and
  // subject the study hub lists (a row added in the admin screen once it has a
  // published note); Mock Exams has its own hub entry below.
  const { fromTable: subjectsRead } = await readSubjectsWithSource()
  const studyLists = await getStudyLists()
  // TP-3 (D622): each shown exam paper of a listed qualification has its own page.
  const listedBodies = new Set(studyLists.examBodies.map(b => b.slug))
  const papers = await getShownPapers().catch(() => null)
  const paperPages = (papers ?? [])
    .filter(p => listedBodies.has(p.qualificationSlug))
    .map(paperHref)
  // SC-3 (D709 (7)): the directory, each destination with listings, every published listing (accountingbody.com owns them).
  const { list: scholarships, ok: scholarshipsRead } = await readPublishedScholarships()
  const scholarshipPages = scholarships.length === 0 ? [] : [
    SCHOLARSHIPS_HUB,
    ...SCHOLARSHIP_REGIONS.filter(r => byRegion(scholarships, r).length > 0).map(regionPath),
    ...scholarships.map(s => listingPath(s.slug)),
  ]
  // D1b: News and analysis, once an item is published (a withdrawn one is left out).
  const { list: newsItems, ok: newsRead } = await readNews('ab'), news = newsItems.filter(n => !n.withdrawn)
  // C4: the podcast, once an episode stands.
  const { list: episodes, ok: podcastRead } = await readEpisodes()
  const whole = subjectsRead && papers !== null && scholarshipsRead && newsRead && podcastRead
  const studyPages = [
    ...studyLists.examBodies.map(b => b.slug),
    ...studyLists.subjects.filter(s => s.slug !== MOCK_EXAMS_SLUG).map(s => s.slug),
  ]

  const staticPages: UrlsetEntry[] = [
    { url: AB_BASE_URL,                         lastModified: new Date(), changeFrequency: 'daily',   priority: 1.0 },
    { url: `${AB_BASE_URL}/study`,              lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.9 },
    { url: `${AB_BASE_URL}/practice-questions`, lastModified: new Date(), changeFrequency: 'daily',   priority: 0.9 },
    { url: `${AB_BASE_URL}/jobs`,               lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${AB_BASE_URL}/jobs/listings`,      lastModified: new Date(), changeFrequency: 'daily',   priority: 0.9 },
    { url: `${AB_BASE_URL}/articles`,           lastModified: new Date(), changeFrequency: 'daily',   priority: 0.8 },
    { url: `${AB_BASE_URL}/calculators`,        lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${AB_BASE_URL}/global-payroll`,     lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${AB_BASE_URL}/dictionary`,         lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${AB_BASE_URL}/free-courses`,       lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.8 },
    // The country guides (W4-1; Accounting Body only, D652): the hub and each shown country.
    { url: `${AB_BASE_URL}/countries`,          lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    ...shownCountries().map(c => ({
      url:             `${AB_BASE_URL}/countries/${c.slug}`,
      lastModified:    new Date(),
      changeFrequency: 'monthly' as const,
      priority:        0.7,
    })),
    // CN-1 (D673): the Contributor Network and the student application (Accounting Body only).
    ...scholarshipPages.map(path => ({
      url:             `${AB_BASE_URL}${path}`,
      lastModified:    new Date(),
      changeFrequency: 'weekly' as const,
      priority:        path === SCHOLARSHIPS_HUB ? 0.8 : 0.7,
    })),
    ...(news.length === 0 ? [] : [NEWS_HUB, NEWS_CORRECTIONS]).map(path => ({ url: `${AB_BASE_URL}${path}`, lastModified: new Date(), changeFrequency: 'daily' as const, priority: path === NEWS_HUB ? 0.8 : 0.3 })),
    ...(episodes.length === 0 ? [] : [{ url: `${AB_BASE_URL}${PODCAST_HUB}`, lastModified: new Date(episodes[0].publishedAt), changeFrequency: 'weekly' as const, priority: 0.7 }]),
    ...episodes.map(e => ({ url: `${AB_BASE_URL}${episodePath(e.slug)}`, lastModified: new Date(e.changedAt || e.publishedAt), changeFrequency: 'monthly' as const, priority: 0.6 })),
    ...news.map(n => ({ url: `${AB_BASE_URL}${newsPath(n.slug)}`, lastModified: new Date(n.publishedAt), changeFrequency: 'monthly' as const, priority: 0.7 })),
    { url: `${AB_BASE_URL}/contributors`,       lastModified: new Date(), changeFrequency: 'monthly', priority: 0.6 },
    { url: `${AB_BASE_URL}/contributors/apply`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.5 },
    { url: `${AB_BASE_URL}/get-help`,           lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${AB_BASE_URL}/firms-freelancers`,  lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${AB_BASE_URL}/about`,              lastModified: new Date(), changeFrequency: 'monthly', priority: 0.5 },
    { url: `${AB_BASE_URL}/contact`,            lastModified: new Date(), changeFrequency: 'monthly', priority: 0.5 },
    { url: `${AB_BASE_URL}/privacy-policy`,     lastModified: new Date(), changeFrequency: 'yearly',  priority: 0.3 },
    { url: `${AB_BASE_URL}/terms`,              lastModified: new Date(), changeFrequency: 'yearly',  priority: 0.3 },
    { url: `${AB_BASE_URL}/firms-freelancers/membership-terms`,   lastModified: new Date(), changeFrequency: 'yearly', priority: 0.3 },
    { url: `${AB_BASE_URL}/firms-freelancers/introduction-terms`, lastModified: new Date(), changeFrequency: 'yearly', priority: 0.3 },
    { url: `${AB_BASE_URL}/get-help/introduction-terms`,          lastModified: new Date(), changeFrequency: 'yearly', priority: 0.3 },
    { url: `${AB_BASE_URL}/cookie-policy`,      lastModified: new Date(), changeFrequency: 'yearly',  priority: 0.3 },
    ...studyPages.map(slug => ({
      url:             `${AB_BASE_URL}/study/${slug}`,
      lastModified:    new Date(),
      changeFrequency: 'weekly' as const,
      priority:        0.85,
    })),
    ...paperPages.map(path => ({
      url:             `${AB_BASE_URL}${path}`,
      lastModified:    new Date(),
      changeFrequency: 'weekly' as const,
      priority:        0.8,
    })),
    // The mock-exam hub and each open subject it links to (app/mock-exams).
    { url: `${AB_BASE_URL}/mock-exams`,         lastModified: new Date(), changeFrequency: 'weekly',  priority: 0.8 },
    ...mockExamSubjects.map(subject => ({
      url:             `${AB_BASE_URL}/mock-exams/${subject.slug}`,
      lastModified:    new Date(),
      changeFrequency: 'weekly' as const,
      priority:        0.7,
    })),
  ]

  // A set takes its study note's owner (D396); a note not in this list keeps accountingbody.
  const noteBySlug = new Map(articles.map(a => [a.slug, a]))
  const setById = new Map(questionSets.map(p => [p.id, p]))

  const entries: UrlsetEntry[] = [
    ...staticPages,
    // Only articles whose one owner is accountingbody.com (owner rule D272;
    // the same rule the article pages use).
    ...articles.filter(a => contentOwner(a) === 'accountingbody').map(a => ({
      url:             resolveArticleCanonicalUrl(a),
      lastModified:    new Date(a.updated_at ?? Date.now()),
      changeFrequency: 'monthly' as const,
      priority:        0.75,
    })),
    ...questionSets.filter(p => questionSetOwner(p.article_slug ? noteBySlug.get(p.article_slug) : null) === 'accountingbody').map(p => ({
      url:             `${AB_BASE_URL}/practice-questions/${p.slug}`,
      lastModified:    new Date(p.updated_at ?? Date.now()),
      changeFrequency: 'monthly' as const,
      priority:        0.65,
    })),
    // A question explainer follows its practice set's owner (D401, D396).
    ...explainers.flatMap(e => {
      const set = setById.get(e.set_id)
      if (!set || questionSetOwner(set.article_slug ? noteBySlug.get(set.article_slug) : null) !== 'accountingbody') return []
      return [{
        url:             `${AB_BASE_URL}${explainerPath(set.slug, e.slug)}`,
        lastModified:    new Date(e.updated_at ?? Date.now()),
        changeFrequency: 'monthly' as const,
        priority:        0.6,
      }]
    }),
    // The same owner rule as the course and lesson pages' own canonicals (D272);
    // a lesson takes its course's owner and date.
    ...courses.filter(c => contentOwner(c) === 'accountingbody').flatMap(c => [
      { path: `/free-courses/${c.slug}`, priority: 0.7 },
      ...c.lessonSlugs.map(lesson => ({ path: `/free-courses/${c.slug}/learn/${lesson}`, priority: 0.6 })),
    ].map(({ path, priority }) => ({
      url:             ownerUrl('accountingbody', path),
      lastModified:    new Date(c.updated_at ?? Date.now()),
      changeFrequency: 'monthly' as const,
      priority,
    }))),
  ]

  const xml = buildUrlset(entries)

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': whole ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'no-store',
    },
  })
}
