import Link from 'next/link'
import { cache } from 'react'
import ScrollToTop from '@/components/ScrollToTop'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getArticlesByCategory } from '@/lib/db'
import { findSubject, isBuiltInSubject } from '@/lib/study-subjects'
import { studyStyle } from '@/lib/study-styles'
import type { Subject } from '@/lib/subjects-rules'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical } from '@/lib/canonical'
import { OTHER_KEY, groupAlphabetically, pickLetter, letterHref } from '@/lib/study-letter'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'
import { QualificationHome } from '@/components/study/QualificationHome'
import { notesOfShownPapers, papersOfQualification } from '@/lib/papers'
import { REGION_WORDING } from '@/lib/article-regions'

// One read per request, shared by generateMetadata and the page: the
// address's row in the subjects list, then its notes. A qualification's notes
// are those of its shown papers (by topic, D625); a qualification with no shown
// paper, or whose papers cannot be read, keeps its exam_body list; a subject's
// notes are read by its category.
const readCategory = cache(async (category: string) => {
  const row = await findSubject(category)
  const byPapers = row?.kind === 'exam-body' ? await notesOfShownPapers(await papersOfQualification(row.slug)) : null
  const articles = byPapers ?? await getArticlesByCategory(category, row ? row.kind === 'exam-body' : undefined)
  return { row, articles }
})

type LetterSearchParams = { letter?: string | string[] }

// Name and description from the subjects list (S-1b, D442); colours from
// lib/study-styles.ts. An address that is not in the list (an old or unknown
// category with published notes) keeps the name made from its address.
function getCategoryDisplay(slug: string, row: Subject | null) {
  const style = studyStyle(slug, row?.kind === 'exam-body' ? row.colour : undefined)
  if (row) return { name: row.name, description: row.description, ...style }
  return {
    name: slug.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    description: `Study notes and articles on ${slug.replace(/-/g, ' ')}.`,
    ...style,
  }
}

// Today's 15 rows keep their page with no published note ("Articles coming
// soon"); a row added in the admin screen, like any other address, has a page
// only once it has a published note (D443).
function isKnownCategory(slug: string): boolean {
  return isBuiltInSubject(slug)
}

// The row of letters, shown above the list and again below it (S-1b).
// Each letter is its own address (?letter=X), so the link also names the top of the
// list (#notes on a qualification, #letters on a subject); the browser opens the
// chosen letter there instead of at the top of the page (ET-H2).
function LetterBar({ keys, letters, chosen, category, defaultKey, anchor }: { keys: string[]; letters: string[]; chosen: string; category: string; defaultKey: string; anchor: string }) {
  return (
    <div className="container-site py-3">
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-xs font-semibold text-slate-500 mr-2 shrink-0">Jump to:</span>
        {keys.map(l => {
          const base = 'w-7 h-7 rounded flex items-center justify-center text-xs font-bold transition-colors'
          if (!letters.includes(l)) {
            return (
              <span key={l} aria-disabled="true" className={[base, 'text-slate-500 cursor-default'].join(' ')} translate='no'>
                {l}
              </span>
            )
          }
          const isChosen = l === chosen
          return (
            <Link key={l} href={`${letterHref(category, l, defaultKey)}#${anchor}`} aria-current={isChosen ? 'page' : undefined}
              className={[base, isChosen ? 'bg-navy-950 text-white' : 'bg-navy-50 text-navy-700 hover:bg-navy-950 hover:text-white cursor-pointer'].join(' ')} translate='no'>
              {l}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

// ETICPA hubs are EthioTax only (owner decision D318): on Accounting Body an
// address starting with "eticpa" has no page here. /study/eticpa is its own
// route. The brand is read for those addresses only.
async function isHiddenEticpaHub(category: string): Promise<boolean> {
  return category.toLowerCase().startsWith('eticpa') && !(await getRequestBrand()).isEthioTax
}

export const dynamicParams = true

export async function generateStaticParams() {
  const known = ['acca', 'cima', 'aat', 'icaew']
  return known.map(category => ({ category }))
}

export async function generateMetadata({ params, searchParams }: { params: Promise<{ category: string }>; searchParams?: Promise<LetterSearchParams> }): Promise<Metadata> {
  const { category } = await params
  if (await isHiddenEticpaHub(category)) notFound()
  const query      = await searchParams
  const { row, articles } = await readCategory(category)
  const meta       = getCategoryDisplay(category, row)
  if (articles.length === 0 && !isKnownCategory(category)) notFound()
  const available  = groupAlphabetically(articles).map(g => g.letter)
  const defaultKey = available[0] ?? ''
  const chosen     = pickLetter(query?.letter, available)
  const path       = articles.length > 0 ? letterHref(category, chosen, defaultKey) : `/study/${category}`
  return {
    title: `${meta.name} Study Notes`,
    description: meta.description,
    ...ownerCanonical('accountingbody', path),
  }
}

export default async function CategoryPage({ params, searchParams }: { params: Promise<{ category: string }>; searchParams?: Promise<LetterSearchParams> }) {
  const { category } = await params
  if (await isHiddenEticpaHub(category)) notFound()
  const query        = await searchParams
  const { row, articles } = await readCategory(category)
  const meta         = getCategoryDisplay(category, row)
  if (articles.length === 0 && !isKnownCategory(category)) notFound()
  const groups       = groupAlphabetically(articles)
  const letters      = groups.map(g => g.letter)
  const defaultKey   = letters[0] ?? ''
  const chosen       = pickLetter(query?.letter, letters)
  const shownGroups  = groups.filter(g => g.letter === chosen)
  const listAnchor   = row?.kind === 'exam-body' ? 'notes' : 'letters'
  const barKeys      = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat(letters.includes(OTHER_KEY) ? [OTHER_KEY] : [])

  return (
    <div>
      {/* Detail header (PAGE STANDARD, W3-1): the count moves into the facts row. The
          band colour comes from CSS, so the page still reads the brand only for ETICPA addresses. */}
      <PageHeader
        kind="detail"
        brandFromCss
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Study', href: '/study' }, { label: meta.name }]}
        eyebrow={row?.kind === 'exam-body' ? (row.market ? `Qualification · ${REGION_WORDING.names[row.market]}` : 'Qualification') : 'Subject'}
        title={row?.kind === 'exam-body' ? meta.name : `${meta.name} Study Notes`}
        intro={meta.description}
        facts={articles.length > 0 ? [`${articles.length.toLocaleString('en-GB')} ${articles.length === 1 ? 'study note' : 'study notes'}`, 'A–Z by title', 'Free, no sign-up'] : ['Free, no sign-up']}
      />

      {row?.kind === 'exam-body' && <QualificationHome row={row} style={meta} hasNotes={articles.length > 0} papers={await papersOfQualification(row.slug)} />}
      {row?.kind === 'exam-body' && articles.length > 0 && (
        <div id="notes" className="scroll-mt-16 bg-slate-50 border-t border-slate-200">
          <div className="container-site pt-10 md:pt-12 pb-4">
            <h2 className="font-display text-navy-950 text-2xl md:text-3xl"><span translate="no">{meta.name}</span> study notes, A–Z</h2>
          </div>
        </div>
      )}

      {/* The letters, at the top (pinned under the site's fixed header while the
          list scrolls; it used to pin at the very top, behind that header) and,
          since S-1b, again after the list so the next letter needs no scrolling back. */}
      {letters.length > 0 && (
        <nav id="letters" aria-label="Letters, top" className="scroll-mt-16 sticky top-16 z-20 bg-white border-b border-slate-200 shadow-sm">
          <LetterBar keys={barKeys} letters={letters} chosen={chosen} category={category} defaultKey={defaultKey} anchor={listAnchor} />
        </nav>
      )}

      <section className="section bg-slate-50">
        <div className="container-site">
          {articles.length === 0 ? (
            <div className="max-w-3xl mx-auto">
              <EmptyState
                icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="1.75" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>}
                title="Study notes coming soon"
                text={`We are publishing study notes for ${meta.name} shortly. Meanwhile, everything below is free and open now.`}
                action={{ label: 'Back to Study', href: '/study' }}
                linksLabel="Also useful"
                links={[
                  { label: 'Practice Questions', href: '/practice-questions' },
                  // /mock-exams forwards to /study/mock-exams on EthioTax, so this page needs no brand read.
                  { label: 'Mock Exams', href: '/mock-exams' },
                  { label: 'Free Courses', href: '/free-courses' },
                  { label: 'Accounting Dictionary', href: '/dictionary' },
                ]}
              />
            </div>
          ) : (
            <div className="space-y-12">
              {shownGroups.map(({ letter, articles: groupArticles }) => (
                <div key={letter} id={`letter-${letter}`} className="scroll-mt-16">
                  <div className="flex items-center gap-4 mb-6">
                    <div className="w-11 h-11 rounded-xl bg-navy-950 flex items-center justify-center shrink-0">
                      <span className="font-display text-xl text-white font-bold" translate="no">{letter}</span>
                    </div>
                    <div className="h-px flex-1 bg-slate-200" />
                    <span className="text-xs text-slate-500 font-medium shrink-0">{groupArticles.length} {groupArticles.length === 1 ? 'study note' : 'study notes'}</span>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                    {groupArticles.map(article => {
                      const href = `/study/${category}/${article.slug}`
                      const formattedDate = article.published_at
                        ? new Date(article.published_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
                        : null
                      return (
                        <div key={article.id} className="group flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50 transition-colors">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${meta.accent}`} />
                            <div className="min-w-0">
                              <Link href={href}><h2 className="text-sm font-semibold text-navy-950 leading-snug group-hover:text-navy-700 transition-colors">{article.title}</h2></Link>
                              {article.excerpt && <p className="text-xs text-slate-500 mt-0.5 line-clamp-1 leading-relaxed">{/* One line is shown; a text of 1,024 letters or more would travel with its length (lib/et-wording.ts). */ article.excerpt.slice(0, 400)}</p>}
                            </div>
                          </div>
                          <div className="flex items-center gap-4 shrink-0 text-xs text-slate-500">
                            {article.read_time && <span className="hidden sm:block">{article.read_time} min</span>}
                            {formattedDate && <span className="hidden">{formattedDate}</span>}
                            <svg className="w-4 h-4 text-slate-500 group-hover:text-navy-400 group-hover:translate-x-0.5 transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      {letters.length > 0 && (
        <nav aria-label="Letters" className="bg-white border-t border-slate-200">
          <LetterBar keys={barKeys} letters={letters} chosen={chosen} category={category} defaultKey={defaultKey} anchor={listAnchor} />
        </nav>
      )}
      <ScrollToTop />
    </div>
  )
}
