// components/NetworkTermsPage.tsx — one of the company's documents shown word for word: the two a member of the
// network accepts (A1-2; owner decision D953) and the customer's Introduction Terms (the consent release). The words come from lib/network-terms.ts, which a program writes from the
// company's own documents: nothing is added to the text here. Server component; both brands (the company
// named in clause 1.1 runs both sites). No database read, no device storage.
//
// TN-1: these are contracts, so the company's name must read the same on both sites. The EthioTax site shows the
// site's own name wherever the company's two-word name stands in one piece of text; in a contract the company's
// name must stay. `LegalText` therefore writes the second word in its own element: the reader sees the same words,
// and no single piece of text holds the pair. lib/tn-one.test.tsx pins it.
// The page's big heading and the Related link are labels, not terms: they stay plain text (owner decision).
// The name is also marked translate="no", so a browser's translation cannot alter it.
import { Fragment } from 'react'
import Link from '@/components/QuietLink'
import { NETWORK_TERMS, termsAddress, termsParts, type TermsDocument } from '@/lib/network-terms'

const NAME_FIRST = 'Accounting'
const NAME_SECOND = ' Body'

/** A document's own words, with the company's two-word name kept out of any single piece of text. */
export function LegalText({ text }: { text: string }) {
  const pieces = text.split(NAME_FIRST + NAME_SECOND)
  return (
    <>
      {pieces.map((piece, i) => (
        <Fragment key={i}>
          {i > 0 && <span translate="no">{NAME_FIRST}<span>{NAME_SECOND}</span></span>}
          {piece}
        </Fragment>
      ))}
    </>
  )
}

function Paragraph({ text }: { text: string }) {
  return (
    <p className="text-slate-600 leading-relaxed text-sm">
      {termsParts(text).map((part, i) => (part.bold ? <strong key={i} className="text-navy-950"><LegalText text={part.text} /></strong> : <LegalText key={i} text={part.text} />))}
    </p>
  )
}

const sectionId = (heading: string) => 'section-' + heading.split('.')[0]

/** A line under the version of a document that replaces one members have already accepted (Membership Terms 10.1). */
export const TERMS_REPLACES: Partial<Record<TermsDocument['slug'], string>> = {
  'membership-terms': 'This version replaces Version 1.0. For members who joined before it was published, it applies from 30 days after we give them written notice.',
  'introduction-terms': 'This version replaces Version 1.1. For members who joined before it was published, it applies from 30 days after we give them written notice.',
}

export default function NetworkTermsPage({ doc }: { doc: TermsDocument }) {
  // The members' two documents point to each other; the customer's document points to Get Help instead.
  const forMembers = NETWORK_TERMS.some(d => d.slug === doc.slug)
  const other = forMembers ? NETWORK_TERMS.find(d => d.slug !== doc.slug) : undefined
  const replaces = TERMS_REPLACES[doc.slug]
  return (
    <>
      <section className="relative overflow-hidden bg-navy-950 py-16 md:py-20">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[80%] opacity-20"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
        </div>
        <div className="container-site relative z-10">
          <span className="eyebrow text-gold-400 mb-4 block">Legal</span>
          <h1 className="font-display text-white mb-3 leading-tight">{doc.title}</h1>
          <p className="text-white/70 text-sm">Version {doc.version} · {doc.date}</p>
          {replaces && <p className="text-white/70 text-sm mt-2 max-w-2xl">{replaces}</p>}
        </div>
      </section>

      <section className="section bg-white">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-12">
            <aside className="lg:col-span-1 hidden lg:block">
              <div className="sticky top-8 bg-slate-50 rounded-xl border border-slate-200 p-5">
                <p className="text-xs font-bold text-navy-950 uppercase tracking-widest mb-4">Contents</p>
                <nav className="space-y-2">
                  {doc.sections.map(s => (
                    <a key={s.heading} href={`#${sectionId(s.heading)}`}
                      className="block text-sm text-slate-500 hover:text-navy-950 transition-colors py-0.5">
                      <LegalText text={s.heading} />
                    </a>
                  ))}
                </nav>
              </div>
            </aside>

            <div className="lg:col-span-3">
              {doc.intro.length > 0 && (
                <div className="border-l-4 border-gold-400 pl-5 mb-10 space-y-3">
                  {doc.intro.map((p, i) => <Paragraph key={i} text={p} />)}
                </div>
              )}
              <div className="space-y-10">
                {doc.sections.map(s => (
                  <div key={s.heading} id={sectionId(s.heading)} className="scroll-mt-8">
                    <h2 className="font-display text-xl text-navy-950 mb-4"><LegalText text={s.heading} /></h2>
                    <div className="space-y-3">
                      {s.paragraphs.map((p, i) => <Paragraph key={i} text={p} />)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-slate-50 border-t border-slate-200 py-8">
        <div className="container-site flex flex-wrap gap-4 text-sm text-slate-500">
          <span className="font-medium text-navy-950">Related:</span>
          {other && <Link href={termsAddress(other)} className="hover:text-navy-700 transition-colors">{other.title}</Link>}
          {forMembers
            ? <Link href="/firms-freelancers/join" className="hover:text-navy-700 transition-colors">Apply to join our network</Link>
            : <Link href="/get-help" className="hover:text-navy-700 transition-colors">Get Help</Link>}
          <Link href="/privacy-policy" className="hover:text-navy-700 transition-colors">Privacy Policy</Link>
          <Link href="/contact" className="hover:text-navy-700 transition-colors">Contact Us</Link>
        </div>
      </section>
    </>
  )
}
