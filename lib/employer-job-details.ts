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
const SUM = '(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.0+)?\\s*(k)?'
const YEAR = '(?:\\s*(?:p\\.?\\s?a\\.?|per annum|per year|a year|/\\s?year|yearly|annually|annual|gross per annum))?'
const WHOLE = new RegExp(`^${MARK}\\s*${SUM}\\s*${MARK}(?:\\s*(?:-|–|—|to)\\s*${MARK}\\s*${SUM}\\s*${MARK})?${YEAR}$`, 'i')

// A yearly salary: one sum or one range, in ONE named currency, with nothing else beside it. A month's, a day's or an
// hour's pay, a bonus, "up to", or a sum too small to be a year's pay in pounds, euros or dollars is not read.
const YEARLY_LEAST: Readonly<Record<string, number>> = { GBP: 5000, EUR: 5000, USD: 5000, AUD: 5000, CAD: 5000, NZD: 5000, SGD: 5000 }
const YEAR_SAID = new RegExp(YEAR.slice(0, -1) + '$', 'i')

export interface EmployerSalary { salary_min: number; salary_max: number; salary_currency: string }

export function employerSalary(text: string | null | undefined): EmployerSalary | null {
  const said = (text ?? '').trim().replace(/\s+/g, ' ')
  const m = WHOLE.exec(said)
  if (!m) return null
  const marks = [m[1], m[4], m[5], m[8]].filter(Boolean).map(x => CURRENCIES.find(([re]) => re.test(x))?.[1])
  const currency = marks[0]
  if (!currency || marks.some(x => x !== currency)) return null
  const thousands = Boolean(m[3] || m[7])
  // "£40-50k": the k of the second sum speaks for both.
  const sum = (digits: string, k: string | undefined) => Number(digits.replace(/,/g, '')) * (k || (thousands && Number(digits.replace(/,/g, '')) < 1000) ? 1000 : 1)
  const low = sum(m[2], m[3])
  const high = m[6] ? sum(m[6], m[7]) : low
  // Elsewhere pay is often told by the month: the year must be said.
  const least = YEARLY_LEAST[currency]
  if (least === undefined && !YEAR_SAID.test(said)) return null
  if (low < (least ?? 1) || high < low || high > 10_000_000 * (least === undefined ? 10 : 1)) return null
  return { salary_min: low, salary_max: high, salary_currency: currency }
}

/** The country of an employer's job: the last part of the place when it is a country's name, "Worldwide" for a remote job that names none. */
export function employerCountry(place: string | null | undefined, remote: boolean): string | null {
  const last = (place ?? '').split(',').map(p => p.trim()).filter(Boolean).pop()?.toLowerCase() ?? ''
  if (last && Object.prototype.hasOwnProperty.call(COUNTRY_KEYS, last)) return COUNTRY_KEYS[last]
  return remote && (last === '' || last === 'remote' || last === 'worldwide' || last === 'anywhere') ? 'Worldwide' : null
}
