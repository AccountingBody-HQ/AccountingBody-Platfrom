// app/free-courses/[slug]/page.tsx
// Serves the course landing page at /free-courses/[slug]

import { getPublicCourseBySlug, levelBadge, capitalize } from '@/lib/coursesNew'
import { notFound } from 'next/navigation'
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { contentOwner, ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import StructuredData from '@/components/StructuredData'
import { courseSchema } from '@/lib/structured-data'
import { courseTitleFor, countLabel } from '@/lib/course-display'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
import { finalTestOf } from '@/lib/course-certificate'
import { lessonsBefore } from '@/lib/lesson-numbers'
import { getPlannedCourse } from '@/lib/course-planned'
import { timeCode, timeWords } from '@/lib/course-planned-html'
import { PLANNED_WORDING } from '@/lib/course-planned-wording'
import { filesOfCourse } from '@/lib/course-files-public'
import { FILES_PUBLIC } from '@/lib/course-files-wording'
import { PlannedFiles, PlannedTests } from '@/components/course/PlannedLesson'
import { siteTexts } from '@/lib/et-wording'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  // Cached public read (lib/coursesNew.ts): visitors see an edit made in the
  // admin within a minute; admin tools read the uncached getCourseBySlug.
  const course = siteTexts(await getPublicCourseBySlug(slug), (await getRequestBrand()).isEthioTax)
  if (!course) return { title: 'Course Not Found' }
  const { isEthioTax } = await getRequestBrand()
  return {
    title: courseTitleFor(course.title, isEthioTax),
    description: course.metaDescription ?? course.description ?? '',
    // One owner per course (D272): its confirmed owner, else accountingbody.com.
    ...ownerCanonical(
      contentOwner({ canonical_owner: course.canonicalOwner, show_on_sites: course.showOnSites }),
      `/free-courses/${slug}`,
    ),
  }
}

export default async function FreeCoursesSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { name, isEthioTax } = await getRequestBrand()
  const course = siteTexts(await getPublicCourseBySlug(slug), isEthioTax)
  if (!course) notFound()
  // What a planned course promises, asks and tests (its approved design); null for every other course.
  const planned = course.kind === COURSE_KIND_PLANNED ? siteTexts(await getPlannedCourse(slug), isEthioTax) : null
  // CF1: a course made before the planner gives its files for the whole course.
  const files = planned ? [] : siteTexts(await filesOfCourse(course.id), isEthioTax), given = planned ? planned.files.length : files.length

  const badge        = levelBadge(course.level)
  const firstLesson  = course.chapters?.[0]?.lessons?.[0]
  const totalLessons = course.chapters?.reduce((acc, ch) => acc + (ch.lessons?.length ?? 0), 0) ?? 0
  const chapterCount = course.chapters?.length ?? 0
  const title        = courseTitleFor(course.title, isEthioTax)
  // Hidden label: what the hero shows, at the page's canonical address.
  const canonicalUrl = ownerCanonical(
    contentOwner({ canonical_owner: course.canonicalOwner, show_on_sites: course.showOnSites }),
    `/free-courses/${slug}`,
  ).openGraph.url

  return (
    <>
      <StructuredData isEthioTax={isEthioTax} data={courseSchema({
        name: title, description: course.description || undefined, url: canonicalUrl,
        level: course.level ? capitalize(course.level) : undefined, isEthioTax,
        ...(planned ? { planned: { time: timeCode(planned.minutes), teaches: planned.outcomes, needs: planned.prerequisites } } : {}),
      })} />
      {/* Hero */}
      <section className="bg-navy-950 py-16 md:py-24 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: `linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`, backgroundSize: '60px 60px' }} />
        <div className="container-site relative z-10">
          <nav className="flex items-center gap-2 text-xs text-white/70 mb-6">
            <Link href="/" className="text-white/70 hover:text-white transition-colors">Home</Link>
            <span>/</span>
            <Link href="/free-courses" className="text-white/70 hover:text-white transition-colors">Free Courses</Link>
            <span>/</span>
            <span className="text-white/60 truncate max-w-[200px]">{title}</span>
          </nav>
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {course.level && (
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}>
                  {capitalize(course.level)}
                </span>
              )}
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-teal-600 text-white uppercase tracking-wide">Free</span>
            </div>
            <h1 className="font-display text-white text-3xl md:text-4xl leading-tight mb-4">{title}</h1>
            {course.description && <p className="text-white/65 text-lg leading-relaxed mb-6">{course.description}</p>}
            <div className="flex flex-wrap items-center gap-5 text-sm text-white/70 mb-8">
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4 text-gold-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                {countLabel(chapterCount, 'chapter', 'chapters')}
              </span>
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4 text-gold-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                {countLabel(totalLessons, 'lesson', 'lessons')}
              </span>
              {planned && planned.minutes > 0 && (
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-gold-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" strokeWidth="2" /><path strokeLinecap="round" strokeWidth="2" d="M12 7v5l3 2" /></svg>
                  {PLANNED_WORDING.time(timeWords(planned.minutes))}
                </span>
              )}
            </div>
            {/* FR1: the files stand under the last chapter, so the top of the page says that they are there. */}
            {given > 0 && <p className="-mt-4 mb-8 text-sm"><a href="#course-files" className="text-gold-400 underline underline-offset-2 hover:no-underline">{FILES_PUBLIC.jump(given)}</a></p>}
            <div className="flex flex-col sm:flex-row items-stretch gap-3">
              {firstLesson ? (
                <Link href={`/free-courses/${course.slug}/learn/${firstLesson.slug}`}
                  className="sm:flex-1 inline-flex items-center justify-center gap-2 h-13 px-7 rounded-lg text-base font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors shadow-gold">
                  Start Course<span className="sr-only">: {title}</span>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
              ) : (
                <span className="sm:flex-1 inline-flex items-center justify-center h-13 px-7 rounded-lg text-base font-semibold bg-white/10 text-white/70 cursor-not-allowed">Coming Soon</span>
              )}
              <Link href="/free-courses"
                className="sm:flex-1 inline-flex items-center justify-center h-13 px-7 rounded-lg text-base font-medium text-white border border-white/25 hover:bg-white/10 transition-all">
                All Courses
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* What a planned course promises and asks */}
      {planned && (
        <section className="section bg-white border-b border-slate-200">
          <div className="container-site">
            <div className="max-w-3xl space-y-8">
              <div>
                <h2 className="section-title mb-4">{PLANNED_WORDING.outcomesTitle}</h2>
                <ul className="space-y-2.5">
                  {planned.outcomes.map(outcome => (
                    <li key={outcome} className="flex gap-3 text-slate-700 leading-relaxed">
                      <svg className="w-5 h-5 mt-0.5 shrink-0 text-teal-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                      <span>{outcome}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {planned.audience && (
                  <div>
                    <h3 className="font-display text-navy-950 text-base mb-1.5">{PLANNED_WORDING.audienceTitle}</h3>
                    <p className="text-sm text-slate-700 leading-relaxed">{planned.audience}</p>
                  </div>
                )}
                <div>
                  <h3 className="font-display text-navy-950 text-base mb-1.5">{PLANNED_WORDING.neededTitle}</h3>
                  {planned.prerequisites.length === 0
                    ? <p className="text-sm text-slate-700 leading-relaxed">{PLANNED_WORDING.neededNothing}</p>
                    : <ul className="list-disc pl-5 text-sm text-slate-700 leading-relaxed space-y-1">{planned.prerequisites.map(need => <li key={need}>{need}</li>)}</ul>}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Curriculum */}
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-3xl">
            <span className="eyebrow mb-3 block">Course Curriculum</span>
            <h2 className="section-title mb-8">What you will study</h2>
            {planned?.growing && <p className="-mt-4 mb-8 text-slate-700">{PLANNED_WORDING.growing(planned.growing)}</p>}
            <div className="space-y-4">
              {course.chapters?.map((chapter, ci) => (
                <div key={chapter.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex items-center gap-4 px-5 py-4 border-b border-slate-100 bg-slate-50">
                    <div className="w-8 h-8 rounded-lg bg-navy-950 flex items-center justify-center shrink-0">
                      <span className="text-xs font-bold text-white">{ci + 1}</span>
                    </div>
                    <div>
                      <h3 className="font-display text-navy-950 text-base">{chapter.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{countLabel(chapter.lessons?.length ?? 0, 'lesson', 'lessons')}</p>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-50">
                    {chapter.lessons?.map((lesson, li) => (
                      <Link key={lesson.id} href={`/free-courses/${course.slug}/learn/${lesson.slug}`}
                        className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                          <span className="text-xs text-slate-500 font-medium">{lessonsBefore(course.chapters, ci) + li + 1}</span>
                        </div>
                        <p className="text-sm font-medium text-navy-950 flex-1 truncate">{lesson.title}</p>
                        <svg className="w-4 h-4 text-slate-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {planned && planned.items.length > 0 && <div className="mt-8"><PlannedTests courseSlug={course.slug} items={planned.items} title={PLANNED_WORDING.testsTitle} />{!planned.growing && finalTestOf(planned.items) && <p className="-mt-6 mb-10 text-sm text-slate-600">{PLANNED_WORDING.certificate(finalTestOf(planned.items)!.title)}</p>}</div>}
            {planned && planned.files.length > 0 && <div id="course-files" className="mt-8 scroll-mt-24"><PlannedFiles files={planned.files} title={FILES_PUBLIC.title} lessons={`/free-courses/${course.slug}/learn`} /></div>}
            {files.length > 0 && <div id="course-files" className="mt-8 scroll-mt-24"><PlannedFiles files={files} title={FILES_PUBLIC.title} /></div>}
            {planned?.growing && planned.growing.next.length > 0 && (
              <div className="mt-8 rounded-xl border border-slate-200 bg-white px-5 py-4">
                <h3 className="font-display text-navy-950 text-base mb-2">{PLANNED_WORDING.growingNext}</h3>
                <ol start={planned.growing.now + 1} className="list-decimal pl-5 text-sm text-slate-700 space-y-1">{planned.growing.next.map((t, i) => <li key={i}>{t}</li>)}</ol>
                <p className="text-sm text-slate-600 mt-3">{PLANNED_WORDING.growingCertificate}</p>
              </div>
            )}
            {firstLesson && (
              <div className="mt-8">
                <Link href={`/free-courses/${course.slug}/learn/${firstLesson.slug}`}
                  className="inline-flex items-center gap-2 h-12 px-8 rounded-lg text-base font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors">
                  Start Learning
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Credit */}
      <section className="section bg-white border-t border-slate-200">
        <div className="container-site">
          <div className="max-w-3xl">
            <div className="flex items-center gap-4 p-6 rounded-xl bg-slate-50 border border-slate-200">
              <div className="w-12 h-12 rounded-xl bg-navy-950 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-0.5">Developed by</p>
                {planned
                  ? <p className="font-display text-navy-950 text-lg">{name}</p>
                  : <p className="font-display text-navy-950 text-lg">{`${name} Editorial Team`}</p>}
                {planned
                  ? <p className="text-sm text-slate-600 mt-0.5">{PLANNED_WORDING.made}</p>
                  : <p className="text-sm text-slate-500 mt-0.5">Written or reviewed by qualified accountants. Always free.</p>}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
