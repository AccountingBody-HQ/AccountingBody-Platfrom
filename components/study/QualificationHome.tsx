// components/study/QualificationHome.tsx — the qualification home (QF-4a,
// D525/D526/D529): on /study/<slug> for an exam body, above its A–Z notes.
// Everything on it comes from the admin Subjects list (name, pathway, colour,
// market), so a qualification switched on in admin gets this page with no
// code change. Server-safe and client-safe: no hooks, no browser storage, no
// brand read (/study/<slug> takes its band colour from CSS, W3-1).
import Link from '@/components/QuietLink'
import type { ReactNode } from 'react'
import type { Subject } from '@/lib/subjects-rules'
import type { StudyStyle } from '@/lib/study-styles'
import { paperHref, type PublicPaper } from '@/lib/paper-path'
import { PAPERS_WORDING as PW } from '@/lib/papers-wording'
import { JOB_QUALIFICATIONS } from '@/app/jobs/listings/urlState'

type Door = { key: string; title: string; text: string; href: string; cta: string; icon: () => ReactNode }

const I = 'w-5 h-5'
const ICONS: Record<string, () => ReactNode> = {
  notes: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>,
  practice: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
  mock: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
  jobs: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>,
  freelance: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
  help: () => <svg className={I} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="1.75" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>,
}

/** The jobs list filtered to this qualification when the jobs filter knows its name; otherwise every job. */
export function qualificationJobsHref(name: string): string {
  // QF-4c: the name, else its last word when that is the only word the filter
  // offers ("US CPA" → CPA; "ACCA & CIMA" stays every job: two qualifications).
  const offered = (w: string) => (JOB_QUALIFICATIONS as readonly string[]).includes(w)
  const words = name.trim().toUpperCase().split(/\s+/).filter(Boolean)
  const last = words[words.length - 1] ?? ''
  const key = offered(words.join(' ')) ? words.join(' ') : offered(last) && words.filter(offered).length === 1 ? last : ''
  return key ? `/jobs/listings?qualifications=${encodeURIComponent(key)}` : '/jobs/listings'
}

export function qualificationDoors(row: Subject, hasNotes: boolean): Door[] {
  const q = encodeURIComponent(row.slug)
  const n = row.name
  const doors: Door[] = [
    { key: 'notes', title: 'Study notes', text: `Clear, exam-focused notes for ${n}, A–Z by topic.`, href: '#notes', cta: 'Browse the notes', icon: ICONS.notes },
    { key: 'practice', title: 'Practice questions', text: `Exam-standard questions with every answer explained, chosen for ${n}.`, href: `/practice-questions?qualification=${q}`, cta: 'Start practising', icon: ICONS.practice },
    { key: 'mock', title: 'Mock exams', text: 'Timed, full-length exams that show how ready you are.', href: `/mock-exams?qualification=${q}`, cta: 'Take a mock exam', icon: ICONS.mock },
    { key: 'jobs', title: 'Jobs', text: `Accounting and finance roles for ${n} students and members.`, href: qualificationJobsHref(n), cta: 'See jobs', icon: ICONS.jobs },
    { key: 'freelance', title: 'Freelance with us', text: 'Qualified or part-qualified? Join our network of independent professionals.', href: '/freelancing-pathways', cta: 'Join the network', icon: ICONS.freelance },
    { key: 'help', title: 'Get help', text: 'Ask for an introduction to an independent accountant or tax adviser.', href: '/get-help', cta: 'Get help', icon: ICONS.help },
  ]
  return hasNotes ? doors : doors.filter(d => d.key !== 'notes')
}

export function QualificationHome({ row, style, hasNotes, papers = [] }: { row: Subject; style: StudyStyle; hasNotes: boolean; papers?: readonly PublicPaper[] }) {
  const doors = qualificationDoors(row, hasNotes)
  // TP-3: the pathway's stages, then any stage that only the shown papers name; each stage lists its shown papers.
  const pathway = row.pathway.filter(s => s.trim() !== '')
  const stages = [...pathway, ...Array.from(new Set(papers.map(p => p.stage))).filter(s => s.trim() !== '' && !pathway.includes(s))]
  const papersOf = (stage: string) => papers.filter(p => p.stage === stage)
  const withPapers = papers.length > 0
  return (
    <section className="section bg-white" aria-labelledby="qualification-home">
      <div className="container-site">
        <div className="max-w-2xl mb-8 md:mb-10">
          <span className="eyebrow text-gold-600 mb-2 block">Start here</span>
          <h2 id="qualification-home" className="font-display text-navy-950 text-[clamp(1.625rem,3vw,2.25rem)] leading-tight" style={{ letterSpacing: '-0.01em' }}>
            Everything for <span translate="no">{row.name}</span>, in one place
          </h2>
          <p className="text-slate-600 mt-3 leading-relaxed">Free to use, no sign-up. Study, practise, test yourself, then take the next step in your career.</p>
        </div>

        <ul className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 md:gap-5">
          {doors.map(d => (
            <li key={d.key}>
              <Link href={d.href} className="group relative flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 md:p-7 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
                <span className={`absolute left-0 top-4 bottom-4 sm:top-6 sm:bottom-6 w-1 rounded-r ${style.accent}`} aria-hidden="true" />
                <span className={`inline-flex w-10 h-10 items-center justify-center rounded-xl ${style.badgeBg} ${style.badgeText}`}>{d.icon()}</span>
                <span className="font-display text-base sm:text-xl text-navy-950 mt-3 sm:mt-4 leading-snug">{d.title}</span>
                <span className="hidden sm:block text-sm text-slate-600 leading-relaxed mt-1.5 flex-1">{d.text}</span>
                <span className="mt-auto pt-3 sm:pt-5 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-navy-800 group-hover:text-navy-950">
                  {d.cta}
                  <svg className="w-4 h-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {stages.length > 0 && (
          <div className="mt-12 md:mt-14 rounded-2xl border border-slate-200 bg-slate-50 p-6 md:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
              <h3 className="font-display text-xl md:text-2xl text-navy-950">The <span translate="no">{row.name}</span> pathway</h3>
              {row.fullName && <span className="text-sm text-slate-500">{row.fullName}</span>}
            </div>
            <ol className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${withPapers ? '15rem' : '10rem'}, 1fr))` }}>
              {stages.map((s, i) => (
                <li key={`${s}-${i}`} className="relative rounded-xl bg-white border border-slate-200 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className={`w-8 h-8 shrink-0 rounded-full ${style.accent} text-white text-sm font-bold flex items-center justify-center`}>{i + 1}</span>
                    <span className="text-sm font-semibold text-navy-950 leading-snug">{s}</span>
                    {papersOf(s).length > 0 && <span className="ml-auto text-xs text-slate-500 shrink-0">{PW.pathwayPapers(papersOf(s).length)}</span>}
                  </div>
                  {papersOf(s).length > 0 && (
                    <ul className="mt-3 border-t border-slate-100 pt-2">
                      {papersOf(s).map(p => (
                        <li key={p.slug}>
                          <Link href={paperHref(p)} className="flex items-baseline gap-2 rounded py-1.5 text-sm text-navy-950 hover:text-gold-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950">
                            {p.code && <span className="w-10 shrink-0 font-mono text-xs text-slate-500">{p.code}</span>}
                            <span>{p.name}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  )
}
