// What an employer writes as words in the job form ("London, UK", "£40,000 – £50,000 per annum"), read into the fields
// the filters of the job list compare (JF-3). Without them an employer's job disappears as soon as a visitor chooses a
// country or a salary. Only what is said beyond doubt is read; anything else stays empty, as before. Pure.
import { COUNTRY_KEYS } from '@/lib/ingestion/countries'

const CURRENCIES: readonly (readonly [RegExp, string])[] = [
  [/^(?:£|GBP)$/i, 'GBP'], [/^(?:€|EUR)$/i, 'EUR'], [/^(?:US\$|USD|\$)$/i, 'USD'], [/^(?:ETB|Birr)$/i, 'ETB'],
  [/^(?:AU\$|A\$|AUD)$/i, 'AUD'], [/^(?:CA\$|C\$|CAD)$/i, 'CAD'], [/^(?:NZ\$|NZD)$/i, 'NZD'], [/^(?:S\$|SGD)$/i, 'SGD'],
  [/^AED$/i, 'AED'], [/^KES$/i, 'KES'], [/^NGN$/i, 'NGN'], [/^ZAR$/i, 'ZAR'], [/^INR$/i, 'INR'],
]
const MARK = '(£|€|(?:US|AU|CA|NZ|A|C|S)?\\$|GBP|EUR|USD|ETB|Birr|AUD|CAD|NZD|SGD|AED|KES|NGN|ZAR|INR)?'
const SUM = '(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.0{1,2})?\\s*(k)?'
const YEAR = '(?:\\s*(?:p\\.?\\s?a\\.?|per annum|per year|a year|/\\s?year|yearly|annually|annual|gross per annum))?'
const WHOLE = new RegExp(`^${MARK}\\s*${SUM}\\s*${MARK}(?:\\s*(?:-|–|—|to)\\s*${MARK}\\s*${SUM}\\s*${MARK})?${YEAR}$`, 'i')

// A yearly salary: one sum or one range, in ONE named currency, with nothing else beside it. A month's, a day's or an
// hour's pay, a bonus, "up to", or a sum too small to be a year's pay in pounds, euros or dollars is not read.
// Without the year being said, only a sum that nobody is paid for a month is read as a year's pay (PA5).
const UNSAID_LEAST = 15_000
const YEARLY_LEAST: Readonly<Record<string, number>> = { GBP: 5000, EUR: 5000, USD: 5000, AUD: 5000, CAD: 5000, NZD: 5000, SGD: 5000 }
const YEAR_SAID = new RegExp(YEAR.slice(0, -1) + '$', 'i')

export interface EmployerSalary { salary_min: number; salary_max: number; salary_currency: string }

/** The dollar of a place: a bare "$" beside another country's place is that country's own dollar, or not read at all (PA5). */
const DOLLAR_OF: Readonly<Record<string, string>> = { 'United States': 'USD', Worldwide: 'USD', Australia: 'AUD', Canada: 'CAD', 'New Zealand': 'NZD', Singapore: 'SGD' }

/** `country`: where the job is, as `employerCountry` reads it; '' when no country could be read. */
export function employerSalary(text: string | null | undefined, country: string | null = null): EmployerSalary | null {
  const said = (text ?? '').trim().replace(/\s+/g, ' ')
  const m = WHOLE.exec(said)
  if (!m) return null
  const marks = [m[1], m[4], m[5], m[8]].filter(Boolean).map(x => CURRENCIES.find(([re]) => re.test(x))?.[1])
  let currency = marks[0]
  if (!currency || marks.some(x => x !== currency)) return null
  if (currency === 'USD' && country !== null && ![m[1], m[4], m[5], m[8]].some(x => /^US/i.test(x ?? ''))) {
    const own = DOLLAR_OF[country]
    if (!own) return null
    currency = own
  }
  const thousands = Boolean(m[3] || m[7])
  // "£40-50k": the k of the second sum speaks for both.
  const sum = (digits: string, k: string | undefined) => Number(digits.replace(/,/g, '')) * (k || (thousands && Number(digits.replace(/,/g, '')) < 1000) ? 1000 : 1)
  const low = sum(m[2], m[3])
  const high = m[6] ? sum(m[6], m[7]) : low
  // Elsewhere pay is often told by the month: the year must be said.
  const least = YEARLY_LEAST[currency]
  if (least === undefined && !YEAR_SAID.test(said)) return null
  if (low < (least ?? 1) || (least !== undefined && low < UNSAID_LEAST && !YEAR_SAID.test(said)) || high < low || high > 10_000_000 * (least === undefined ? 10 : 1)) return null
  return { salary_min: low, salary_max: high, salary_currency: currency }
}

/** The place of a job that is done from anywhere: "Remote", with the country behind it when only people there can apply. */
export const remotePlace = (typed: string): string => {
  const where = typed.trim().replace(/^remote\b[\s,–-]*/i, '').trim()
  return where === '' ? 'Remote' : `Remote, ${where}`
}

/** The countries a place names, in its order: "London, UK / Dublin, Ireland" names two. */
export function countriesNamed(place: string | null | undefined): string[] {
  const parts = (place ?? '').split(/[,/;&|()]|\band\b|\bor\b/i).map(p => p.trim().toLowerCase()).filter(Boolean)
  return Array.from(new Set(parts.flatMap(p => (Object.prototype.hasOwnProperty.call(COUNTRY_KEYS, p) ? [COUNTRY_KEYS[p]] : []))))
}

/** The country of an employer's job: the last part of the place when it is a country's name, "Worldwide" for a remote job that names none. */
export function employerCountry(place: string | null | undefined, remote: boolean): string | null {
  const last = (place ?? '').split(',').map(p => p.trim()).filter(Boolean).pop()?.toLowerCase() ?? ''
  if (last && Object.prototype.hasOwnProperty.call(COUNTRY_KEYS, last)) return COUNTRY_KEYS[last]
  return remote && (last === '' || last === 'remote' || last === 'worldwide' || last === 'anywhere') ? 'Worldwide' : null
}
