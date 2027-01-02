// app/free-courses/page.tsx
// Accounting Body — Free Courses
// PRIMARY URL for all courses content. /study/courses, /courses, /course
// all redirect here. This is the Google-indexed canonical page.

import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { JobsRecruitmentSection } from '@/components/JobsRecruitmentSection'
import { getPublishedCoursesOrThrow } from '@/lib/coursesNew'
import { contentOwner, ownerCanonical, ownerUrl } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { itemListSchema } from '@/lib/structured-data'
import { brandText } from '@/lib/et-wording'
import { courseTitleFor, countLabel } from '@/lib/course-display'
import { PageHeader } from '@/components/page/PageHeader'
import { siteTexts } from '@/lib/et-wording'
import { firstWords } from '@/lib/first-words'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Free Accounting Courses',
    description: 'Free online accounting courses for accounting and finance students. Learn lesson by lesson, at your own pace. No sign-up required.',
    ...ownerCanonical('accountingbody', '/free-courses'),
  }
}

const LEVEL_BADGE: Record<string, string> = {
  Beginner:     'bg-teal-50 text-teal-700 border-teal-200',
  Intermediate: 'bg-gold-50 text-gold-600 border-gold-200',
  Advanced:     'bg-navy-50 text-navy-700 border-navy-200',
  Professional: 'bg-navy-950 text-white border-navy-900',
}

const WHY_FREE = [
  { title: 'One step at a time',                body: 'Courses are built from chapters and lessons, so you always know what comes next.' },
  { title: 'Practise as you learn',             body: 'Test yourself on any topic in our free bank of exam-standard practice questions.' },
  { title: 'No registration required',          body: 'Start any course right now. Your progress is saved on this device. No account needed.' },
  { title: 'Free forever',                      body: 'Every course and lesson is free. No paywall, no credit card.' },
]

// ── Page ───────────────────────────────────────────────────────────────────────

export default async function FreeCoursesPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const query = firstWords(await searchParams)
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const allCourses = siteTexts(await getPublishedCoursesOrThrow('ab'), isEthioTax)

  const activeLevel = query.level
    ? query.level.charAt(0).toUpperCase() + query.level.slice(1)
    : null

  const courses = activeLevel
    ? allCourses.filter(c => c.level?.toLowerCase() === activeLevel.toLowerCase())
    : allCourses

  const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Professional']

  return (
    <div>
      {/* Hidden label: the course cards as listed, at each course's canonical address. */}
      <StructuredData isEthioTax={isEthioTax} data={itemListSchema(courses.map(c => ({
        name: courseTitleFor(c.title, isEthioTax),
        url: ownerUrl(contentOwner({ canonical_owner: c.canonicalOwner, show_on_sites: c.showOnSites }), `/free-courses/${c.slug}`),
      })))} />

      {/* ── HERO — PageHeader hub (PAGE STANDARD, W3-5) ── */}
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Free Courses' }]}
        eyebrow="Free Courses"
        title="Free accounting courses."
        accent="No sign-up. No paywall."
        intro="Structured online courses for accounting and finance students. Learn lesson by lesson, at your own pace. Always free."
      >
        <div className="flex flex-wrap items-center gap-3">
          <a href="/free-courses"
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-all ${!activeLevel ? 'bg-gold-500 text-navy-950 border-gold-500' : 'bg-white/8 text-white/60 border-white/12 hover:bg-white/15 hover:text-white/90'}`}>
            All Courses
          </a>
          {LEVELS.map(level => (
            <a key={level} href={`/free-courses?level=${level.toLowerCase()}`}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-all ${activeLevel === level ? 'bg-gold-500 text-navy-950 border-gold-500' : 'bg-white/8 text-white/60 border-white/12 hover:bg-white/15 hover:text-white/90'}`}>
              {level}
            </a>
          ))}
        </div>
      </PageHeader>

      {/* ── WHY FREE ─────────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-200">
        <div className="container-site py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {WHY_FREE.map((w, i, arr) => (
              <div key={w.title} className={['', i < arr.length - 1 ? 'lg:border-r lg:border-slate-200 lg:pr-8' : ''].join(' ')}>
                <div className="w-2 h-2 rounded-full bg-gold-500 mb-3" />
                <h2 className="font-semibold text-navy-950 text-sm mb-1">{w.title}</h2>
                <p className="text-xs text-slate-500 leading-relaxed">{brandText(isEthioTax, w.body)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── ALL COURSES ──────────────────────────────────────────────── */}
      <section className="section bg-slate-50 border-t border-slate-200">
        <div className="container-site">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.map(course => (
              <Link key={course.id} href={`/free-courses/${course.slug}`}
                className="group flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-200">
                <div className="h-1.5 bg-navy-950" />
                <div className="p-5 flex flex-col flex-1">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    {course.level && (
                      <span className={['text-2xs font-semibold px-2 py-0.5 rounded-full border', LEVEL_BADGE[course.level] ?? 'bg-slate-100 text-slate-600 border-slate-200'].join(' ')}>
                        {course.level.charAt(0).toUpperCase() + course.level.slice(1)}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-base text-navy-950 leading-snug mb-2 group-hover:text-navy-700 transition-colors flex-1">
                    {courseTitleFor(course.title, isEthioTax)}
                  </h2>
                  {course.description && (
                    <p className="text-xs text-slate-500 leading-relaxed mb-4 line-clamp-2">
                      {course.description}
                    </p>
                  )}
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 mt-auto">
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      {course.chapterCount > 0 && (
                        <span className="flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                          {countLabel(course.chapterCount, 'chapter', 'chapters')}
                        </span>
                      )}
                      {course.lessonCount > 0 && (
                        <span className="flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13" /></svg>
                          {countLabel(course.lessonCount, 'lesson', 'lessons')}
                        </span>
                      )}
                    </div>
                    <span className="flex items-center gap-1 text-xs font-semibold text-navy-600 group-hover:gap-2 transition-all">
                      Start
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <JobsRecruitmentSection isEthioTax={isEthioTax} />

      {/* ── CTA ──────────────────────────────────────────────────────── */}
      <section className="section-navy section relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-white/5 blur-3xl" />
          <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-gold-500/10 blur-3xl" />
        </div>
        <div className="container-site relative z-10 text-center">
          <span className="eyebrow text-gold-400 mb-4 block">Also worth exploring</span>
          <h2 className="font-display text-4xl text-white mb-4 leading-tight">
            Test what you have learned.
          </h2>
          <p className="text-white/65 text-lg mb-8 max-w-xl mx-auto leading-relaxed">
            Exam-standard practice questions and full mock exams — all free to start.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/practice-questions"
              className="inline-flex items-center justify-center gap-2 py-3 px-7 rounded-lg text-base font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors shadow-gold w-full sm:w-auto sm:min-w-[220px]">
              Practice questions
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
            <Link href="/mock-exams"
              className="inline-flex items-center justify-center gap-2 py-3 px-7 rounded-lg text-base font-semibold text-white border border-white/25 hover:bg-white/10 hover:border-white/40 transition-all w-full sm:w-auto sm:min-w-[220px]">
              Mock exams
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
          </div>
        </div>
      </section>

    </div>
  )
}
