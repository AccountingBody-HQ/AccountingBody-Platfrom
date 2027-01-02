// The News section's pieces (release D1b): the list, one item's text as our own clean text (OW1: no source mark and no list of sources), and its corrections. No state and no
// script: everything is made on the server.
import Link from '@/components/QuietLink'
import HtmlRenderer from '@/components/HtmlRenderer'
import { newsPath, type NewsCorrection, type NewsEntry, type NewsItem } from '@/lib/news-public'
import { plannedDay } from '@/lib/course-planned-html'
import { NEWS_WORDING as W } from '@/lib/news-wording'

const MARK = "[&>h2:first-child]:mt-0"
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
            <p className="text-sm text-slate-600 leading-relaxed mt-3">{W.signed} {W.wrong} <Link href="/contact" className="font-medium text-navy-950 underline underline-offset-2">{W.tell}</Link>.</p>
          </article>
        </>
      )}
    </div>
  )
}
