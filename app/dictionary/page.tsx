// app/dictionary/page.tsx
// Accounting Body.com — Accounting Dictionary: the one home for terms (W3-4,
// D491 call A; /glossary forwards here). Front: A–Z and the subjects;
// a letter or a subject lists the site's study notes, A to Z.

import React from 'react'
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { ownerCanonical, ownerUrl, resolveArticlePath } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { PageHeader } from '@/components/page/PageHeader'
import { getRequestBrand } from '@/lib/brand-server'
import { siteTexts } from '@/lib/et-wording'
import { getCachedPublishedArticleCount } from '@/lib/db'
import { formatCountLabel } from '@/lib/job-format'
import { getStudyLists, MOCK_EXAMS_SLUG } from '@/lib/study-subjects'
import { definedTermSetSchema } from '@/lib/structured-data'
import {
  getDictionaryArticlesByLetter,
  getDictionaryArticlesByCategory,
  type DictionaryArticle,
} from '@/lib/dictionary-articles'
import { firstWords } from '@/lib/first-words'

const LETTERS = [
  '#','A','B','C','D','E','F','G','H','I','J','K','L','M',
  'N','O','P','Q','R','S','T','U','V','W','X','Y','Z',
]

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string; category?: string }>
}): Promise<Metadata> {
  const query    = firstWords(await searchParams)
  const letter   = query.letter?.toUpperCase() ?? ''
  const category = query.category ?? ''
  if (category) {
    const title = await subjectName(category)
    return {
      title: `${title} — Accounting Dictionary`,
      description: `Browse accounting terms and study notes in ${title}.`,
      // Filter/letter query params consolidate onto the base path — they
      // don't each get their own canonical.
      ...ownerCanonical('accountingbody', '/dictionary'),
    }
  }
  return {
    title: letter
      ? `Accounting Dictionary — ${letter}`
      : 'Accounting Dictionary & Glossary',
    description: letter
      ? `Browse accounting terms starting with ${letter} — definitions, study notes, and exam guides.`
      : 'Browse our complete accounting dictionary — terms explained clearly for students and professionals.',
    ...ownerCanonical('accountingbody', '/dictionary'),
  }
}

// The readable name of a subject address: its name in the subjects list, else
// the address in words with a capital each.
async function subjectName(slug: string): Promise<string> {
  const { subjects } = await getStudyLists()
  const known = subjects.find(s => s.slug === slug)
  return known ? known.name : slug.split('-').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

const CATEGORY_COLOURS = [
  'bg-navy-50 text-navy-700 border-navy-100',
  'bg-teal-50 text-teal-700 border-teal-100',
  'bg-gold-50 text-gold-700 border-gold-100',
  'bg-slate-100 text-slate-700 border-slate-200',
  'bg-blue-50 text-blue-700 border-blue-100',
  'bg-rose-50 text-rose-700 border-rose-100',
  'bg-purple-50 text-purple-700 border-purple-100',
  'bg-green-50 text-green-700 border-green-100',
]

function LetterNav({ activeLetter }: { activeLetter: string }) {
  return (
    <nav aria-label="Dictionary alphabet navigation" className="flex flex-wrap gap-1.5">
      {LETTERS.map(letter => {
        const isActive = letter === activeLetter
        return (
          <Link
            key={letter}
            href={`/dictionary?letter=${encodeURIComponent(letter)}`}
            aria-current={isActive ? 'page' : undefined}
            className={[
              'w-9 h-9 flex items-center justify-center rounded-lg text-sm font-bold transition-all duration-150',
              isActive
                ? 'bg-navy-950 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:border-navy-950 hover:text-navy-950 hover:bg-navy-50',
            ].join(' ')}
          >
            <span translate="no">{letter}</span>
          </Link>
        )
      })}
    </nav>
  )
}

function ArticleRow({ article }: { article: DictionaryArticle }) {
  return (
    <article className="group flex flex-col sm:flex-row sm:items-start gap-4 py-5 border-b border-slate-100 last:border-0">
      <div className="hidden sm:flex w-10 h-10 rounded-lg bg-navy-50 border border-navy-100 items-center justify-center shrink-0 mt-0.5">
        <span className="text-sm font-bold text-navy-700" translate="no">{article.title.charAt(0).toUpperCase()}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          {article.category_title && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">{article.category_title}</span>
          )}
        </div>
        <Link href={resolveArticlePath(article)} className="block mb-1.5">
          <h3 className="font-display text-base text-navy-950 group-hover:text-navy-600 transition-colors leading-snug">{article.title}</h3>
        </Link>
        {article.excerpt && (
          <p className="text-sm text-slate-500 leading-relaxed line-clamp-2">{article.excerpt}</p>
        )}
      </div>
      <Link
        href={resolveArticlePath(article)}
        className="shrink-0 self-start sm:self-center inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:text-gold-600 transition-colors"
      >
        Read
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
        </svg>
      </Link>
    </article>
  )
}

export default async function DictionaryPage({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string; category?: string }>
}) {
  const query          = firstWords(await searchParams)
  const rawLetter      = query.letter?.toUpperCase() ?? ''
  const activeLetter   = LETTERS.includes(rawLetter) ? rawLetter : ''
  const activeCategory = query.category ?? ''

  let articles: DictionaryArticle[] = []
  let categoryTitle = ''

  const { name: platformName, isEthioTax } = await getRequestBrand()
  if (activeCategory) {
    const { subjects } = await getStudyLists()
    const known = subjects.some(s => s.slug === activeCategory)
    articles = siteTexts(await getDictionaryArticlesByCategory(activeCategory, known), isEthioTax)
    categoryTitle = await subjectName(activeCategory)
  } else if (activeLetter) {
    articles = siteTexts(await getDictionaryArticlesByLetter(activeLetter), isEthioTax)
  }

  const prevLetter = activeLetter ? LETTERS[LETTERS.indexOf(activeLetter) - 1] : null
  const nextLetter = activeLetter ? LETTERS[LETTERS.indexOf(activeLetter) + 1] : null

  const isFiltered = activeLetter || activeCategory
  // The front only: the subjects with their live counts (the same cached
  // per-subject counts /study uses) and the site's note count.
  const front = isFiltered ? null : await getStudyLists()
  const categories = front
    ? front.subjects.filter(s => s.slug !== MOCK_EXAMS_SLUG).map(s => ({ slug: s.slug, title: s.name, count: front.subjectCounts[s.slug] ?? 0 }))
    : []
  const articleCountLabel = front ? formatCountLabel(await getCachedPublishedArticleCount('ab')) : null

  return (
    <>
      {/* Hidden label on a letter page: the heading and each term's title and excerpt as listed. */}
      {activeLetter && articles.length > 0 && (
        <StructuredData isEthioTax={isEthioTax} data={definedTermSetSchema({
          name: `Terms starting with "${activeLetter}"`,
          url: ownerUrl('accountingbody', '/dictionary'),
          terms: articles.map(a => ({ name: a.title, description: a.excerpt || undefined })),
        })} />
      )}
      {/* HERO — PageHeader hub (PAGE STANDARD, W3-4): the one home for terms. */}
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Dictionary' }]}
        eyebrow="Reference"
        title="Accounting Dictionary"
        intro="Every study note, A to Z and by subject. Pick a letter or a subject to start."
      />

      {/* Sticky A-Z nav */}
      <section className="bg-white border-b border-slate-200 py-4 sticky top-16 z-20 shadow-sm">
        <div className="container-site">
          <LetterNav activeLetter={activeLetter} />
        </div>
      </section>

      {/* Content */}
      <section className="section bg-slate-50 min-h-[60vh]">
        <div className="container-site">
          {!isFiltered ? (
            <div className="max-w-4xl">
              {categories.length > 0 && (
                <div id="subjects" className="scroll-mt-40 mb-12">
                  <h2 className="font-display text-2xl text-navy-950 mb-2">Browse by subject</h2>
                  <p className="text-slate-600 mb-6 text-base leading-relaxed">Every study note of a subject, A to Z.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map((topic, i) => (
                      <Link
                        key={topic.slug}
                        href={`/dictionary?category=${topic.slug}`}
                        className="group flex items-center gap-4 p-5 rounded-xl bg-white border border-slate-200 hover:border-navy-950 hover:shadow-md transition-all duration-200"
                      >
                        <div className={`px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${CATEGORY_COLOURS[i % CATEGORY_COLOURS.length]}`}>
                          {topic.count.toLocaleString('en-GB')}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-navy-950 text-sm group-hover:text-navy-600 transition-colors truncate">{topic.title}</h3>
                          <p className="text-xs text-slate-500 mt-0.5">study notes</p>
                        </div>
                        <svg className="w-4 h-4 text-slate-500 group-hover:text-navy-700 transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                        </svg>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              <div className="bg-navy-950 rounded-2xl p-8 md:p-10 relative overflow-hidden">
                <div
                  className="absolute inset-0 opacity-10"
                  style={{ backgroundImage: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 50%)' }}
                />
                <div className="relative z-10 flex flex-col md:flex-row md:items-center gap-8">
                  <div className="flex-1">
                    <p className="text-gold-400 text-xs font-semibold uppercase tracking-widest mb-3">
                      Why trust us?
                    </p>
                    <h2 className="font-display text-2xl text-white mb-3 leading-snug">
                      Every definition written or reviewed by a qualified accountant
                    </h2>
                    <p className="text-white/60 text-sm leading-relaxed">
                      {`The internet is full of accounting content written by people who have never sat an exam. Every term on ${platformName} is written or reviewed by a qualified accountant. We have been trusted by students since 2018.`}
                    </p>
                  </div>
                  <div className="flex flex-col gap-3 md:items-end shrink-0">
                    {articleCountLabel && (
                      <div className="flex items-center gap-3 bg-white/8 border border-white/10 rounded-xl px-4 py-3">
                        <span className="font-display text-2xl text-white">{articleCountLabel}</span>
                        <span className="text-white/70 text-xs">study articles</span>
                      </div>
                    )}
                    <div className="flex items-center gap-3 bg-white/8 border border-white/10 rounded-xl px-4 py-3">
                      <span className="font-display text-2xl text-white">Since 2018</span>
                      <span className="text-white/70 text-xs">trusted by educators</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : articles.length === 0 ? (
            <div className="max-w-xl mx-auto text-center py-16">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-6">
                <span className="font-display text-3xl text-slate-400">{activeLetter || '?'}</span>
              </div>
              <h2 className="font-display text-2xl text-navy-950 mb-3">
                No terms found{activeLetter ? ` under "${activeLetter}"` : activeCategory ? ` in "${categoryTitle}"` : ''}
              </h2>
              <p className="text-slate-500 leading-relaxed">
                We are continuously adding new content. Try another letter or{" "}
                <Link href="/dictionary#subjects" className="text-navy-700 font-semibold hover:text-gold-600 transition-colors">browse by subject</Link>.
              </p>
            </div>
          ) : (
            <div className="max-w-4xl">
              <div className="flex items-center justify-between mb-6 gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-navy-950 flex items-center justify-center shrink-0">
                    <span className="font-display text-2xl text-white">
                      {activeLetter || categoryTitle.charAt(0)}
                    </span>
                  </div>
                  <div>
                    <h2 className="font-display text-2xl text-navy-950 leading-none">
                      {activeLetter ? `Terms starting with "${activeLetter}"` : categoryTitle}
                    </h2>
                    <p className="text-sm text-slate-400 mt-0.5">
                      {articles.length} {articles.length === 1 ? 'result' : 'results'}
                    </p>
                  </div>
                </div>
                {activeLetter && (
                  <div className="hidden sm:flex items-center gap-3 shrink-0">
                    {prevLetter && (
                      <Link href={`/dictionary?letter=${encodeURIComponent(prevLetter)}`} className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-navy-950 transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
                        {prevLetter}
                      </Link>
                    )}
                    {nextLetter && (
                      <Link href={`/dictionary?letter=${encodeURIComponent(nextLetter)}`} className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-navy-950 transition-colors">
                        {nextLetter}
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
                      </Link>
                    )}
                  </div>
                )}
                {activeCategory && (
                  <Link href="/dictionary#subjects" className="text-xs font-semibold text-slate-500 hover:text-navy-950 transition-colors flex items-center gap-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
                    All subjects
                  </Link>
                )}
              </div>
              <div className="bg-white rounded-xl border border-slate-200 px-6 divide-y divide-slate-50">
                {articles.map(article => (
                  <ArticleRow key={article.id} article={article} />
                ))}
              </div>
              {activeLetter && (
                <div className="mt-10 pt-6 border-t border-slate-200">
                  <p className="text-sm text-slate-500 mb-4 font-medium">Continue browsing:</p>
                  <LetterNav activeLetter={activeLetter} />
                </div>
              )}
            </div>
          )}
        </div>
      </section>

    </>
  )
}
