// app/free-courses/[slug]/test/[item]/page.tsx
// A test of a planned course (release B5): a quiz, a case or a written exercise, in the question player of the site.
// It is reached from its course and lessons only: search engines are asked not to list it, and the answers a visitor
// gives stay in the page. A test that does not belong to a published planned course is not found.
import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { notFound } from 'next/navigation'
import CourseTestPlayer from '@/components/course/CourseTestPlayer'
import { getRequestBrand } from '@/lib/brand-server'
import { contentOwner, ownerCanonical } from '@/lib/canonical'
import { finalTestOf } from '@/lib/course-certificate'
import { courseTitleFor } from '@/lib/course-display'
import { getPlannedCourse, getPlannedTest } from '@/lib/course-planned'
import { PLANNED_WORDING as W } from '@/lib/course-planned-wording'
import { timeWords } from '@/lib/course-planned-html'
import { getPublicCourseBySlug } from '@/lib/coursesNew'
import { siteTexts } from '@/lib/et-wording'

type Params = { params: Promise<{ slug: string; item: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, item } = await params
  const [course, test] = await Promise.all([getPublicCourseBySlug(slug), getPlannedTest(slug, item)])
  if (!course || !test) return { title: 'Test Not Found', robots: { index: false, follow: true } }
  const { isEthioTax } = await getRequestBrand()
  return {
    title: `${test.title} — ${courseTitleFor(course.title, isEthioTax)}`,
    robots: { index: false, follow: true },
    ...ownerCanonical(contentOwner({ canonical_owner: course.canonicalOwner, show_on_sites: course.showOnSites }), `/free-courses/${slug}/test/${item}`),
  }
}

export default async function CourseTestPage({ params }: Params) {
  const { slug, item } = await params
  const { name, isEthioTax } = await getRequestBrand()
  const [course, planned, test] = siteTexts(await Promise.all([getPublicCourseBySlug(slug), getPlannedCourse(slug), getPlannedTest(slug, item)]), isEthioTax)
  if (!course || !planned || !test) notFound()
  const about = planned.items.find(i => i.key === item)
  // The course's final test is the last one that is marked; the certificate of completion is offered there.
  const isFinal = !planned.growing && finalTestOf(planned.items)?.key === item
  const lessons = course.chapters.flatMap(c => c.lessons).map(l => l.slug)
  const lesson = course.chapters.flatMap(c => c.lessons).find(l => l.slug === about?.after)

  return (
    <section className="section bg-slate-50">
      <div className="container-site">
        <div className="max-w-3xl mx-auto">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-5">
            <Link href="/free-courses" className="hover:underline">Free Courses</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/free-courses/${course.slug}`} className="hover:underline">{courseTitleFor(course.title, isEthioTax)}</Link>
          </nav>
          {about && <p className="text-sm font-semibold text-slate-600 mb-1">{W.testKind[about.kind]} · {W.testQuestions(about.questions)}</p>}
          <h1 className="font-display text-navy-950 text-2xl md:text-3xl leading-tight">{test.title}</h1>
          <p className="text-sm text-slate-600 mt-2">{W.testsHelp}</p>
          <CourseTestPlayer data={test} course={isFinal ? { slug: course.slug, title: courseTitleFor(course.title, isEthioTax), lessons, time: timeWords(planned.minutes), site: name } : null} />
          <div className="flex flex-col sm:flex-row gap-3">
            {lesson && <Link href={`/free-courses/${course.slug}/learn/${lesson.slug}`} className="inline-flex items-center justify-center min-h-11 px-5 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors">{W.backToLesson}</Link>}
            <Link href={`/free-courses/${course.slug}`} className="inline-flex items-center justify-center min-h-11 px-5 rounded-lg text-sm font-semibold border border-slate-300 text-slate-700 hover:bg-white transition-colors">{W.toCourse}</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
