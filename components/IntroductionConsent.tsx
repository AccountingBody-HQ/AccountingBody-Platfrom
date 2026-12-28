'use client'
// components/IntroductionConsent.tsx — the notice shown before every introduction, with its two confirmations
// (the consent release). Every word comes from lib/introduction-consent.ts, which a program writes from the
// company's document 4: nothing is added to the notice here. It stands directly above the send button of a
// request for an introduction, on both sites; it is not shown for the company's own services.
// The send button stays usable: a form sent without both boxes shows one sentence here and moves the focus to it;
// the sentence goes as soon as both boxes are ticked.
// No device storage; nothing is sent from here (the form sends the two values and the wording code).
import { forwardRef, useId } from 'react'
import { LegalText } from '@/components/NetworkTermsPage'
import {
  CONSENT_HEADING, CONSENT_LINK_WORDS, CONSENT_OPERATED_BY, CONSENT_POINTS, CONSENT_READ, CONSENT_SHARE,
} from '@/lib/introduction-consent'
import { CONSENT_MISSING_TEXT, CONSENT_TERMS_ADDRESS } from '@/lib/consent-rules'

const NAME = 'Accounting Body'
const ET_NAME = 'EthioTax'

type Props = {
  isEthioTax?: boolean
  read: boolean
  share: boolean
  onRead: (value: boolean) => void
  onShare: (value: boolean) => void
  /** True after the form was sent without both boxes. */
  missing: boolean
}

/**
 * On EthioTax this component writes the site's name itself. (The EthioTax site would also put it in place of the
 * other name on the way to the reader; written here, the page the server sends and the page the browser wakes up
 * with hold the same words.)
 */
const named = (text: string, isEthioTax: boolean) => (isEthioTax ? text.split(NAME).join(ET_NAME) : text)

/**
 * The first point as the document's rule for the EthioTax site asks: the site's name, followed once by who
 * operates it, with the company's name kept word for word.
 */
function FirstPoint({ text, isEthioTax }: { text: string; isEthioTax: boolean }) {
  if (!isEthioTax || !text.startsWith(NAME)) return <>{text}</>
  return <>{ET_NAME} <LegalText text={CONSENT_OPERATED_BY} />{named(text.slice(NAME.length), true)}</>
}

const IntroductionConsent = forwardRef<HTMLParagraphElement, Props>(function IntroductionConsent(
  { isEthioTax = false, read, share, onRead, onShare, missing }, missingRef,
) {
  const id = useId()
  const [beforeLink, afterLink] = named(CONSENT_READ, isEthioTax).split(CONSENT_LINK_WORDS)
  const ring = isEthioTax ? 'focus:ring-[#1A4731]' : 'focus:ring-navy-950'
  const tick = isEthioTax ? 'accent-[#1A4731]' : 'accent-navy-950'
  const strong = isEthioTax ? 'text-[#1A4731]' : 'text-navy-950'
  // The sentence is for a form sent without both boxes; once both are ticked it has done its work.
  const showMissing = missing && !(read && share)
  return (
    <div role="group" aria-labelledby={`${id}-heading`} aria-describedby={showMissing ? `${id}-points ${id}-missing` : `${id}-points`} data-consent-notice=""
      className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-left">
      <p id={`${id}-heading`} className={`mb-3 text-sm font-semibold ${strong}`}>{CONSENT_HEADING}</p>
      <ol id={`${id}-points`} className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
        {CONSENT_POINTS.map((point, i) => (
          <li key={i}>{i === 0 ? <FirstPoint text={point} isEthioTax={isEthioTax} /> : named(point, isEthioTax)}</li>
        ))}
      </ol>
      <div className="mt-4 space-y-3">
        <label htmlFor={`${id}-read`} className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input id={`${id}-read`} type="checkbox" checked={read} onChange={e => onRead(e.target.checked)}
            className={`mt-1 h-4 w-4 shrink-0 rounded border-slate-300 ${tick} focus:outline-none focus:ring-2 ${ring}`} />
          <span>
            {beforeLink}
            <a href={CONSENT_TERMS_ADDRESS} target="_blank" rel="noopener" className={`font-semibold underline ${strong}`}>
              {CONSENT_LINK_WORDS}<span className="sr-only"> (opens in a new tab)</span>
            </a>
            {afterLink}
          </span>
        </label>
        <label htmlFor={`${id}-share`} className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input id={`${id}-share`} type="checkbox" checked={share} onChange={e => onShare(e.target.checked)}
            className={`mt-1 h-4 w-4 shrink-0 rounded border-slate-300 ${tick} focus:outline-none focus:ring-2 ${ring}`} />
          <span>{named(CONSENT_SHARE, isEthioTax)}</span>
        </label>
      </div>
      {showMissing && (
        <p id={`${id}-missing`} ref={missingRef} tabIndex={-1} role="alert" className="mt-3 text-sm font-medium text-red-600">
          {CONSENT_MISSING_TEXT}
        </p>
      )}
    </div>
  )
})

export default IntroductionConsent
