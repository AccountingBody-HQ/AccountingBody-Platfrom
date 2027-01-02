// app/about/page.tsx
import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { canonicalMetadata } from '@/lib/canonical'
import { getCachedPublishedArticleCount, getCachedPublishedQuestionCount } from '@/lib/db'
import { formatCountLabel } from '@/lib/job-format'
import { getShownExamBodies } from '@/lib/study-subjects'
import { brandQualifications, joinNames, qualificationLine, type Qualification } from '@/lib/qualification-links'
import { studyStyle } from '@/lib/study-styles'
import { QualificationNames } from '@/components/study/QualificationNames'

export async function generateMetadata(): Promise<Metadata> {
  // QF-4a part 2 (D525): the names follow the admin list.
  const names = brandQualifications(false, await getShownExamBodies()).map(q => q.name)
  return {
    title: 'About Accounting Body — Our Mission, Story & Values',
    description:
      `Accounting Body is a platform for accounting education, jobs and business services. Study for ${joinNames(names)} — and ask us for an introduction to an independent accounting professional.`,
    ...(await canonicalMetadata('/about')),
  }
}

const values = [
  {
    title: 'Accuracy First',
    description:
      'Every piece of content is written or reviewed by a qualified accountant. We would rather publish nothing than publish something wrong.',
    iconBg: 'bg-teal-600',
    icon: (
      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    title: 'Always Accessible',
    description:
      'Core study notes, the full glossary, and practice questions are permanently free. Quality education should not be locked behind a paywall.',
    iconBg: 'bg-navy-950',
    icon: (
      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
      </svg>
    ),
  },
  {
    title: 'Exam Standard',
    description:
      'We track every examiner report and syllabus change. Our question banks are updated every exam sitting — not once a year.',
    iconBg: 'bg-gold-500',
    icon: (
      <svg className="w-5 h-5 text-navy-950" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
  },
  {
    title: 'People First',
    description:
      'Every decision — whether it affects a student preparing for an exam or a business asking us for help — starts with one question: does this genuinely serve them? If the answer is no, we do not do it.',
    iconBg: 'bg-slate-700',
    icon: (
      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14zm-4 6v-7.5l4-2.222" />
      </svg>
    ),
  },
]

// QF-4a part 2 (D525): the Coverage cards follow the admin list. Today's four
// keep their short line; a qualification added in admin shows its own line
// (lib/qualification-links.ts). Colours = the qualification's badge colour.
const ABOUT_DETAIL: Record<string, string> = {
  acca:  '13 papers covered',
  cima:  'Full pathway',
  aat:   'Levels 2–4',
  icaew: 'ACA pathway',
}
const aboutDetail = (q: Qualification) => ABOUT_DETAIL[q.slug] ?? qualificationLine(q)

// Columns by number of cards, so a row never ends half empty on a wide screen.
const COVERAGE_GRID: Record<number, string> = {
  1: 'grid-cols-1 sm:grid-cols-1',
  2: 'grid-cols-2 sm:grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3',
}
const coverageGrid = (n: number) => COVERAGE_GRID[n] ?? 'grid-cols-2 sm:grid-cols-4'

export default async function AboutPage() {
  // /about is Accounting Body's own page (EthioTax has its own separate
  // /about-ethiotax, linked from the footer) — no host detection needed,
  // this content is unconditionally AB-branded already. Both counts are
  // the same cache()-wrapped functions the root layout calls once per
  // request for the Footer, so calling them again here is a free,
  // deduped read, not a second database round trip.
  const [articleCount, questionCount, examBodies] = await Promise.all([
    getCachedPublishedArticleCount('ab'),
    getCachedPublishedQuestionCount(),
    getShownExamBodies(),
  ])
  const colours = new Map(examBodies.map(b => [b.slug, b.colour]))
  const qualifications = brandQualifications(false, examBodies)
  const qualificationNames = <QualificationNames names={qualifications.map(q => q.name)} />
  const articleCountLabel = formatCountLabel(articleCount)
  // Individual questions, not question sets — see getPublishedQuestionCount
  // in lib/db.ts.
  const questionCountLabel = formatCountLabel(questionCount)
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-24 md:py-32">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[80%] opacity-25"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
          <div className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage: `linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px),
                                linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`,
              backgroundSize: '60px 60px',
            }} />
          <div className="absolute bottom-0 right-0 w-1/2 h-1/2 opacity-10"
            style={{ background: 'radial-gradient(ellipse at bottom right, #C9982A 0%, transparent 60%)' }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-3xl">
            <span className="eyebrow text-gold-400 mb-5 block">About Accounting Body</span>
            <h1 className="font-display text-white mb-6 leading-[1.08]" style={{ letterSpacing: '-0.02em' }}>
              Education and business services,{' '}
              <span style={{
                background: 'linear-gradient(135deg, #C9982A 0%, #e8c050 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                built to one standard
              </span>
            </h1>
            <p className="text-white/65 text-xl leading-relaxed mb-4 max-w-2xl">
              Accounting Body is a dual-purpose platform — a world-class accounting study resource for students pursuing {qualificationNames}, and a place where businesses find an independent accounting professional, or have their payroll, Employer of Record and company set-up run by us.
            </p>
            <p className="text-white/70 text-base leading-relaxed max-w-2xl">
              Both pillars are built to the same standard: plain words, careful work, and genuine value for everyone we serve.
            </p>
          </div>
        </div>
      </section>

      {/* MISSION */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div>
              <span className="eyebrow mb-3 block">Our Mission</span>
              <h2 className="section-title mb-6">Raising the standard in accounting education and business services</h2>
              <p className="text-slate-500 text-lg leading-relaxed mb-5">
                Accounting Body was founded on a simple belief: that the quality of accounting education and business support available to students and businesses should not depend on geography, budget, or who you happen to know.
              </p>
              <p className="text-slate-500 text-lg leading-relaxed mb-5">
                On the education side, every study note and practice question is written or reviewed by a qualified accountant. On the services side, we introduce businesses to independent professionals for accounting, audit, tax and advisory work, and we deliver payroll, Employer of Record and company set-up ourselves, in-country, through our own entity.
              </p>
              <p className="text-slate-500 text-lg leading-relaxed">
                One platform. Two pillars. The same uncompromising commitment to quality across both.
              </p>
            </div>
            {/* P7 centred this (flex+justify-center) — reverted in P8:
                reviewed live, centring left dead space either side and made
                "Since 2018" wrap onto two lines. Back to the original 2x2
                grid; whitespace-nowrap on the value stops that wrap. */}
            <div className="grid grid-cols-2 gap-4">
              {[
                ...(articleCountLabel ? [{ value: articleCountLabel, label: 'Articles', sub: 'Written or reviewed by qualified accountants' }] : []),
                ...(questionCountLabel ? [{ value: questionCountLabel, label: 'Practice Questions', sub: 'MCQ, written & scenario' }] : []),
                { value: 'Since 2018', label: 'Trusted Platform',       sub: 'Helping students pass exams' },
                { value: 'Free',     label: 'To Start',                 sub: 'No credit card required' },
              ].map(stat => (
                <div key={stat.label} className="bg-slate-50 rounded-xl border border-slate-200 p-6">
                  <span className="stat-number block mb-1 whitespace-nowrap"><span translate="no">{stat.value}</span></span>
                  <span className="text-sm font-semibold text-navy-950 block">{stat.label}</span>
                  <span className="text-xs text-slate-400">{stat.sub}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* VALUES */}
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <span className="eyebrow mb-3 block">Our Values</span>
            <h2 className="section-title mb-4">What we stand for</h2>
            <p className="text-slate-500 text-lg leading-relaxed">
              Four principles that guide every decision we make — from the content we publish to the features we build.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {values.map(value => (
              <div key={value.title}
                className="bg-white rounded-xl border border-slate-200 p-7 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
                <div className={`w-11 h-11 rounded-xl ${value.iconBg} flex items-center justify-center mb-5`}>
                  {value.icon}
                </div>
                <h3 className="font-display text-xl text-navy-950 mb-3">{value.title}</h3>
                <p className="text-slate-500 leading-relaxed">{value.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* QUALIFICATIONS */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <span className="eyebrow mb-3 block">Coverage</span>
            <h2 className="section-title mb-4">{qualificationNames} — fully covered</h2>
            <p className="text-slate-500 text-lg leading-relaxed">
              We cover leading global professional accounting qualifications with
              dedicated study notes, question banks, and exam guides for each one.
            </p>
          </div>
          <div className={`grid ${coverageGrid(qualifications.length)} gap-4 mb-8`}>
            {qualifications.map(q => {
              const style = studyStyle(q.slug, colours.get(q.slug))
              return (
                <Link key={q.slug} href={`/study/${q.slug}`}
                  className="group flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
                  <span className={`h-1.5 brand-accent-bar ${style.accent}`} aria-hidden="true" />
                  <span className="p-5">
                    <span className={`font-display text-2xl block mb-1 ${style.badgeText}`} translate="no">{q.name}</span>
                    <span className="block text-xs leading-snug text-slate-600">{aboutDetail(q)}</span>
                  </span>
                </Link>
              )
            })}
          </div>
          <div className="text-center">
            <Link href="/study"
              className="inline-flex items-center gap-2 h-11 px-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors shadow-sm">
              Browse all study materials
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="section-navy section relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-white/5 blur-3xl" />
          <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-gold-500/10 blur-3xl" />
        </div>
        <div className="container-site relative z-10 text-center">
          <span className="eyebrow text-gold-400 mb-4 block">Get Started</span>
          <h2 className="font-display text-4xl text-white mb-4 leading-tight">Start studying or ask us for help</h2>
          <p className="text-white/65 text-lg mb-8 max-w-xl mx-auto leading-relaxed">
            Whether you are preparing for a professional accounting exam or need help for your business — Accounting Body is built for both.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center sm:items-stretch">
            <Link href="/study"
              className="inline-flex items-center justify-center gap-2 h-12 px-7 rounded-lg text-base font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors shadow-gold">
              Start studying free
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
            <Link href="/get-help"
              className="inline-flex items-center justify-center gap-2 h-12 px-7 rounded-lg text-base font-medium text-white border border-white/25 hover:bg-white/10 transition-all">
              See how we can help
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
