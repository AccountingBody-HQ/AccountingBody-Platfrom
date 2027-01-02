// components/eticpa/ModulePage.tsx — the one page of the nine ETICPA ATQ
// modules (W3-6, D577). The data is lib/eticpa-modules.ts; each page.tsx under
// app/study/eticpa/atq/<level>/<module> checks the brand and renders this.
// Header: the PAGE STANDARD detail header (D460). Body: the sections the
// module pages had before W3-6, kept as they were for each kind (l1, l2,
// empty), except: the real mock-exam pool size in place of the typed pool
// number (D577 call A), and the empty-module wording and EmptyState (call C).
import { lessonsBefore } from '@/lib/lesson-numbers'
import { Fragment } from 'react'
import Link from '@/components/QuietLink'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'
import { EticpaHeaderButtons, type EticpaButton } from '@/components/eticpa/HeaderButtons'
import { getETICPAModuleArticles } from '@/lib/db'
import type { ArticleSummary } from '@/lib/db'
import { getCourseBySlug } from '@/lib/coursesNew'
import { getEticpaMockPoolSize } from '@/lib/mock-exam-pool'
import { findEticpaModule, levelNumber, levelTitle, readyModulesPhrase, type EticpaModule } from '@/lib/eticpa-modules'

const GREEN = '#1A4731'

function ArticleCard({ article, level }: { article: ArticleSummary; level: string }) {
  return (
    <Link
      href={`/study/eticpa/${article.slug}`}
      className="group flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-200"
    >
      <div className="h-1 bg-[#1A4731]" />
      <div className="p-6 flex flex-col flex-1">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-[#f0f7f4] text-[#1A4731]">
            <span translate="no">{`ATQ Level ${level}`}</span>
          </span>
          {article.read_time && (
            <span className="text-xs text-slate-400">{article.read_time} min read</span>
          )}
        </div>
        <h3 className="font-display text-base text-navy-950 leading-snug mb-3 group-hover:text-[#1A4731] transition-colors flex-1">
          {article.title}
        </h3>
        {article.excerpt && (
          <p className="text-xs text-slate-500 leading-relaxed mb-4 line-clamp-2">{article.excerpt}</p>
        )}
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1A4731] group-hover:gap-2.5 transition-all mt-auto">
          Read note
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
        </span>
      </div>
    </Link>
  )
}

/** A label with the word ETICPA kept out of page translation (as the old "Back to ETICPA Hub" button). */
function NoTranslateEticpa({ label }: { label: string }) {
  const parts = label.split('ETICPA')
  if (parts.length === 1) return <>{label}</>
  return <>{parts.map((p, i) => i === 0 ? p : <Fragment key={i}><span translate="no">ETICPA</span>{p}</Fragment>)}</>
}

function Glance({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <div className="rounded-2xl p-8 border" style={{ backgroundColor: '#f0f7f4', borderColor: '#d1e8db' }}>
      <p className="font-display text-xl text-navy-950 mb-6">Module at a glance</p>
      <div className="space-y-4">
        {rows.map(item => (
          <div key={item.label} className="flex justify-between items-center py-3 border-b border-white/60">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{item.label}</span>
            <span className="text-sm font-semibold text-navy-950 text-right max-w-[60%]">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default async function EticpaModulePage({ slug }: { slug: string }) {
  const m: EticpaModule = findEticpaModule(slug)
  const n = levelNumber(m)
  const full = m.kind !== 'empty'
  const courseSlug = m.courseSlug ?? ''

  const [articles, course, pool] = await Promise.all([
    getETICPAModuleArticles(m.level, m.slug),
    full ? getCourseBySlug(courseSlug).catch(() => null) : Promise.resolve(null),
    full ? getEticpaMockPoolSize(m.level, m.slug) : Promise.resolve(null),
  ])
  const poolText = pool ? `${pool.toLocaleString('en-GB')} questions` : 'Questions from the live bank'
  const lessons = course?.chapters?.reduce((sum, c) => sum + (c.lessons?.length ?? 0), 0) ?? 0
  const levelHref = `/study/eticpa/atq/${m.level}`
  const levelTech = n === '1' ? 'Foundation Technician' : 'Advanced Technician'

  const buttons: EticpaButton[] = full
    ? [
        { label: 'Start the course', href: `/free-courses/${courseSlug}`, srOnly: m.name },
        { label: 'Take the mock exam', href: '#mock-exam' },
      ]
    : [
        ...(articles.length > 0 ? [{ label: 'Browse study notes', href: '#study-notes' }] : []),
        { label: 'See the topics', href: '#topics' },
      ]
  const facts = full
    ? [lessons > 0 ? `${lessons} lessons` : 'Course being written', `${articles.length} study notes`, pool ? `Mock exam: ${poolText}` : 'Mock exam']
    : [`${m.topics?.length ?? 0} topics`, articles.length > 0 ? `${articles.length} study notes` : 'Notes being written', 'Mock exam later']

  const glance: { label: string; value: string }[] = [
    { label: 'Qualification', value: 'ATQ — Accounting Technician Qualification' },
    { label: 'Level', value: levelTitle(m) },
    { label: 'Module', value: m.title },
    ...(m.kind === 'l2' ? [] : [{ label: 'Topics', value: '5 core topics' }]),
    { label: 'Study Notes', value: `${articles.length} published` },
    ...(m.kind === 'l2' ? [{ label: 'Mock Exam', value: poolText }] : []),
    ...(m.kind === 'l1' ? [{ label: 'Practice Questions', value: poolText }] : []),
  ]
  const navWide = m.kind === 'empty'

  return (
    <div>

      <PageHeader
        kind="detail"
        isEthioTax
        crumbs={[{ label: 'Home', href: '/' }, { label: 'ETICPA', href: '/study/eticpa' }, { label: `ATQ Level ${n}`, href: levelHref }, { label: m.title }]}
        eyebrow={`ATQ Level ${n} · ${levelTech}`}
        title={m.title}
        intro={m.description}
        facts={facts}
      >
        <EticpaHeaderButtons buttons={buttons} />
      </PageHeader>

      {/* OVERVIEW */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-start">
            <div>
              <span className="eyebrow mb-3 block" style={{ color: GREEN }}>Module Overview</span>
              <h2 className="section-title mb-6">What this module covers</h2>
              <p className="text-slate-600 text-lg leading-relaxed mb-8">
                {m.overviewLead}<span translate="no">{`ATQ Level ${n}`}</span>{m.overviewRest}
              </p>
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-4">Learning Outcomes</p>
                {m.outcomes.map((outcome, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5" style={{ backgroundColor: GREEN }}>
                      <svg className="w-3 h-3" fill="none" stroke="#C9982A" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                    </span>
                    <p className="text-sm text-slate-600 leading-relaxed">{outcome}</p>
                  </div>
                ))}
              </div>
            </div>
            <Glance rows={glance} />
          </div>
        </div>
      </section>

      {/* COURSE STRUCTURE — Level 1 design */}
      {m.kind === 'l1' && course && (
        <section id="course-structure" className="section bg-white border-t border-slate-100">
          <div className="container-site">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <span className="eyebrow mb-3 block" style={{ color: GREEN }}>Course Structure</span>
                <h2 className="section-title mb-4">Your learning path</h2>
                <p className="text-slate-500 text-lg leading-relaxed">
                  {course.chapters.length} units · {course.chapters.reduce((acc, ch) => acc + ch.lessons.length, 0)} chapters · {articles.length} study notes — {m.pathTail}
                </p>
              </div>
              <Link href={`/free-courses/${courseSlug}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold shrink-0 transition-colors"
                style={{ backgroundColor: GREEN, color: 'white', height: '48px', width: '220px', boxSizing: 'border-box' }}>
                Start Course<span className="sr-only">: {m.name}</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </Link>
            </div>
            <div className="space-y-4 max-w-4xl">
              {course.chapters?.map((chapter, ci) => (
                <div key={chapter.id} className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex items-center gap-4 px-5 py-4 border-b border-slate-100" style={{ backgroundColor: '#f0f7f4' }}>
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white text-sm font-bold" style={{ backgroundColor: GREEN }}>{ci + 1}</div>
                    <div className="flex-1">
                      <h3 className="font-display text-navy-950 text-base">{chapter.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{chapter.lessons?.length ?? 0} lessons</p>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-50 bg-white">
                    {chapter.lessons?.map((lesson, li) => (
                      <Link key={lesson.id}
                        href={`/free-courses/${courseSlug}/learn/${lesson.slug}`}
                        className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors group">
                        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                          <span className="text-xs text-slate-500 font-medium">{li + 1}</span>
                        </div>
                        <p className="text-sm font-medium text-navy-950 flex-1">{lesson.title}</p>
                        <span className="text-xs text-slate-400 shrink-0 group-hover:text-[#1A4731] transition-colors">Study →</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* COURSE STRUCTURE — Level 2 design */}
      {m.kind === 'l2' && course && course.chapters && course.chapters.length > 0 && (
        <section className="section bg-slate-50 border-t border-slate-100">
          <div className="container-site">
            <div className="max-w-2xl mb-12">
              <span className="eyebrow mb-3 block" style={{ color: GREEN }}>Course Structure</span>
              <h2 className="section-title mb-4">How the course is organised</h2>
              <p className="text-slate-500 text-lg leading-relaxed">
                The course is structured into {course.chapters.length} units covering the full {m.title} syllabus.
              </p>
            </div>
            <div className="space-y-4">
              {course.chapters.map((chapter, chapterIndex) => (
                <div key={chapter.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100" style={{ backgroundColor: '#f0f7f4' }}>
                    <h3 className="font-semibold text-sm" style={{ color: GREEN }}>{chapter.title}</h3>
                  </div>
                  {chapter.lessons && chapter.lessons.length > 0 && (
                    <div className="divide-y divide-slate-100">
                      {chapter.lessons.map((lesson, lessonIndex) => (
                        <Link key={lesson.id} href={`/free-courses/${courseSlug}/learn/${lesson.slug}`}
                          className="flex items-center gap-4 px-6 py-3.5 hover:bg-slate-50 transition-colors group">
                          <span className="w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs font-bold shrink-0"
                            style={{ borderColor: GREEN, color: GREEN }}>{lessonsBefore(course.chapters, chapterIndex) + lessonIndex + 1}</span>
                          <span className="text-sm text-slate-700 group-hover:text-[#1A4731] transition-colors">{lesson.title}</span>
                          <svg className="w-4 h-4 ml-auto text-slate-500 group-hover:text-[#1A4731] transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                          </svg>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-8 text-center">
              <Link href={`/free-courses/${courseSlug}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors"
                style={{ backgroundColor: GREEN, color: 'white', height: '48px', width: '220px', boxSizing: 'border-box' }}>
                Start Course<span className="sr-only">: {m.name}</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* MOCK EXAM — Level 1 design */}
      {m.kind === 'l1' && (
        <section id="mock-exam" className="section border-t border-slate-100" style={{ backgroundColor: GREEN }}>
          <div className="container-site">
            <div className="max-w-3xl mx-auto text-center">
              <span className="inline-block text-xs font-bold px-3 py-1.5 rounded-md mb-6" style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>Practice & Assessment</span>
              <h2 className="font-display text-white text-3xl md:text-4xl mb-6" style={{ letterSpacing: '-0.02em' }}>Test your knowledge</h2>
              <p className="text-white/70 text-lg leading-relaxed mb-10">
                {pool
                  ? `Take a 50-question mock exam drawn randomly from our bank of ${pool.toLocaleString('en-GB')} practice questions — balanced across all topics. Every attempt gives you a fresh set of questions.`
                  : 'Take a 50-question mock exam drawn randomly from our live bank of practice questions — balanced across all topics. Every attempt gives you a fresh set of questions.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-10">
                {[
                  { value: pool ? pool.toLocaleString('en-GB') : '—', label: 'Questions in pool' },
                  { value: '50', label: 'Questions per exam' },
                  { value: '∞', label: 'Unique attempts' },
                ].map(stat => (
                  <div key={stat.label} className="rounded-xl p-6 text-center" style={{ backgroundColor: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}>
                    <p className="font-display text-4xl mb-2" style={{ color: '#C9982A' }}><span translate="no"><span translate="no">{stat.value}</span></span></p>
                    <p className="text-white/80 text-sm">{stat.label}</p>
                  </div>
                ))}
              </div>
              <Link href={`/study/eticpa/atq/${m.level}/${m.slug}/mock-exam`}
                className="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors"
                style={{ backgroundColor: '#C9982A', color: '#0f2d1e', height: '48px', width: '220px', boxSizing: 'border-box' }}>
                Start Mock Exam
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </Link>
              <p className="text-white/70 text-xs mt-4 text-center mx-auto">{m.mockFootnote}</p>
            </div>
          </div>
        </section>
      )}

      {/* MOCK EXAM — Level 2 design */}
      {m.kind === 'l2' && (
        <section id="mock-exam" className="section border-t border-slate-100" style={{ backgroundColor: GREEN }}>
          <div className="container-site">
            <div className="max-w-2xl mx-auto text-center">
              <span className="eyebrow mb-3 block text-gold-400">Mock Exam</span>
              <h2 className="font-display text-white mb-4" style={{ fontSize: '2rem' }}>Test your knowledge</h2>
              <p className="text-white/70 text-lg leading-relaxed mb-10">
                Practice with real exam-style questions drawn from the full {m.title} question pool.
              </p>
              <div className="grid grid-cols-3 gap-6 mb-10">
                {[
                  { value: pool ? pool.toLocaleString('en-GB') : '—', label: 'Questions in pool' },
                  { value: '50', label: 'Per exam attempt' },
                  { value: '∞', label: 'Unlimited attempts' },
                ].map(stat => (
                  <div key={stat.label} className="text-center">
                    <p className="font-display text-3xl font-bold mb-1" style={{ color: '#C9982A' }}><span translate="no"><span translate="no">{stat.value}</span></span></p>
                    <p className="text-white/70 text-xs">{stat.label}</p>
                  </div>
                ))}
              </div>
              <Link href={`/study/eticpa/atq/${m.level}/${m.slug}/mock-exam`}
                className="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors"
                style={{ backgroundColor: '#C9982A', color: '#0f2d1e', height: '48px', width: '220px', boxSizing: 'border-box' }}>
                Start Mock Exam
              </Link>
              <p className="text-white/70 text-xs mt-4 text-center mx-auto">
                Questions are added automatically as new practice sets are published.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* TOPICS — modules without notes yet */}
      {m.kind === 'empty' && (
        <section id="topics" className="section bg-slate-50 border-t border-slate-100">
          <div className="container-site">
            <div className="max-w-2xl mb-12">
              <span className="eyebrow mb-3 block" style={{ color: GREEN }}>Syllabus</span>
              <h2 className="section-title mb-4">All topics in this module</h2>
              <p className="text-slate-500 text-lg leading-relaxed">
                Five core topics make up {m.title}. Study notes are published for each topic as they are completed.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(m.topics ?? []).map((topic, i) => (
                <div key={topic.slug} className="flex items-center gap-4 p-5 rounded-xl bg-white border border-slate-200">
                  <span className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 text-white"
                    style={{ backgroundColor: GREEN }}>
                    {i + 1}
                  </span>
                  <p className="text-sm font-semibold text-navy-950">{topic.name}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* STUDY NOTES — modules without notes yet */}
      {m.kind === 'empty' && (
        <section id="study-notes" className="section bg-white border-t border-slate-100">
          <div className="container-site">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <span className="eyebrow mb-3 block" style={{ color: GREEN }}>Study Notes</span>
                <h2 className="section-title mb-4">{m.title} notes</h2>
                <p className="text-slate-500 text-lg leading-relaxed">
                  Free study notes for each topic of this module, written or reviewed by qualified accountants.
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-display text-4xl" style={{ color: GREEN }}>{articles.length}</p>
                <p className="text-slate-400 text-sm">notes published</p>
              </div>
            </div>
            {articles.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {articles.map((article) => (
                  <ArticleCard key={article.id} article={article} level={n} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" /></svg>}
                title="Notes for this module are being written"
                text={`The topics are listed above. Until the notes are published, the Level ${n} notes for ${readyModulesPhrase(m.level)} are ready to study.`}
                action={{ label: `See ATQ Level ${n}`, href: levelHref }}
              />
            )}
          </div>
        </section>
      )}

      {/* NAVIGATION */}
      <section className="section bg-slate-50 border-t border-slate-100">
        <div className="container-site">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <Link href={m.prev.href}
              className={navWide ? 'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold border-2 transition-colors whitespace-nowrap' : 'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold border-2 transition-colors'}
              style={{ borderColor: GREEN, color: GREEN, height: '48px', width: navWide ? '280px' : '220px', boxSizing: 'border-box' }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M7 16l-4-4m0 0l4-4m-4 4h18" /></svg>
              <NoTranslateEticpa label={m.prev.label} />
            </Link>
            <Link href={m.next.href}
              className={navWide ? 'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap' : 'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors'}
              style={{ backgroundColor: GREEN, color: 'white', height: '48px', width: navWide ? '280px' : '220px', boxSizing: 'border-box' }}>
              <NoTranslateEticpa label={m.next.label} />
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
            </Link>
          </div>
        </div>
      </section>

    </div>
  )
}
