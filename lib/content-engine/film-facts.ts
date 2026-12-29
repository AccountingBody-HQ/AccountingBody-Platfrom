// What a film says in figures and dates, read so that it can be held against the texts it is made from (job VF2). One reader of
// numbers for the screen, the charts and the texts: it knows what a number counts (pounds, per cent, times, things), says when it
// cannot read one, and reads the numbers that a narrator speaks in words. Pure: reads and returns values.
import { NUMBER_TIMES } from './film-figures'
import { MONTHS, citedIn, daysOf, sentencesOf } from './news-gate'

/** What a number counts: a currency by its sign, '%', 'x' (times), 'things' (a word follows: "89 days"), or '' when nothing says it. */
export interface FilmNumber { value: number; /** The number as written, before "million": what a speaker may say alone. */ base: number; unit: string; shown: string; year: boolean }

const SIGN: Readonly<Record<string, string>> = { '£': '£', gbp: '£', pound: '£', pounds: '£', '$': '$', us$: '$', usd: '$', dollar: '$', dollars: '$', '€': '€', eur: '€', euro: '€', euros: '€', etb: 'ETB', br: 'ETB', birr: 'ETB', pence: 'p', p: 'p' }
const NUMBER = /(US\$|£|\$|€|\b(?:ETB|GBP|USD|EUR|Br)(?=\s?[0-9]))?\s?((?:[0-9]{1,3}(?:,[0-9]{3})+(?![0-9])|[0-9]+)(?:\.[0-9]+)?)(?:\s?(k|thousand|mn|m|million|bn|b|billion|tn|trillion)(?![A-Za-z0-9]))?(?:\s?(%|per\s?cent\b|percentage points?\b|x\b|times\b|pounds?\b|dollars?\b|euros?\b|birr\b|pence\b|p\b))?/gi
/** Words after a number that say nothing of what it counts. */
const LINK_WORD = /^(?:and|or|to|of|in|on|at|by|for|from|after|before|less|more|plus|minus|than|the|is|was|are|were|will|with|when|while|but|as|per|a|an|it|its|that|this|which|who|until|since|down|up|over|under|january|february|march|april|may|june|july|august|september|october|november|december)$/i
/** A number that is part of a name: "IFRS 16", "Section 172". */
const NAMED_BEFORE = /\b(IFRS|IAS|IFRIC|SIC|FRS|ISA|SSAP|ASC|ASU|Section|Article|Part|Chapter|Schedule|Level|Class|Tier|Schedule|Paragraph)\s+$/

// As text, because the build's language level knows no letter classes in a written pattern.
const GLUED = new RegExp('[\\p{L}]-?$', 'u'), TAIL = new RegExp('^[\\p{L}]+', 'u'), HEAD = new RegExp('[\\p{L}-]+$', 'u'), NEXT = new RegExp('^\\s+(\\p{Ll}[\\p{L}]{2,})', 'u')
const NO_WORD = new RegExp('[^\\p{L},;:.!?]+', 'u'), WORD_STOP = new RegExp('^(\\p{L}+)([,;:.!?]*)$', 'u')

export interface FilmNumbers { numbers: FilmNumber[]; /** "IFRS 16". */ names: string[]; /** Digits this reader cannot read as an amount: "640zz", "FY24". */ odd: string[] }
/** Every number of a text. The marks of the sources ("[s1]") are none. */
export function numbersIn(raw: string): FilmNumbers {
  const text = raw.replace(/\[s[0-9]+\]/g, ' '), out: FilmNumbers = { numbers: [], names: [], odd: [] }
  for (const m of Array.from(text.matchAll(NUMBER))) {
    const lead = m[0].length - m[0].trimStart().length, start = (m.index ?? 0) + lead, before = text.slice(0, start), after = text.slice(start + m[0].length - lead), written = m[0].trim()
    const glued = GLUED.test(before), tail = TAIL.exec(after)
    if (!m[1] && glued) { out.odd.push(`${HEAD.exec(before)?.[0] ?? ''}${written}${tail?.[0] ?? ''}`); continue }
    const plain = !m[1] && !m[3] && !m[4], whole = /^[0-9]+$/.test(m[2])
    // "4th" is the number four, "the 1990s" the year; any other letters on a number make it one that cannot be compared.
    if (tail && !(plain && whole && (/^(?:st|nd|rd|th)$/i.test(tail[0]) || (tail[0] === 's' && m[2].length === 4)))) { out.odd.push(written + tail[0]); continue }
    const name = plain ? NAMED_BEFORE.exec(before) : null
    if (name) { out.names.push(`${name[1]} ${m[2]}`); continue }
    const base = Number(m[2].replace(/,/g, '')), value = Math.round(base * (m[3] ? NUMBER_TIMES[m[3].toLowerCase()] : 1) * 100) / 100
    if (!Number.isFinite(value)) continue
    const word = (m[4] ?? '').toLowerCase().replace(/\s/g, ''), next = NEXT.exec(after)?.[1] ?? ''
    const unit = m[1] ? SIGN[m[1].toLowerCase()] ?? m[1] : word === '' ? (next !== '' && !LINK_WORD.test(next) ? 'things' : '') : /^(?:%|percent|percentagepoints?)$/.test(word) ? '%' : /^(?:x|times)$/.test(word) ? 'x' : SIGN[word] ?? ''
    out.numbers.push({ value, base, unit, shown: written, year: plain && whole && base >= 1500 && base <= 2100 && !m[2].includes(',') })
  }
  return out
}

/** How a number of the screen fits one of a text: 'same'; 'bare', the text gives it without saying what it counts; null, it is another figure. */
export function fits(shown: FilmNumber, told: FilmNumber): 'same' | 'bare' | null {
  if (shown.value !== told.value) return null
  if (shown.unit === told.unit) return 'same'
  const money = (u: string) => u !== '' && u !== '%' && u !== 'x' && u !== 'things'
  if (shown.unit === '') return told.unit === '%' ? null : 'same'
  if (shown.unit === 'things') return told.unit === '' ? 'same' : null
  return told.unit === '' || (told.unit === 'things' && !money(shown.unit)) ? 'bare' : null
}
export function fitOf(shown: FilmNumber, told: readonly FilmNumber[]): 'same' | 'bare' | null {
  let best: 'bare' | null = null
  for (const t of told) { const f = fits(shown, t); if (f === 'same') return f; if (f) best = f }
  return best
}

/** A figure written out in words on the screen ("Nine million pounds"): it cannot be compared, and is read worse than digits. */
export const FIGURE_IN_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|half a|a)(?:[ -](?:and|a|half|point|one|two|three|four|five|six|seven|eight|nine)){0,4}[ -](?:hundred|thousand|million|billion|trillion|per cent|percent|pounds|dollars|euros)\b/i

// ── The numbers a narrator speaks ──
const ONES: Readonly<Record<string, number>> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const GREAT: Readonly<Record<string, number>> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }
const ORDINAL = /(?:^(?:first|second|third|fifth|eighth|ninth|twelfth)|th|ieth)$/
export interface Spoken { value: number; year: boolean; great: boolean; percent: boolean; words: string }

/** The numbers of a spoken line: "four point two million", "forty-eight and a half", "twenty twenty-six". A day of the month ("the fourteenth") is none. */
export function spokenNumbers(line: string): Spoken[] {
  const words = line.toLowerCase().replace(/[’']s\b/g, '').replace(/-/g, ' ').split(NO_WORD).flatMap(w => { const m = WORD_STOP.exec(w); return m ? (m[2] ? [m[1], '|'] : [m[1]]) : ['|'] })
  const is = (w: string | undefined) => w !== undefined && (w in ONES || w in TENS || w in GREAT || w === 'hundred')
  const out: Spoken[] = []
  for (let i = 0; i < words.length;) {
    const half = words[i] === 'half' && words[i + 1] === 'a' && words[i + 2] !== undefined && words[i + 2] in GREAT, one = words[i] === 'a' && is(words[i + 1]) && !(words[i + 1] in ONES) && !(words[i + 1] in TENS)
    if (half) { out.push({ value: GREAT[words[i + 2]] / 2, year: false, great: true, percent: false, words: words.slice(i, i + 3).join(' ') }); i += 3; continue }
    if (!is(words[i]) && !one) { i++; continue }
    const from = i, run: string[] = one ? ['one'] : []
    if (one) i++
    for (; i < words.length; i++) {
      const w = words[i], next = words[i + 1]
      if (is(w)) run.push(w)
      else if (w === 'point' && next !== undefined && next in ONES) run.push(w)
      else if (w === 'oh' && next !== undefined && next in ONES) run.push('zero')
      else if (w === 'and' && next === 'a' && words[i + 2] === 'half') { run.push('half'); i += 2 }
      else if (w === 'and' && is(next) && run.some(r => r === 'hundred' || r in GREAT) && !(next in GREAT)) continue
      else break
    }
    if (ORDINAL.test(words[i] ?? '')) continue
    const spoken = words.slice(from, i).join(' '), percent = /^(?:per cent|percent)/.test(words.slice(i, i + 2).join(' '))
    const small = run.map(r => ONES[r] ?? TENS[r])
    // "twenty twenty-six", "nineteen ninety", "twenty oh nine": two numbers side by side are a year.
    if (small.every(n => n !== undefined) && run.length >= 2 && run.length <= 3 && small[0] >= 15 && small[0] <= 20 && (small[1] >= 10 || (small[1] === 0 && run.length === 3))) { out.push({ value: small[0] * 100 + small.slice(1).reduce((a, n) => a + n, 0), year: true, great: false, percent: false, words: spoken }); continue }
    let total = 0, part = 0, great = false
    for (let k = 0; k < run.length; k++) {
      const r = run[k]
      if (r === 'point') { let digits = ''; while (k + 1 < run.length && run[k + 1] in ONES && ONES[run[k + 1]] < 10) digits += ONES[run[++k]]; part += Number(`0.${digits || 0}`) }
      else if (r === 'half') part += 0.5
      else if (r === 'hundred') part = (part || 1) * 100
      else if (r in GREAT) { total += (part || 1) * GREAT[r]; part = 0; great ||= r !== 'thousand' }
      else part += ONES[r] ?? TENS[r]
    }
    out.push({ value: Math.round((total + part) * 100) / 100, year: false, great, percent, words: spoken })
  }
  return out
}

/** Whether a spoken number is near one of the texts: a voice rounds ("just over four million"), a year is exact. Small numbers count things. */
export function spokenFits(s: Spoken, told: readonly FilmNumber[]): boolean {
  if (!s.great && !s.percent && s.value <= 12) return true
  if (s.year) return told.some(t => t.value === s.value)
  const near = (n: number) => Math.abs(n - s.value) <= 0.1 * Math.max(Math.abs(n), Math.abs(s.value))
  // "Eight million in one year; almost fifteen in the next": the second is said without its million.
  return told.some(t => near(t.value) || (!s.great && near(t.base)))
}

// ── Whose words, and which days ──
/** The part of a published item that rests on ONE of its sources: the sentences that cite it, and those that cite none. */
export const saidBy = (text: string, id: string): string => sentencesOf(text).filter(s => { const ids = citedIn(s); return ids.length === 0 || ids.indexOf(id) >= 0 }).join('\n')

const MONTH = MONTHS.join('|')
const MONTH_YEAR = new RegExp(`\\b(${MONTH})(?:\\s+[0-9]{1,2}(?:st|nd|rd|th)?,)?\\s+([0-9]{4})\\b`, 'gi')
const monthNo = (name: string): number => MONTHS.findIndex(m => m.toLowerCase() === name.toLowerCase()) + 1
/** The months a text names together with their year, as "2026-03"; in "March and April 2026" both are. */
export function monthsOf(text: string): string[] {
  const spread = text.replace(new RegExp(`\\b(${MONTH})(\\s*(?:,|and|to|\\u2013|-)\\s*(?:[0-9]{1,2}(?:st|nd|rd|th)?\\s+)?(?:${MONTH})\\s+)([0-9]{4})\\b`, 'gi'), '$1 $3$2$3')
  return [...Array.from(spread.matchAll(MONTH_YEAR), m => `${m[2]}-${String(monthNo(m[1])).padStart(2, '0')}`), ...Array.from(text.matchAll(/\b([0-9]{4})-([0-9]{2})-[0-9]{2}\b/g), m => `${m[1]}-${m[2]}`), ...Array.from(text.matchAll(/\b[0-9]{1,2}[/.]([0-9]{1,2})[/.]([0-9]{4})\b/g), m => `${m[2]}-${m[1].padStart(2, '0')}`)]
}
/** The days and months of `shown` that `told` does not give: [days it never names, months it names in another year or without one]. */
export function strangeDates(shown: string, told: string): { days: string[]; months: string[] } {
  const days = new Set(daysOf(told)), months = new Set(monthsOf(told)), named = (m: number) => new RegExp(`\\b${MONTHS[m - 1]}\\b`, 'i').test(told)
  const words = (key: string) => `${Number(key.slice(3))} ${MONTHS[Number(key.slice(0, 2)) - 1]}`
  const strange = Array.from(new Set(monthsOf(shown))).filter(m => !months.has(m))
  return {
    days: [...Array.from(new Set(daysOf(shown))).filter(d => !days.has(d)).map(words), ...strange.filter(m => !named(Number(m.slice(5)))).map(m => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`)],
    months: strange.filter(m => named(Number(m.slice(5)))).map(m => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`),
  }
}
/** The place in time of an event's or a period's label: [year, month, day], as far as it says them. */
export function momentOf(label: string): number[] {
  const year = /\b(1[5-9][0-9]{2}|20[0-9]{2})\b/.exec(label)?.[1]
  if (!year) return []
  const month = new RegExp(`\\b(${MONTH})\\b`, 'i').exec(label)?.[1], quarter = /\bQ([1-4])\b/i.exec(label)?.[1], day = month ? daysOf(label)[0]?.slice(3) : undefined
  return [Number(year), ...(month ? [monthNo(month)] : quarter ? [Number(quarter) * 3 - 2] : []), ...(day ? [Number(day)] : [])]
}
/** The first label that stands before an earlier one, as far as both say when; -1 when all stand in their order. */
export function outOfOrder(labels: readonly string[]): number {
  let last: number[] = []
  for (let i = 0; i < labels.length; i++) {
    const now = momentOf(labels[i])
    if (now.length === 0) continue
    for (let k = 0; k < Math.min(now.length, last.length); k++) { if (now[k] < last[k]) return i; if (now[k] > last[k]) break }
    last = now
  }
  return -1
}
