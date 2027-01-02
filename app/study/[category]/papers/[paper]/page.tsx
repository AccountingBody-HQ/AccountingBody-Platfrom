// TP-3 (D602, D603, D621): one exam paper's page — its topics, the study notes
// of each topic and the practice sets, all found from the paper's topic list
// (lib/papers.ts). Hidden papers and unknown addresses answer 404. The
// canonical address is Accounting Body's (both sites show the page).
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page/PageHeader'
import { ownerCanonical } from '@/lib/canonical'
import { resolveArticlePath } from '@/lib/article-path'
import { findSubject } from '@/lib/study-subjects'
import { getPaperItems, getShownPapers, notesByTopic, paperHref, type PublicPaper } from '@/lib/papers'
import { mustKnowSubjects } from '@/lib/subjects'
import { PAPERS_WORDING as W } from '@/lib/papers-wording'

export const dynamicParams = true

async function findPaper(category: string, short: string): Promise<{ paper: PublicPaper; qualification: string } | null> {
  const row = await findSubject(category)
  if (!row || row.kind !== 'exam-body' || !row.shown) return null
  const paper = (await getShownPapers()).find(p => p.qualificationSlug === row.slug && p.short === short)
  return paper ? { paper, qualification: row.name } : null
}

export async function generateMetadata({ params }: { params: Promise<{ category: string; paper: string }> }): Promise<Metadata> {
  const { category, paper: short } = await params
  const found = await findPaper(category, short)
  if (!found) { await mustKnowSubjects(); notFound() }
  const { paper, qualification } = found
  return {
    title: W.seo.title(qualification, paper.code, paper.name),
    description: W.seo.description(qualification, paper.name),
    ...ownerCanonical('accountingbody', paperHref(paper)),
  }
}

export default async function PaperPage({ params }: { params: Promise<{ category: string; paper: string }> }) {
  const { category, paper: short } = await params
  const found = await findPaper(category, short)
  if (!found) { await mustKnowSubjects(); notFound() }
  const { paper, qualification } = found
  const { notes, sets } = await getPaperItems(paper)
  const groups = notesByTopic(paper, notes)
  const shownNotes = groups.reduce((n, g) => n + g.notes.length, 0)
  const home = `/study/${paper.qualificationSlug}`

  return (
    <div>
      <PageHeader
        kind="detail"
        brandFromCss
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Study', href: '/study' }, { label: qualification, href: home }, { label: paper.code || paper.name }]}
        eyebrow={W.eyebrow(qualification)}
        title={W.title(paper.code, paper.name)}
        intro={W.intro(qualification, paper.stage)}
        facts={[W.facts.notes(shownNotes), W.facts.sets(sets.length), W.facts.free]}
      />

      {groups.length > 0 && (
        <nav aria-labelledby="paper-topics" className="bg-white border-b border-slate-200">
          <div className="container-site py-8">
            <h2 id="paper-topics" className="font-display text-navy-950 text-2xl">{W.topicsHeading}</h2>
            <p className="text-sm text-slate-600 mt-1 mb-4">{W.topicsHelp}</p>
            <ul className="flex flex-wrap gap-2">
              {groups.map(g => (
                <li key={g.slug}>
                  <a href={`#topic-${g.slug}`} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm text-navy-950 hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
                    {g.name}<span className="text-xs text-slate-500">{g.notes.length}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      )}

      <section className="section bg-slate-50">
        <div className="container-site">
          {groups.length === 0 ? (
            <p className="max-w-2xl text-slate-700">{W.noNotes}</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {groups.map(g => (
                <section key={g.slug} id={`topic-${g.slug}`} aria-labelledby={`h-${g.slug}`} className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5 md:p-6 shadow-sm">
                  <div className="flex items-baseline justify-between gap-3 mb-3">
                    <h3 id={`h-${g.slug}`} className="font-display text-xl text-navy-950">{g.name}</h3>
                    <span className="text-xs text-slate-500 shrink-0">{W.notesCount(g.notes.length)}</span>
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {g.notes.map(n => (
                      <li key={n.slug}>
                        <Link href={resolveArticlePath(n)} className="block py-2 text-sm text-navy-950 hover:text-gold-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 rounded">{n.title}</Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          <section id="practice" aria-labelledby="h-practice" className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 md:p-6 shadow-sm">
            <h2 id="h-practice" className="font-display text-2xl text-navy-950">{W.practiceHeading}</h2>
            <p className="text-sm text-slate-600 mt-1 mb-4">{sets.length > 0 ? W.practiceHelp : W.noPractice}</p>
            {sets.length > 0 && (
              <ul className="grid gap-x-6 md:grid-cols-2 divide-y divide-slate-100 md:divide-y-0">
                {sets.map(s => (
                  <li key={s.slug}>
                    <Link href={`/practice-questions/${s.slug}`} className="block py-2 text-sm text-navy-950 hover:text-gold-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 rounded">{s.title}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={home} className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">{W.backTo(qualification)}</Link>
            <Link href={`/mock-exams?qualification=${encodeURIComponent(paper.qualificationSlug)}`} className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">{W.mockLink}</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
