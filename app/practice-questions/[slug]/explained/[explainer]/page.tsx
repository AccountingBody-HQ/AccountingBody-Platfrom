import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getArticleBySlug, getPublicQuestionSetBySlug, getPublicQuestionsBySetId } from '@/lib/db'
import { explainerPath, getPublicExplainer, normaliseExplainerSlug } from '@/lib/explainer'
import { ownerCanonical, questionSetOwner, resolveArticlePath } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import HtmlRenderer from '@/components/HtmlRenderer'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, explainerSchema } from '@/lib/structured-data'
import { PageHeader } from '@/components/page/PageHeader'
import { siteTexts } from '@/lib/et-wording'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string; explainer: string }> }

// A question explainer (D401): one practice question explained in full. It
// takes its practice set's owner, which is its study note's owner (D396).
// Every read is cached (lib/db.ts, lib/explainer.ts); an unknown or
// unpublished explainer answers 404.
async function readPage(setSlug: string, rawSlug: string) {
  const slug = normaliseExplainerSlug(rawSlug)
  if (!slug) return null
  const set = await getPublicQuestionSetBySlug(setSlug)
  if (!set) return null
  const explainer = await getPublicExplainer(set.id, slug)
  if (!explainer) return null
  return siteTexts({ set, explainer }, (await getRequestBrand()).isEthioTax)
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, explainer: explainerSlug } = await params
  const found = await readPage(slug, explainerSlug)
  if (!found) return { title: 'Page Not Found' }
  const note = found.set.article_slug ? await getArticleBySlug(found.set.article_slug).catch(() => null) : null
  return {
    title:       `${found.explainer.title} | Practice Questions`,
    description: found.explainer.summary,
    ...ownerCanonical(questionSetOwner(note), explainerPath(slug, found.explainer.slug)),
  }
}

const LETTERS = ['A', 'B', 'C', 'D']

export default async function QuestionExplainerPage({ params }: Params) {
  const { slug, explainer: explainerSlug } = await params
  const found = await readPage(slug, explainerSlug)
  if (!found) notFound()
  const { set, explainer } = found
  const { isEthioTax } = await getRequestBrand()
  const [questions, note] = await Promise.all([
    getPublicQuestionsBySetId(set.id).then((rows) => siteTexts(rows, isEthioTax)),
    // The study note decides the home site and the "Read the study note" link;
    // a failed read (already logged) keeps accountingbody and hides the link.
    set.article_slug ? getArticleBySlug(set.article_slug).catch(() => null) : Promise.resolve(null),
  ])
  const index = questions.findIndex(q => q.id === explainer.question_id)
  if (index < 0) notFound()
  const question = questions[index]
  const options = [question.option_a, question.option_b, question.option_c, question.option_d]

  const owner = questionSetOwner(note)
  const setPath = `/practice-questions/${set.slug}`
  const pageUrl = ownerCanonical(owner, explainerPath(set.slug, explainer.slug)).openGraph.url
  const setUrl = ownerCanonical(owner, setPath).openGraph.url
  const notePath = note ? resolveArticlePath(note) : null

  return (
    <div>
      {/* Hidden labels: the explainer's title and summary only — never the question or its answer (D350 E). */}
      <StructuredData isEthioTax={isEthioTax} data={[
        explainerSchema({ name: explainer.title, description: explainer.summary, url: pageUrl, set: { name: set.title, url: setUrl }, isEthioTax }),
        breadcrumbSchema([
          { name: 'Practice Questions', url: ownerCanonical(owner, '/practice-questions').openGraph.url },
          { name: set.title, url: setUrl },
          { name: explainer.title, url: pageUrl },
        ]),
      ]} />
      {/* HERO — the PAGE STANDARD detail header (D460). */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[
          { label: 'Home', href: '/' },
          { label: 'Practice Questions', href: '/practice-questions' },
          { label: set.title, href: setPath },
          { label: `Question ${index + 1} explained` },
        ]}
        eyebrow="Question explained"
        title={explainer.title}
      />

      {/* THE QUESTION AND ITS EXPLANATION */}
      <section className='section bg-white'>
        <div className='container-site'>
          <div className='max-w-3xl'>
            <div className='rounded-2xl border border-slate-200 bg-slate-50 p-6 mb-10'>
              <p className='text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3'>The question</p>
              <p className='text-navy-950 font-semibold leading-relaxed mb-4 whitespace-pre-line'>{question.question_text}</p>
              <ul className='space-y-2'>
                {options.map((option, i) => option ? (
                  <li key={i} className={i === question.correct_index ? 'text-green-800 font-semibold' : 'text-slate-700'}>
                    <span className='mr-2'>{LETTERS[i]}.</span>{option}
                    {i === question.correct_index && <span className='ml-2 text-sm font-semibold text-green-700'>✓ correct answer</span>}
                  </li>
                ) : null)}
              </ul>
            </div>

            <HtmlRenderer html={explainer.content} />

            {/* The two buttons are always the same size, whatever their text (owner, D402). */}
            <div className='mt-12 flex flex-col sm:flex-row gap-3'>
              <Link href={setPath} className='inline-flex items-center justify-center h-11 w-full sm:w-64 px-5 rounded-full border border-navy-950 bg-navy-950 text-white text-sm font-semibold hover:bg-navy-800 transition-colors'>
                Try the practice questions
              </Link>
              {notePath && (
                <Link href={notePath} className='inline-flex items-center justify-center h-11 w-full sm:w-64 px-5 rounded-full border border-navy-950 bg-white text-navy-950 text-sm font-semibold hover:bg-slate-50 transition-colors'>
                  Read the study note
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
