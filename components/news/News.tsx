// The News section's pieces (release D1b): the list, one item's text with its sources, and its corrections. No state and no
// script: everything is made on the server.
import Link from 'next/link'
import HtmlRenderer from '@/components/HtmlRenderer'
import { newsPath, type NewsCorrection, type NewsEntry, type NewsItem } from '@/lib/news-public'
import { plannedDay, sourceNumber } from '@/lib/course-planned-html'
import { NEWS_WORDING as W } from '@/lib/news-wording'

const MARK = "[&>h2:first-child]:mt-0 [&_.lesson-mark]:ml-0.5 [&_.lesson-mark]:text-[0.7em] [&_.lesson-mark]:leading-none [&_.lesson-mark+.lesson-mark]:before:content-[',_'] [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto"
const CARD = 'bg-white border border-slate-200 rounded-2xl shadow-sm'

/** `under`: the list stands under a heading of its own, so its titles are one level lower. */
export function NewsList({ items, under = false }: { items: readonly NewsEntry[]; under?: boolean }) {
  const Title = under ? 'h3' : 'h2'
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {items.map(n => (
        <li key={n.slug} className={`${CARD} p-6 flex flex-col`}>
          <p className="text-xs font-semibold text-gold-700">{W.kind[n.kind]} · <time dateTime={n.publishedOn}>{plannedDay(n.publishedOn)}</time></p>
          <Title className="font-display text-xl text-navy-950 leading-snug mt-2">
            <Link href={newsPath(n.slug)} className="hover:underline underline-offset-4">{n.title}</Link>
          </Title>
          <p className="text-sm text-slate-700 leading-relaxed mt-2">{n.summary}</p>
        </li>
      ))}
    </ul>
  )
}

export function Corrections({ items }: { items: readonly NewsCorrection[] }) {
  return (
    <ul className="space-y-2 text-sm text-slate-700">
      {items.map((c, i) => <li key={i}>{plannedDay(c.on) && <strong className="font-semibold text-navy-950">{plannedDay(c.on)}: </strong>}{c.text}</li>)}
    </ul>
  )
}

export function NewsBody({ item }: { item: NewsItem }) {
  // The last entry of a withdrawn item is the reason; the ones before it are corrections of the text it had.
  const reasons = item.withdrawn ? item.corrections.slice(-1) : [], corrections = item.withdrawn ? item.corrections.slice(0, -1) : item.corrections
  return (
    <div className="space-y-6 min-w-0">
      {item.withdrawn && (
        <section aria-labelledby="withdrawn" className="rounded-2xl border border-gold-300 bg-gold-50 p-5 sm:p-6">
          <h2 id="withdrawn" className="font-display text-lg text-navy-950 mb-2">{W.withdrawn}</h2>
          <p className="text-sm text-slate-700 mb-2">{W.withdrawnHelp}</p>
          <Corrections items={reasons} />
        </section>
      )}
      {corrections.length > 0 && (
        <section aria-labelledby="corrections" className="rounded-2xl border border-gold-300 bg-gold-50 p-5 sm:p-6">
          <h2 id="corrections" className="font-display text-lg text-navy-950 mb-2">{W.correctionsTitle}</h2>
          <Corrections items={corrections} />
        </section>
      )}
      {!item.withdrawn && (
        <>
          <article className={`${CARD} px-5 py-6 sm:px-8 sm:py-8`}>
            <HtmlRenderer html={item.html} className={MARK} />
            <p className="text-sm text-slate-600 leading-relaxed mt-8 pt-5 border-t border-slate-200">{W.closing}{item.interest && <> {W.interest(item.interest)}</>}</p>
          </article>
          <section aria-labelledby="news-sources" className={`${CARD} px-5 py-6 sm:px-8`}>
            <h2 id="news-sources" className="font-display text-lg text-navy-950 mb-1">{W.sourcesTitle}</h2>
            <p className="text-sm text-slate-600 mb-4">{W.sourcesHelp}</p>
            <ol className="space-y-3">
              {item.sources.map(s => (
                <li key={s.mark} id={`source-${sourceNumber(s.mark)}`} className="flex gap-3 text-sm text-slate-700 scroll-mt-40 rounded-lg target:bg-gold-50">
                  <span className="shrink-0 w-6 text-right font-semibold text-navy-950">{sourceNumber(s.mark)}.</span>
                  <span className="min-w-0 break-words">
                    {s.address.startsWith('https://')
                      ? <a href={s.address} target="_blank" rel="noopener noreferrer" className="font-medium text-navy-950 underline underline-offset-2 hover:no-underline">{s.title}<span className="sr-only"> (opens in a new tab)</span></a>
                      : <span className="font-medium text-navy-950">{s.title}</span>}
                    <span className="block text-slate-600">{[s.official ? W.official : W.press, W.source(s.publisher, plannedDay(s.readOn))].filter(Boolean).join(' · ')}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-sm text-slate-600 mt-5">{W.signed} {W.wrong} <Link href="/contact" className="font-medium text-navy-950 underline underline-offset-2">{W.tell}</Link>.</p>
          </section>
        </>
      )}
    </div>
  )
}
