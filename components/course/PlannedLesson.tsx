// The body of a lesson of a planned course (release B5): the lesson itself, the day its facts hold for, the sources it
// cites, and the tests that follow it. The page around it (bar, contents, "mark complete") is every
// course's. No state and no script: everything here is made on the server.
import Link from 'next/link'
import HtmlRenderer from '@/components/HtmlRenderer'
import type { PlannedFile, PlannedItem, PlannedLessonFacts } from '@/lib/course-planned'
import { plannedDay, plannedLessonHtml, sourceNumber } from '@/lib/course-planned-html'
import { FILES_PUBLIC } from '@/lib/course-files-wording'
import { PLANNED_WORDING as W } from '@/lib/course-planned-wording'

const MARK = "[&>h2:first-child]:mt-0 [&_.lesson-mark]:ml-0.5 [&_.lesson-mark]:text-[0.7em] [&_.lesson-mark]:leading-none [&_.lesson-mark+.lesson-mark]:before:content-[',_'] [&_details]:my-4 [&_details]:rounded-xl [&_details]:border [&_details]:border-slate-200 [&_details]:p-4 [&_summary]:cursor-pointer [&_summary]:font-semibold"

export function PlannedLessonBody({ content, facts }: { content: string; facts: PlannedLessonFacts }) {
  const day = plannedDay(facts.validAsAt)
  return (
    <div className="mb-10">
      <div className="bg-white rounded-2xl px-5 py-6 sm:px-8 sm:py-8" style={{ boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <HtmlRenderer html={plannedLessonHtml(content, facts.sources)} stripLeadingH1 className={MARK} />
        {day && <p className="text-sm text-slate-600 leading-relaxed mt-8 pt-5 border-t border-slate-200">{W.asAt(day)}</p>}
      </div>
      {facts.sources.length === 0 && <p className="text-sm text-slate-600 mt-4 px-5 sm:px-8">{W.noSources}</p>}
      {facts.sources.length > 0 && (
        <section aria-labelledby="sources-used" className="bg-white rounded-2xl px-5 py-6 sm:px-8 mt-4" style={{ boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
          <h2 id="sources-used" className="font-display text-navy-950 text-lg mb-1">{W.sourcesTitle}</h2>
          <p className="text-sm text-slate-600 mb-4">{W.sourcesHelp}</p>
          <ol className="space-y-3">
            {facts.sources.map(s => {
              const note = W.source(s.publisher, plannedDay(s.readOn))
              return (
                <li key={s.mark} id={`source-${sourceNumber(s.mark)}`} className="flex gap-3 text-sm text-slate-700 scroll-mt-40 rounded-lg target:bg-gold-50">
                  <span className="shrink-0 w-6 text-right font-semibold text-navy-950">{sourceNumber(s.mark)}.</span>
                  <span className="min-w-0 break-words">
                    {s.address.startsWith('https://')
                      ? <a href={s.address} target="_blank" rel="noopener noreferrer" className="font-medium text-navy-950 underline underline-offset-2 hover:no-underline">{s.title}<span className="sr-only"> (opens in a new tab)</span></a>
                      : <span className="font-medium text-navy-950">{s.title}</span>}
                    {note && <span className="block text-slate-600">{note}</span>}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}

/** What a course gives its learners to work with (PG2). `lessons`: the course's page names the lesson each file is used in. */
export function PlannedFiles({ files, title, lessons }: { files: readonly PlannedFile[]; title: string; lessons?: string }) {
  if (files.length === 0) return null
  return (
    <section aria-label={title} className="mb-10 rounded-2xl p-5 sm:p-6 bg-white border border-slate-200">
      <h2 className="font-display text-navy-950 text-lg leading-tight mb-3">{title}</h2>
      <ul className="space-y-3">
        {files.map(f => (
          <li key={f.address} className="text-sm text-slate-700 break-words">
            <a href={f.address} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy-950 underline underline-offset-2 hover:no-underline">{f.title}<span className="sr-only"> (opens in a new tab)</span></a> <span className="text-slate-600">({f.facts})</span>
            <span className="block mt-0.5">{f.about}</span>
            {lessons !== undefined && f.lesson && <Link href={`${lessons}/${f.lesson.slug}`} className="inline-block mt-0.5 text-slate-600 underline underline-offset-2">{FILES_PUBLIC.used(f.lesson.title)}</Link>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The tests of a course as a list of links: at the end of the lesson they follow, and all of them on the course's page. */
export function PlannedTests({ courseSlug, items, title }: { courseSlug: string; items: readonly PlannedItem[]; title: string }) {
  if (items.length === 0) return null
  return (
    <section aria-label={title} className="mb-10 rounded-2xl p-5 sm:p-6" style={{ background: 'rgba(212,160,23,0.07)', border: '1.5px solid rgba(212,160,23,0.2)' }}>
      <h2 className="font-display text-navy-950 text-lg leading-tight">{title}</h2>
      <p className="text-sm text-slate-600 mt-1 mb-4">{W.testsHelp}</p>
      <ul className="space-y-2.5">
        {items.map(item => (
          <li key={item.key} className="flex flex-wrap items-center gap-3 bg-white rounded-xl border border-slate-200 px-4 py-3">
            <span className="flex-1 min-w-[9rem]">
              <span className="block text-sm font-semibold text-navy-950">{item.title}</span>
              <span className="block text-xs text-slate-600 mt-0.5">{W.testKind[item.kind]} · {W.testQuestions(item.questions)}</span>
            </span>
            <Link href={`/free-courses/${courseSlug}/test/${item.key}`} rel="nofollow" className="inline-flex items-center justify-center min-h-11 px-5 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors">
              {W.startTest}<span className="sr-only">: {item.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
