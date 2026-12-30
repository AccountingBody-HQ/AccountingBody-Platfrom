// What a film says in figures and dates, read so that it can be held against the texts it is made from (jobs VF2, VF3). One reader
// of numbers for the screen, the narration and the texts, in digits and in words: it knows what a number counts (pounds, per cent,
// times, days, shops), whether it is told as a rise or a fall, and says when it cannot read one. A chart's own figures are read by
// film-figures.ts, with the same table of thousands and millions. Pure: reads and returns values.
import { NUMBER_TIMES } from './film-figures'
import { designKey } from './design-gate'
import { MONTHS, citedIn, daysOf, sentencesOf } from './news-gate'

/** What a number counts: a currency by its sign, '%', 'pp' (percentage points), 'x' (times), 'things' (words follow: "89 days"), or '' when nothing says it. */
export interface FilmNumber { value: number; /** The number as written, before "million": what a speaker may say alone. */ base: number; unit: string; /** The words that follow, in the singular: what is counted. */ things: string[]; shown: string; year: boolean; /** Told as a rise (1), as a fall (-1), or as neither. */ dir: number; /** Told as a profit, as a loss, or as neither. */ side: '' | 'profit' | 'loss'; /** "about £4 million": rounded, and says so. */ about: boolean; /** "more than" (1), "up to" (-1), or neither. */ lean: number }

const SIGN: Readonly<Record<string, string>> = { a$: 'A$', au$: 'A$', c$: 'C$', ca$: 'C$', hk$: 'HK$', nz$: 'NZ$', s$: 'S$', '£': '£', gbp: '£', pound: '£', pounds: '£', '$': '$', us$: '$', usd: '$', dollar: '$', dollars: '$', '€': '€', eur: '€', euro: '€', euros: '€', etb: 'ETB', br: 'ETB', birr: 'ETB', pence: 'p', p: 'p' }
/** The dollars of other lands: "A$5 million", "5 million Australian dollars". */
const LANDS: Readonly<Record<string, string>> = { australian: 'A$', canadian: 'C$', 'hong kong': 'HK$', 'new zealand': 'NZ$', singapore: 'S$', us: '$', american: '$' }
const LAND_DOLLARS = /^\s+(Australian|Canadian|Hong Kong|New Zealand|Singapore|US|American)\s+dollars?\b/i
const NUMBER = /(US\$|(?:AU|A|CA|C|HK|NZ|S)\$|£|\$|€|\b(?:ETB|GBP|USD|EUR|Br)(?=\s?[0-9]))?\s?((?:[0-9]{1,3}(?:,[0-9]{3})+(?![0-9])|[0-9]+)(?:\.[0-9]+)?)(?:\s?(k|thousand|mn|m|million|bn|b|billion|tn|trillion)(?![A-Za-z0-9]))?(?:\s?(%|per\s?cent\b|percentage points?\b|x\b|times\b|pounds?\b|dollars?\b|euros?\b|birr\b|pence\b|p\b))?/gi
/** Words after a number that say nothing of what it counts. */
const LINK_WORD = /^(?:and|or|to|of|in|on|at|by|for|from|after|before|less|more|plus|minus|than|the|is|was|are|were|will|with|when|while|but|as|per|a|an|it|its|that|this|which|who|until|since|down|up|over|under|january|february|march|april|may|june|july|august|september|october|november|december)$/i
/** A number that is part of a name: "IFRS 16", "Section 172". */
const NAMED_BEFORE = /\b(IFRS|IAS|IFRIC|SIC|FRS|ISA|SSAP|ASC|ASU|Section|Article|Part|Chapter|Schedule|Level|Class|Tier|Paragraph)\s+$/

// As text, because the build's language level knows no letter classes in a written pattern.
const GLUED = new RegExp('[\\p{L}]-?$', 'u'), TAIL = new RegExp('^[\\p{L}]+', 'u'), HEAD = new RegExp('[\\p{L}-]+$', 'u'), NEXT = new RegExp('^[\\s-]+(\\p{Ll}[\\p{L}]{2,})', 'u')
const NO_WORD = new RegExp('[^\\p{L},;:.!?]+', 'u'), WORD_STOP = new RegExp('^(\\p{L}+)([,;:.!?]*)$', 'u')

/** A word in the singular, as far as an ending tells: "days", "companies". */
const single = (word: string): string => word.toLowerCase().replace(/ies$/, 'y').replace(/(?<=..[^s])s$/, '')
/** The words behind a number that say what it counts, at most three: "89 calendar days" counts days as well as "89 days" does. */
function thingsAfter(after: string): string[] {
  const out: string[] = []
  for (let rest = after, m = NEXT.exec(rest); m && out.length < 3 && !LINK_WORD.test(m[1]); rest = rest.slice(m[0].length), m = NEXT.exec(rest)) out.push(single(m[1]))
  return out
}
/** Where a clause ends, so that a word for a rise belongs to its own number: a comma, a stop, "and", "after", "from". */
const CLAUSE = /[;:!?()\n\u2014]|[.,](?=\s|$)|\s(?:and|but|while|whereas|from|compared|against)\s|\s(?:before|after)\s(?!(?:tax|interest(?!\s+rates?\b)|exceptional|one-off)\b)/g
const RISE = /\b(?:r(?:ise|ises|ose|isen|ising)|(?<!\b(?:used|made|set|built|took|taken|end|ended|pay|paid|add|adds|tied?|open|opened|h[eo]ld|giv(?:e|en|ing)|start(?:ed)?|sign(?:ed)?|catch|caught)\s)up(?!\s+to\b)|increas(?:e|es|ed|ing)|gr[eo]w(?:s|n|ing|th)?|gain(?:s|ed)?|higher|climb(?:s|ed)?|jump(?:s|ed)?|soar(?:s|ed)?|surge[sd]?)\b/i
const FALL = /\b(?:f(?:all|alls|ell|allen|alling)|(?<!\b(?:written|write|set|pay|paid|break|broke|shut|closed?|slow(?:ed)?)\s)down(?!\s+payment\b)|de(?:creas(?:e|es|ed|ing)|clin(?:e|es|ed|ing))|dropp?(?:s|ed|ing)?|lower|shr[aui]nk(?:s|ing)?|plunge[sd]?|slump(?:s|ed)?|sl(?:id|ides?)|tumble[sd]?)\b/i
/** The clause a number stands in. */
function clauseAt(text: string, start: number, end: number): string {
  const from = Math.max(0, ...Array.from(text.slice(0, start).matchAll(CLAUSE), m => (m.index ?? 0) + m[0].length)), stop = new RegExp(CLAUSE.source).exec(text.slice(end))
  return text.slice(from, stop ? end + stop.index : text.length)
}
/** Whether that clause tells the number as a profit or as a loss; both, or none, is neither. */
export function sideAt(text: string, start: number, end: number): FilmNumber['side'] {
  const clause = clauseAt(text, start, end), won = /\b(?:profits?(?!\s+warnings?\b)|surplus(?:es)?)\b/i.test(clause), lost = /\b(?:loss(?:es)?|lost|deficits?)\b/i.test(clause)
  return won === lost ? '' : won ? 'profit' : 'loss'
}
/** Whether the clause round a number tells it as a rise or as a fall; both, or none, is neither. "The result dropped to a loss of £9 million" tells no fall of the £9 million. */
export function directionAt(text: string, start: number, end: number): number {
  if (/(?:^|[\s(])\+$/.test(text.slice(0, start))) return 1
  if (/(?:^|[\s(])[-\u2212\u2013]$/.test(text.slice(0, start))) return -1
  const clause = clauseAt(text, start, end), up = RISE.test(clause), down = FALL.test(clause) && !/\b(?:in)?to an? (?:\w+ )?loss\b/i.test(clause)
  return up === down ? 0 : up ? 1 : -1
}

/** A stretch of time written short: "FY2025", "Q3 2025", "H1 2026", "2024/25". */
export interface Period { shown: string; years: number[]; part: string }
const full = (y: string): number => (y.length === 2 ? 2000 + Number(y) : Number(y))
/** The short periods of a text, and the text without them. */
export function periodsIn(text: string): { periods: Period[]; rest: string } {
  const periods: Period[] = [], keep = (shown: string, years: number[], part = ''): string => { periods.push({ shown: shown.trim(), years, part }); return ' '.repeat(shown.length) }
  const next = (a: string, b: string) => Number(b.slice(-2)) === (full(a) + 1) % 100
  const rest = text
    .replace(/\b(Q[1-4]|H[12])(?:\s?(?:of\s)?(?:FY\s?)?((?:19|20)[0-9]{2}|(?<=FY\s?)[0-9]{2}))?\b/g, (m, part, y) => keep(m, y ? [full(y)] : [], part))
    .replace(/\bFY\s?((?:20)?[0-9]{2})(?:[/\u2013-]((?:20)?[0-9]{2}))?\b/g, (m, a, b) => keep(m, b ? [full(a), full(b)] : [full(a)]))
    .replace(/(?<![0-9/-])((?:19|20)[0-9]{2})\s?[/\u2013-]\s?([0-9]{2})(?![0-9]|[/.-][0-9])/g, (m, a, b) => (next(a, b) ? keep(m, [full(a), full(a) + 1]) : m))
  return { periods, rest }
}
const PARTS: readonly (readonly [string, RegExp])[] = [['Q1', /\b(?:Q1|first quarter)\b/i], ['Q2', /\b(?:Q2|second quarter)\b/i], ['Q3', /\b(?:Q3|third quarter)\b/i], ['Q4', /\b(?:Q4|fourth quarter|(?:last|final) quarter)\b/i], ['H1', /\b(?:H1|first half|half[- ]year)\b/i], ['H2', /\b(?:H2|second half)\b/i]]

export interface FilmNumbers { periods: Period[]; numbers: FilmNumber[]; /** "IFRS 16". */ names: string[]; /** Digits this reader cannot read as an amount: "640zz", "FY24". */ odd: string[] }
/** Every number of a text. The marks of the sources ("[s1]") are none. */
export function numbersIn(raw: string): FilmNumbers {
  const { periods, rest: text } = periodsIn(raw.replace(/\[s[0-9]+\]/g, ' ').replace(/\b24\/7\b/g, ' ')), out: FilmNumbers = { periods, numbers: [], names: [], odd: [] }, spots: { start: number; end: number; scaled: number }[] = []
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
    const word = (m[4] ?? '').toLowerCase().replace(/\s/g, ''), things = thingsAfter(after), land = m[1] || word !== '' ? null : LAND_DOLLARS.exec(after)
    const unit = m[1] ? SIGN[m[1].toLowerCase()] ?? m[1] : land ? LANDS[land[1].toLowerCase()] : word === '' ? (things.length > 0 ? 'things' : '') : /^percentagepoint/.test(word) ? 'pp' : /^(?:%|percent)$/.test(word) ? '%' : /^(?:x|times)$/.test(word) ? 'x' : SIGN[word] ?? ''
    const end = start + m[0].length - lead
    out.numbers.push({ value, base, unit, things: unit === 'things' ? things : [], shown: written, year: plain && whole && base >= 1500 && base <= 2100 && !m[2].includes(','), dir: directionAt(text, start, end), side: sideAt(text, start, end), about: ABOUT.test(before.trimEnd().toLowerCase()), lean: leanOf(before.trimEnd().toLowerCase()) })
    spots.push({ start, end, scaled: m[3] ? NUMBER_TIMES[m[3].toLowerCase()] : 1 })
  }
  // "10 to 15%", "£4 to £5 million": the first number counts what the second one says.
  for (let i = 0; i + 1 < out.numbers.length; i++) {
    const a = out.numbers[i], b = out.numbers[i + 1], between = text.slice(spots[i].end, spots[i + 1].start)
    if (a.year || !(/^\s?(?:to|or|-|\u2013)\s?$/.test(between) || (between === ' and ' && /\bbetween\s$/i.test(text.slice(0, spots[i].start))))) continue
    if (a.unit === '' && b.unit !== 'things') a.unit = b.unit
    if (a.unit === '' && b.unit === 'things') { a.unit = 'things'; a.things = b.things }
    if (a.unit === b.unit && spots[i].scaled === 1 && spots[i + 1].scaled > 1) a.value = Math.round(a.base * spots[i + 1].scaled * 100) / 100
  }
  return out
}

const TIME = ['second', 'minute', 'hour', 'day', 'week', 'month', 'year', 'decade']
const timeOf = (n: FilmNumber): string => n.things.find(t => TIME.indexOf(t) >= 0) ?? ''
/** Words that say nothing of what is counted when only they agree: "40 new jobs" and "40 new claims". */
const SAYS_LITTLE = /^(?:new|old|late|later|early|earlier|working|more|other|small|large|big|loan|bank|extra|further|full|long|short|average|total|annual|major|different|separate)$/
/** How a number of the screen fits one of a text: 'same'; 'bare', the text gives it without saying what it counts, or counts it by another word; null, it is another figure. */
export function fits(shown: FilmNumber, told: FilmNumber): 'same' | 'bare' | null {
  if (shown.value !== told.value) return null
  if (shown.unit === 'things' && told.unit === 'things') {
    // "89 weeks" is not "89 days", whatever words both share ("late"), and "89 shops" is neither; "640 people" may be "640 employees".
    if (timeOf(shown) !== timeOf(told)) return null
    return shown.things.some(t => told.things.indexOf(t) >= 0 && !SAYS_LITTLE.test(t)) ? 'same' : 'bare'
  }
  if (shown.unit === told.unit) return 'same'
  const money = (u: string) => u !== '' && u !== '%' && u !== 'pp' && u !== 'x' && u !== 'things'
  if (shown.unit === '') return told.unit === '%' || told.unit === 'pp' ? null : 'same'
  const points = (n: FilmNumber) => n.things[0] === 'point'
  if (shown.unit === 'things') return told.unit === '' ? 'bare' : told.unit === 'pp' && points(shown) ? 'same' : null
  if (told.unit === 'things') return shown.unit === 'pp' && points(told) ? 'same' : money(shown.unit) || shown.unit !== 'x' ? null : 'bare'
  return told.unit === '' ? 'bare' : null
}
export function fitOf(shown: FilmNumber, told: readonly FilmNumber[]): 'same' | 'bare' | null {
  let best: 'bare' | null = null
  for (const t of told) { const f = fits(shown, t); if (f === 'same') return f; if (f) best = f }
  return best
}

/** Whether a number is shown as a rise where every text that gives it tells a fall, or the other way round. */
export function turnedRound(shown: FilmNumber, told: readonly FilmNumber[]): boolean {
  const same = told.filter(t => fits(shown, t) === 'same')
  return shown.dir !== 0 && same.length > 0 && same.every(t => t.dir === -shown.dir)
}
/** Whether money is shown as a profit where every text that gives it tells a loss, or the other way round. */
export function wrongSide(shown: FilmNumber, told: readonly FilmNumber[]): boolean {
  const same = told.filter(t => fits(shown, t) === 'same')
  return shown.side !== '' && same.length > 0 && same.every(t => t.side !== '' && t.side !== shown.side)
}
/** Whether a rounded number that says so ("about £4 million") is near one of the texts. */
export function nearAbout(shown: FilmNumber, told: readonly FilmNumber[]): boolean {
  const near = told.filter(t => shown.about && t.unit === shown.unit && fits({ ...shown, value: t.value }, t) === 'same' && Math.abs(t.value - shown.value) <= 0.1 * Math.max(t.value, shown.value)
    // "More than £4 million" is no £3.7 million, and "up to 40 days" are no 42.
    && (shown.lean === 0 || Math.sign(t.value - shown.value) !== -shown.lean))
  // The same amount as a loss, or as a fall, is another story.
  return near.length > 0 && !near.every(t => (t.side !== '' && shown.side !== '' && t.side !== shown.side) || (shown.dir !== 0 && t.dir === -shown.dir))
}
/** The number that a text gives for the thing a small number counts, when it gives only others: "Why 9 banks said no", and the text has two. */
export function miscounted(n: FilmNumber, told: readonly FilmNumber[]): FilmNumber | null {
  if (n.unit !== 'things' || timeOf(n) !== '') return null
  const same = told.filter(t => t.unit === 'things' && t.things[0] === n.things[0])
  return same.length > 0 && !same.some(t => t.value === n.value) ? same[0] : null
}

/** A figure written out in words on the screen ("Nine million pounds"): it cannot be compared, and is read worse than digits. */
export const FIGURE_IN_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|half a|a)(?:[ -](?:and|a|half|point|one|two|three|four|five|six|seven|eight|nine)){0,4}[ -](?:hundred|thousand|million|billion|trillion|per cent|percent|pounds|dollars|euros)\b/i

// ── The numbers a narrator speaks ──
const ONES: Readonly<Record<string, number>> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const GREAT: Readonly<Record<string, number>> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }
const ORDINAL = /(?:^(?:first|second|third|fifth|eighth|ninth|twelfth)|th|ieth)$/
export interface Spoken { value: number; year: boolean; great: boolean; percent: boolean; words: string; unit: string; things: string[]; /** "nearly", "more than": a rounded number that says so. */ about: boolean; /** As FilmNumber's. */ lean: number; dir: number; side: FilmNumber['side'] }
const ABOUT = /\b(?:about|around|roughly|nearly|almost|just|over|under|more than|less than|fewer than|close to|some|approximately|up to|at least|at most)$/

/** Which way a rounded number leans: at least so much, or at most. */
const leanOf = (before: string): number => {
  const way = /\b(?:over|more than|at least)$/.test(before) ? 1 : /\b(?:under|less than|fewer than|up to|at most|nearly|almost)$/.test(before) ? -1 : 0
  return /\b(?:no|not|never)\s+(?:over|more than|under|less than|fewer than)$/.test(before) ? -way : way   // "no more than £4 million" is at most so much
}

/** The numbers of a spoken line: "four point two million", "forty-eight and a half", "twenty twenty-six". A day of the month ("the fourteenth") is none. */
export function spokenNumbers(line: string): Spoken[] {
  const words = line.toLowerCase().replace(/[’']s\b/g, '').replace(/-/g, ' ').split(NO_WORD).flatMap(w => { const m = WORD_STOP.exec(w); return m ? (m[2] ? [m[1], '|'] : [m[1]]) : ['|'] })
  const is = (w: string | undefined) => w !== undefined && (w in ONES || w in TENS || w in GREAT || w === 'hundred')
  const out: Spoken[] = []
  /** What the words from `at` on say of the number before them. */
  const what = (from: number, at: number): Pick<Spoken, 'unit' | 'things' | 'about' | 'lean' | 'dir' | 'percent' | 'side'> => {
    const w = words.slice(at, at + 3), two = w.slice(0, 2).join(' '), land = LANDS[w[0]] !== undefined && /^dollars?$/.test(w[1] ?? '') ? LANDS[w[0]] : LANDS[two] !== undefined && /^dollars?$/.test(w[2] ?? '') ? LANDS[two] : null
    const unit = /^percentage points?$/.test(two) ? 'pp' : two === 'per cent' || w[0] === 'percent' ? '%' : land ?? (w[0] === 'british' ? SIGN[w[1]] : undefined) ?? (w[0] !== undefined && w[0] !== 'p' && w[0] !== 'br' ? SIGN[w[0]] : undefined) ?? ''
    const rest: string[] = []
    if (unit === '') for (const t of w) { if (t === '|' || t.length < 3 || LINK_WORD.test(t)) break; rest.push(single(t)) }
    const line = words.join(' ').replace(/ \|/g, ','), start = words.slice(0, from).join(' ').replace(/ \|/g, ',').length, end = words.slice(0, at).join(' ').replace(/ \|/g, ',').length
    return { unit: unit === '' && rest.length > 0 ? 'things' : unit, things: rest, percent: unit === '%' || unit === 'pp', about: ABOUT.test(words.slice(Math.max(0, from - 2), from).join(' ')), lean: leanOf(words.slice(Math.max(0, from - 3), from).join(' ')), dir: directionAt(line, start, end), side: sideAt(line, start, end) }
  }
  for (let i = 0; i < words.length;) {
    const half = words[i] === 'half' && words[i + 1] === 'a' && words[i + 2] !== undefined && words[i + 2] in GREAT, one = words[i] === 'a' && is(words[i + 1]) && !(words[i + 1] in ONES) && !(words[i + 1] in TENS)
    if (half) { out.push({ value: GREAT[words[i + 2]] / 2, year: false, great: true, words: words.slice(i, i + 3).join(' '), ...what(i, i + 3) }); i += 3; continue }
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
    const spoken = words.slice(from, i).join(' '), said = what(from, i)
    const small = run.map(r => ONES[r] ?? TENS[r])
    // "twenty twenty-six", "nineteen ninety", "twenty oh nine": two numbers side by side are a year.
    if (small.every(n => n !== undefined) && run.length >= 2 && run.length <= 3 && small[0] >= 15 && small[0] <= 20 && (small[1] >= 10 || (small[1] === 0 && run.length === 3))) { out.push({ value: small[0] * 100 + small.slice(1).reduce((a, n) => a + n, 0), year: true, great: false, words: spoken, ...said }); continue }
    let total = 0, part = 0, great = false
    for (let k = 0; k < run.length; k++) {
      const r = run[k]
      if (r === 'point') { let digits = ''; while (k + 1 < run.length && run[k + 1] in ONES && ONES[run[k + 1]] < 10) digits += ONES[run[++k]]; part += Number(`0.${digits || 0}`) }
      else if (r === 'half') part += 0.5
      else if (r === 'hundred') part = (part || 1) * 100
      else if (r in GREAT) { total += (part || 1) * GREAT[r]; part = 0; great ||= r !== 'thousand' }
      else part += ONES[r] ?? TENS[r]
    }
    out.push({ value: Math.round((total + part) * 100) / 100, year: false, great, words: spoken, ...said })
  }
  return out
}

/** A number written in words, as one in digits. */
const written = (s: Spoken): FilmNumber => ({ value: s.value, base: s.value, unit: s.unit, things: s.things, shown: s.words, year: s.year, dir: s.dir, side: s.side, about: s.about, lean: s.lean })
/** A text without its figures in digits, so that the "million" of "£4.2 million" is not read as a number in words. */
export const wordsOnly = (text: string): string => text.replace(NUMBER, ' | ')
/** What a text tells: its numbers in digits and in words, its years, its quarters and halves. */
export interface Told { numbers: FilmNumber[]; years: ReadonlySet<number>; parts: ReadonlySet<string>; key: string; text: string }
/** Shares that a text gives in words, and a film may show in digits. */
/** A stretch of time, and no more: "half of the year was gone". When a thing or "before" follows ("half of the 2023 profit", "half of the year
    before"), a part of a figure is told, and the words are held to the figures (E1G). */
const MONTH = MONTHS.join('|')
const AT_END = "(?=\\s*(?:$|[.,;:!?)\\u2013\\u2014]|(?:is|was|were|has|had|have|will|would|went|goes|go|gone|passed|passes|left|remains|remained|ended|ends|began|begins|later|already|and|or|but|so|when|while|because|with|without|to go|on|from|at|in|for|through)\\b))"
const TIME_WORD = `(?:(?:financial|tax|accounting|fiscal|calendar|trading|school|whole|same|working|income tax|corporation tax|(?:nine|twen)teenth|twentieth|twenty-first) )?(?:year|month|week|quarter|day|decade|century|way|notice period|period|term|${MONTH}|(?:1[5-9]|20)[0-9]0s|(?:1[5-9]|20)[0-9]{2})`
const TIME_ONLY = `(?:(?:the|that|this|last|next|each|every|a) )?${TIME_WORD}\\b${AT_END}`
/** "The first half of" is a place in time or in a story, whatever follows; only where a sum is halved ("the second half of the debt") it is a share (CS9). */
const SUM = '(?:debts?|loans?|money|cash|profits?|loss(?:es)?|sales|revenues?|turnover|income|costs?|prices?|payments?|bills?|tax|taxes|sums?|amounts?|wages|salar(?:y|ies)|shares|stake|assets|stock|budget|savings|fees?|funds?|bonus(?:es)?|dividends?|grants?|refunds?|deposits?|VAT|contributions?|fines?|penalt(?:y|ies)|balances?|invoices?|rent|interest|capital|expenses?|overdraft|pensions?|legac(?:y|ies)|estate|subsid(?:y|ies))\\b(?!(?: flow)?(?: (?:and|or) \\w+)? (?:year|month|season|period|term|week|day|return|statement|account|sheet|run|report|form|process|cycle|note|course|lesson|chapter)s?\\b)'
const NOT_ORDER = `(?<!\\b(?:first|second|last|latter|other) (?!\\w+ of (?:(?!${TIME_WORD}\\b)[\\w’'-]+ ){0,3}?${SUM}))`
const HALF_OF = `${NOT_ORDER}\\bhalf of (?!${TIME_ONLY})`, HALF_ITS = '(?<!\\b(?:first|second|last|latter|other) )\\bhalf (?:its|the|their)\\b'
const QUARTER_OF = `\\b(?:a|one) quarter of (?!a century|${TIME_ONLY})`, THREE_OF = `(?<!\\bfirst )\\bthree quarters of (?!${TIME_ONLY})`
const SHARES: readonly (readonly [RegExp, number])[] = [[new RegExp(`${HALF_OF}|${HALF_ITS}`, 'i'), 50], [new RegExp(QUARTER_OF, 'i'), 25], [new RegExp(THREE_OF, 'i'), 75]]
export function toldOf(raw: string): Told {
  const text = raw.replace(/\[s[0-9]+\]/g, ' '), read = numbersIn(text), numbers = [...read.numbers, ...text.split('\n').flatMap(l => spokenNumbers(wordsOnly(l)).map(written)), ...SHARES.filter(([p]) => p.test(text)).map(([, value]): FilmNumber => ({ value, base: value, unit: '%', things: [], shown: `${value}%`, year: false, dir: 0, side: '', about: false, lean: 0 }))]
  return { numbers, years: new Set([...numbers.filter(n => n.year || (n.unit === '' && n.value >= 1500 && n.value <= 2100)).map(n => n.value), ...read.periods.flatMap(p => p.years)]), parts: new Set(PARTS.filter(([, p]) => p.test(text)).map(([name]) => name)), key: ` ${designKey(text)} `, text }
}
export const periodFits = (p: Period, told: Told): boolean => (p.years.length + p.part.length > 0 && p.years.every(y => told.years.has(y)) && (p.part === '' || told.parts.has(p.part)))
/** A number in words beside the film or on its screen, as one to compare. */
export const spokenAsShown = (s: Spoken): FilmNumber => written(s)

/** How a spoken number stands to the texts: 'far', no figure of what it counts is near it; 'turned', a rise told as a fall; 'side', a loss told as a profit; null, nothing to say. A voice rounds ("just over four million"), a year is exact, a small number counts things. */
export function spokenAgainst(s: Spoken, told: Told): 'far' | 'turned' | 'side' | null {
  if (s.year) return told.years.has(s.value) ? null : 'far'
  if (!s.great && !s.percent && s.value <= 12 && (s.unit === '' || s.unit === 'things')) return miscounted(written(s), told.numbers) ? 'far' : null
  const near = (n: number) => Math.abs(n - s.value) <= 0.1 * Math.max(Math.abs(n), Math.abs(s.value))
  // Said without its unit, a number may be any; "eight million in one year, almost fifteen in the next": the second is said without its million.
  const close = told.numbers.filter(t => (near(t.value) || (!s.great && near(t.base))) && (s.unit === '' || fits({ ...written(s), value: t.value }, t) !== null))
  if (close.length === 0) return 'far'
  // The very figure, when a text gives it, decides before one that is only near.
  const exact = close.filter(t => t.value === s.value), judged = exact.length > 0 ? exact : close
  if (s.side !== '' && judged.every(t => t.side !== '' && t.side !== s.side)) return 'side'
  return s.dir !== 0 && judged.every(t => t.dir === -s.dir) ? 'turned' : null
}

// ── Comparisons in words ──
/** "fivefold", "tenfold". */
const FOLD = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].map((w, i): readonly [RegExp, readonly number[]] => [new RegExp(`\\b${w}[- ]?fold\\b`, 'i'), [i + 2]])
const RATIOS: readonly (readonly [RegExp, readonly number[]])[] = [
  ...FOLD, [/\bdoubl(?:e|ed|es|ing)\b(?!-)/i, [2]], [/\b(?:trebl|tripl)(?:e|ed|es|ing)\b/i, [3]], [/\bquadrupl(?:e|ed|es|ing)\b/i, [4]], [new RegExp(`\\bhal(?:ved|ves|ving)\\b|${HALF_OF}|${HALF_ITS}|(?<!\\b(?:first|second|last|latter|other) )\\bhalf as\\b|\\bby half\\b`, 'i'), [0.5]],
  [new RegExp(`${THREE_OF}|\\bby three quarters\\b`, 'i'), [0.75, 1.75, 0.25]], [/\btwo[- ]thirds\b/i, [2 / 3, 5 / 3, 1 / 3]], [/\b(?:a|one) third\b(?! (?:time|party|parties|year|act|part|shop|bakery|company|person|way|reason|option|question|day|week|month|bank|loan|customer|supplier))/i, [1 / 3, 4 / 3, 2 / 3]],
  [new RegExp(`\\bby (?:a|one) quarter\\b|${QUARTER_OF}`, 'i'), [0.25, 1.25, 0.75]], [/\b(?:a|one) fifth of\b|\bby (?:a|one) fifth\b/i, [0.2, 1.2, 0.8]], [/\b(?:a|one) tenth of\b|\bby (?:a|one) tenth\b/i, [0.1, 1.1, 0.9]],
]
const MOST = /\b(?:the|its|their) (?:\w+ )?(largest|biggest|greatest|smallest|highest|lowest|worst|best|longest|fastest|first)\b[^.!?]{0,40}\b(?:ever|on record|of all time|in (?:its|the|their|\w+['\u2019]s?) (?:\w+ )?(?:history|years?|decades?|century|world|country|sector|industry))\b|\b(record) (?:profits?|loss(?:es)?|sales|years?|results?|debts?|bonus(?:es)?)\b/i
/** The first comparison in words that the texts neither make nor bear out by their figures ("the bill had tripled", "its largest loss ever"), or null. */
export function comparedAnew(text: string, told: Told): string | null {
  const most = MOST.exec(text)
  if (most) {
    const word = (most[1] ?? most[2]).toLowerCase(), alike = /^(?:largest|biggest|greatest|highest|record)$/.test(word) ? /\b(?:largest|biggest|greatest|highest|record (?:profits?|loss(?:es)?|sales|years?|results?|debts?|bonus(?:es)?))\b/i : new RegExp(`\\b${word}\\b`, 'i')
    // "Its largest loss ever" is not borne out by "its largest customer".
    const thing = most[1] ? new RegExp(`\\b${most[1]} (?:\\w+ly )?(?!ever\\b|on\\b|of\\b|in\\b)([a-z]{4,})`, 'i').exec(most[0])?.[1].toLowerCase().replace(/(?<=ss)es$|(?<!s)s$/, '') : undefined
    const borne = thing ? sentencesOf(told.text).some(s => alike.test(s) && s.toLowerCase().includes(thing)) : alike.test(told.text)
    if (!borne) return most[0]
  }
  for (const [pattern, ratios] of RATIOS) {
    const found = pattern.exec(text)
    if (!found || pattern.test(told.text) || told.numbers.some(n => n.unit === '%' && ratios[0] < 1 && Math.abs(n.value - ratios[0] * 100) <= 2)) continue
    // Two figures of one kind that follow each other in one part of a sentence, or over to a sentence that begins with a time ("A year
    // later …"), and stand to each other as the words say.
    const parts = sentencesOf(told.text).flatMap(l => l.split(/;\s/).map((t, i) => ({ later: i === 0 && /^(?:An?|One|In|By|At|After|Two|Three) /.test(t), read: numbersIn(t).numbers.filter(n => !n.year && n.value > 0 && (n.unit !== '' || n.value > 31)) })))
    const pairs = parts.flatMap(({ read }, i) => [...read.slice(1).map((n, k) => [read[k], n]), ...(parts[i + 1]?.later && read.length > 0 && parts[i + 1].read.length > 0 ? [[read[read.length - 1], parts[i + 1].read[0]]] : [])])
    if (!pairs.some(([x, y]) => x.unit === y.unit && (x.unit !== 'things' || x.things[0] === y.things[0]) && ratios.some(r => Math.abs(y.value / x.value - r) <= 0.08 * r || Math.abs(x.value / y.value - r) <= 0.08 * r))) return found[0]
  }
  return null
}

// ── Whose words, and which days ──
/** The part of a published item that rests on ONE of its sources: the sentences that cite it, and those that cite none. */
export const saidBy = (text: string, id: string): string => sentencesOf(text).filter(s => { const ids = citedIn(s); return ids.length === 0 || ids.indexOf(id) >= 0 }).join('\n')

const MONTH_YEAR = new RegExp(`\\b(${MONTH})(?:\\s+[0-9]{1,2}(?:st|nd|rd|th)?,)?\\s+([0-9]{4})\\b`, 'gi')
const monthNo = (name: string): number => MONTHS.findIndex(m => m.toLowerCase() === name.toLowerCase()) + 1
/** The months a text names together with their year, as "2026-03"; in "March and April 2026" both are. */
export function monthsOf(text: string): string[] {
  const spread = text.replace(new RegExp(`\\b(${MONTH})(\\s*(?:,|and|to|\\u2013|-)\\s*(?:[0-9]{1,2}(?:st|nd|rd|th)?\\s+)?(?:${MONTH})\\s+)([0-9]{4})\\b`, 'gi'), '$1 $3$2$3')
  return [...Array.from(spread.matchAll(MONTH_YEAR), m => `${m[2]}-${String(monthNo(m[1])).padStart(2, '0')}`), ...Array.from(text.matchAll(/\b([0-9]{4})-([0-9]{2})-[0-9]{2}\b/g), m => `${m[1]}-${m[2]}`), ...Array.from(text.matchAll(/\b[0-9]{1,2}[/.]([0-9]{1,2})[/.]([0-9]{4})\b/g), m => `${m[2]}-${m[1].padStart(2, '0')}`)]
}
/** The days and months of `shown` that `told` does not give: days it never names; months it gives with another year only (`wrong`); months it names without a year (`months`). */
export function strangeDates(shown: string, told: string): { days: string[]; months: string[]; wrong: string[] } {
  const days = new Set(daysOf(told)), given = monthsOf(told), months = new Set(given), named = (m: number) => new RegExp(`\\b${MONTHS[m - 1]}\\b`, 'i').test(told)
  const words = (key: string) => `${Number(key.slice(3))} ${MONTHS[Number(key.slice(0, 2)) - 1]}`, inWords = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`
  // How often a month is named, and how often with a year: a month that stands without one may belong to any.
  const always = (m: number) => given.filter(g => Number(g.slice(5)) === m).length >= Array.from(told.matchAll(new RegExp(`\\b${MONTHS[m - 1]}\\b`, 'g'))).length
  const strange = Array.from(new Set(monthsOf(shown))).filter(m => !months.has(m)), known = strange.filter(m => named(Number(m.slice(5)))), wrong = known.filter(m => always(Number(m.slice(5))))
  return {
    days: [...Array.from(new Set(daysOf(shown))).filter(d => !days.has(d)).map(words), ...strange.filter(m => !named(Number(m.slice(5)))).map(inWords)],
    months: known.filter(m => wrong.indexOf(m) < 0).map(inWords), wrong: wrong.map(inWords),
  }
}
const DAY_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first', 'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh', 'twenty-eighth', 'twenty-ninth', 'thirtieth', 'thirty-first']
const DAY = DAY_WORDS.slice().reverse().map(d => d.replace('-', '[ -]')).join('|'), dayNo = (d: string): number => DAY_WORDS.indexOf(d.toLowerCase().replace(' ', '-')) + 1
const DAY_OF = new RegExp(`\\b(?:the )?(${DAY})(?: day)?(?: of)? (${MONTH})\\b`, 'g'), DAY_AFTER = new RegExp(`\\b(${MONTH})(?: the)? (${DAY})\\b`, 'g')
const YEAR_AFTER = new RegExp(`\\b(${MONTH})(?: of| in|,)? ((?:nineteen|twenty|two thousand)(?:[ -](?:and|oh|[a-z]+(?:teen|ty)|ten|eleven|twelve|one|two|three|four|five|six|seven|eight|nine)){0,3})\\b`, 'g')
/** A spoken line with its dates in digits: "on the ninth of May" is 9 May, "in March twenty twenty-six" is March 2026. */
export const datesInDigits = (line: string): string => line.replace(DAY_OF, (_m, d, m) => `${dayNo(d)} ${m}`).replace(DAY_AFTER, (_m, m, d) => `${dayNo(d)} ${m}`)
  .replace(YEAR_AFTER, (all, m, y) => { const n = spokenNumbers(y)[0]; return n && n.value >= 1500 && n.value <= 2100 ? `${m} ${n.value}` : all })
/** The place in time of an event's or a period's label: [year, month, day], as far as it says them. */
export function momentOf(label: string): number[] {
  const year = /(?:\b|FY)(1[5-9][0-9]{2}|20[0-9]{2})\b/.exec(label)?.[1]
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
