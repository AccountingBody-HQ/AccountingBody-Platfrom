import Link from 'next/link'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { subjectIcon } from '@/components/study/subject-icons'
import { getStudyLists, MOCK_EXAMS_SLUG } from '@/lib/study-subjects'
import { hubExamBodyText, studyStyle } from '@/lib/study-styles'
import { getOpenEticpaModuleCount, getOpenMockExamSubjects } from '@/lib/mock-exam-subjects'
import { JobsRecruitmentSection } from '@/components/JobsRecruitmentSection'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { brandText } from '@/lib/et-wording'

export const revalidate = 3600

export async function generateMetadata(): Promise<Metadata> {
  const { isEthioTax } = await getRequestBrand()
  return {
    title: 'Study Notes',
    description: brandText(isEthioTax, 'Comprehensive study notes for ACCA, CIMA, AAT, and ICAEW — the four leading professional accounting qualifications.'),
    ...ownerCanonical('accountingbody', '/study'),
  }
}

export default async function StudyPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const eticpaCard = {
    code: 'ETICPA', slug: 'eticpa',
    description: "Ethiopia's national accountancy body — CPA and ATQ qualifications for finance professionals.",
    accent: 'bg-[#1A4731]', badgeBg: 'bg-[#f0f7f4]', badgeText: 'text-[#1A4731]',
    highlights: ['CPA Professional', 'ATQ Foundation', 'ATQ Advanced', 'Ethiopian Taxation'],
  }
  // The Mock Exams card counts the open mock exams: AB subjects, or ETICPA
  // modules on EthioTax (lib/mock-exam-subjects.ts).
  const [lists, openMockExamCount] = await Promise.all([
    getStudyLists(),
    isEthioTax ? getOpenEticpaModuleCount() : getOpenMockExamSubjects().then(s => s.length),
  ])
  const categoryCounts = lists.subjectCounts
  // Cards from the subjects list (S-1b): names from the list; today's four keep
  // their own card text and colours (lib/study-styles.ts).
  const examBodies = lists.examBodies.map(b => ({ code: b.name, slug: b.slug, ...hubExamBodyText(b.slug, b.description), ...studyStyle(b.slug) }))
  const activeExamBodies = isEthioTax
    ? [eticpaCard, ...examBodies.filter(b => b.slug !== 'icaew')]
    : examBodies
  const subjectAreas = lists.subjects.map(s => ({ name: s.name, slug: s.slug, description: s.description, icon: subjectIcon(s.slug) }))

  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-20 md:py-28">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-25"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
          <div className="absolute inset-0 opacity-[0.04]"
            style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-3xl">
            <nav className="flex items-center gap-2 text-white/70 text-sm mb-8">
              <Link href="/" className="text-white/70 hover:text-white transition-colors">Home</Link>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              <span className="text-white/70">Study</span>
            </nav>
            <span className="eyebrow text-gold-400 mb-4 block">Study Notes</span>
            <h1 className="font-display text-white mb-6 leading-[1.08]" style={{ letterSpacing: '-0.025em' }}>
              Everything you need to
              <br />
              <span style={{ background: 'linear-gradient(135deg, #C9982A 0%, #e8c050 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
                pass your exams.
              </span>
            </h1>
            <p className="text-white/65 text-xl leading-relaxed max-w-2xl">
              {isEthioTax ? <><span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ETICPA</span> and <span translate="no">AAT</span> study notes, worked examples, and exam technique guides.</> : <><span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ICAEW</span> and <span translate="no">AAT</span> study notes, worked examples, and exam technique guides.</>}
            </p>
          </div>
        </div>
      </section>

      {/* QUALIFICATIONS */}
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <span className="eyebrow mb-3 block">Qualifications</span>
            <h2 className="section-title mb-4">Choose your qualification</h2>
            <p className="text-slate-500 text-lg leading-relaxed">Select your qualification to browse all study notes for that pathway.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {activeExamBodies.map((body) => {
              return (
                <Link key={body.slug} href={`/study/${body.slug}`}
                  className="group flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-200">
                  <div className={`h-1.5 brand-accent-bar ${body.accent}`} />
                  <div className="p-6 flex flex-col flex-1">
                    <div className="flex items-start justify-between mb-4">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${body.badgeBg} ${body.badgeText}`} translate="no">{body.code}</span>
                    </div>
                    <p className="text-xs text-slate-500 mb-4 leading-relaxed flex-1">{body.description}</p>
                    <ul className="space-y-1.5 mb-5">
                      {body.highlights.map(h => (
                        <li key={h} className="flex items-center gap-2 text-xs text-slate-600">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${body.accent}`} />
                          {h}
                        </li>
                      ))}
                    </ul>
                    <span className={`flex items-center gap-1.5 text-xs font-semibold ${body.badgeText} group-hover:gap-2.5 transition-all`}>
                      <span translate="no">Browse {body.code} notes</span>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* BROWSE BY SUBJECT */}
      <section className="section bg-white border-t border-slate-100">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <span className="eyebrow mb-3 block">Browse by Subject</span>
            <h2 className="section-title mb-4">Or explore by topic</h2>
            <p className="text-slate-500 text-lg leading-relaxed">
              {isEthioTax ? <><span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ETICPA</span> and <span translate="no">AAT</span> — find what you need by topic.</> : <><span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ICAEW</span> and <span translate="no">AAT</span> — find what you need by topic.</>}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {subjectAreas.map(area => {
              const isMockExams = area.slug === MOCK_EXAMS_SLUG
              const href = isMockExams ? (isEthioTax ? '/study/mock-exams' : '/mock-exams') : `/study/${area.slug}`
              const count = isMockExams
                ? openMockExamCount.toLocaleString()
                : (categoryCounts[area.slug] ?? 0).toLocaleString()
              const browseLabel = isMockExams ? 'Start a mock exam' : 'Browse notes'
              return (
                <Link key={area.slug} href={href}
                  className="group flex items-start gap-5 p-6 rounded-xl border border-slate-200 bg-white hover:border-gold-400 hover:shadow-lg transition-all duration-200">
                  <div className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0 group-hover:bg-gold-50 group-hover:border-gold-200 transition-all">
                    {area.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className="font-display text-base text-navy-950 group-hover:text-navy-700 transition-colors leading-snug">{area.name}</h3>
                      <span className="text-xs font-semibold text-gold-600 bg-gold-50 px-2 py-0.5 rounded-full shrink-0 mt-0.5">{count}</span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">{area.description}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-navy-950 group-hover:text-gold-600 group-hover:gap-2 transition-all">
                      {browseLabel}
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                    </span>
                  </div>
                </Link>
              )
            })}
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
          <span className="eyebrow text-gold-400 mb-4 block">Practice Questions</span>
          <h2 className="font-display text-4xl text-white mb-4 leading-tight">Ready to test your knowledge?</h2>
          <p className="text-white/65 text-lg mb-8 max-w-xl mx-auto leading-relaxed">
            {isEthioTax ? <>Thousands of exam-standard practice questions for <span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ETICPA</span> and <span translate="no">AAT</span>.</> : <>Thousands of exam-standard practice questions for <span translate="no">ACCA</span>, <span translate="no">CIMA</span>, <span translate="no">ICAEW</span> and <span translate="no">AAT</span>.</>}
          </p>
          <Link href="/practice-questions"
            className="inline-flex items-center gap-2 h-13 px-7 rounded-lg text-base font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors shadow-gold">
            Browse practice questions
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
          </Link>
        </div>
      </section>

      <JobsRecruitmentSection isEthioTax={isEthioTax} />
    </div>
  )
}