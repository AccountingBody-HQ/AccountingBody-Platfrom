// lib/et-wording.ts — the one source for EthioTax-view WORDING in template text
// (BOARD #8 part 2, owner decisions D248 and D257).
//
// On the EthioTax view the brand name reads "EthioTax" and the ICAEW
// qualification reads "ETICPA", exactly as visitors have read it on
// ethiotax.com so far. Every other word stays the same.
//
// Pure and safe in client and server code. Use etWording and brandText for
// template text only (siteTexts, below, is for stored texts): never for database content, a form or filter value, a query key, a website
// address or an e-mail address (e-mail addresses stay as they are, D274).

// The pairs, applied in this order, every occurrence.
export const ET_WORDING_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['/study/icaew', '/study/eticpa'],
  ['ICAEW / ACA', 'ETICPA / CPA'],
  ['ICAEW/ACA', 'ETICPA/CPA'],
  ['ICAEW', 'ETICPA'],
  ['ACCOUNTING BODY', 'ETHIOTAX'],
  ['Accounting Body', 'EthioTax'],
  ['AccountingBody', 'EthioTax'],
  ['@accountingbody', '@ethiotax'],
  ['@AccountingBody', '@EthioTax'],
]

// A handle such as "@accountingbody" is wording; an e-mail address such as
// "info@accountingbody.com" is not, and is kept exactly as written.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g

function words(text: string): string {
  let out = text
  for (const [from, to] of ET_WORDING_PAIRS) out = out.split(from).join(to)
  return out
}

export function etWording(text: string): string {
  let out = ''
  let last = 0
  for (const m of Array.from(text.matchAll(EMAIL))) {
    const at = m.index ?? 0
    out += words(text.slice(last, at)) + m[0]
    last = at + m[0].length
  }
  return out + words(text.slice(last))
}

// The text for the request's view: unchanged on Accounting Body.
export function brandText(isEthioTax: boolean, text: string): string {
  return isEthioTax ? etWording(text) : text
}

// WK1: a text of 1,024 letters or more travels inside the page data together
// with its length in bytes. The EthioTax Worker changes our words on the way
// ("ICAEW" becomes "ETICPA"), the length is then no longer true, and the page
// ends in "Something went wrong". So a long text leaves the site with the
// Worker's own words already in it, and the Worker finds nothing to change.
// Unlike etWording, this also takes the address, as the Worker does.
const OUR_MAIL = /[A-Za-z0-9._%+-]+@accountingbody\.com/gi
export function workerWords(text: string): string {
  const mails = text.match(OUR_MAIL) ?? []
  return text.split(OUR_MAIL).map((part, i) => words(part.split('accountingbody.com').join('ethiotax.com')) + (mails[i] ?? '')).join('')
}

// Shorter than this a text is a name, a code or a key and stays as stored:
// the Worker changes it safely. Well under 1,024, since a page may add to a text.
export const LONG_TEXT = 200

/** A copy of a read value in which every long text is ready for the request's site; the same value on Accounting Body. */
export function siteTexts<T>(value: T, isEthioTax: boolean): T {
  return isEthioTax ? (deep(value) as T) : value
}

function deep(value: unknown): unknown {
  if (typeof value === 'string') return value.length < LONG_TEXT ? value : workerWords(value)
  if (Array.isArray(value)) return value.map(deep)
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, deep(inner)]))
}
