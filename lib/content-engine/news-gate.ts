// The gate's extra checks of a news item (release D1a): facts rest on official sources, opinion stands in one place and
// says so, no word of investment advice, no accusation without the official source that made it, persons with their public
// roles, absolute dates, short true quotations. The sections, their blocks and word ranges are checked like a note's by the
// gate itself. What a rule cannot know is flagged for the person who signs. Called by runGate; never throws.
import { LESSON_LIMITS } from './blueprints/course-lesson'
import { NEWS_BLOCKS, NEWS_LIMITS } from './blueprints/news'
import { blocksToText, isRecord, validateBlocks } from './blocks'
import { designKey } from './design-gate'
import { amountsOf, citedSources, copiedShare, copiesRun, lookAlikeCitations } from './lesson-gate'
import type { Block, CheckId, CompiledPrompt, Severity } from './types'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

const FIELDS = ['personsNamed', 'sourcesCited', 'sections']
const AT = 'news.sections'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** What is invested in. A company's own purchase of its shares is a fact and is only flagged; advice is refused. */
const ASSET = '(?:shares?|stocks?|bonds?|gilts?|coins?|tokens?|crypto(?:currency|currencies)?|bitcoin|funds?|securities|equities|options|futures)'
const ADVICE: readonly RegExp[] = [
  new RegExp(`\\b(?:should|must|ought to|may want to|might want to|could consider|now is the time to|time to|a good moment to|we would|we recommend|you can|worth)\\s+(?:to\\s+)?(?:buy(?:ing)?|sell(?:ing)?|hold(?:ing)?|avoid(?:ing)?|short(?:ing)?|invest(?:ing)?|accumulat(?:e|ing))\\b[^.!?]{0,60}`, 'i'),
  /\b(?:undervalued|overvalued|under-valued|over-valued|underpriced|overpriced|price targets?|target price|buying opportunity|strong buy|good buy|safe bet|safe investment|good investment|great investment|must-have)\b/i,
  new RegExp(`\\b${ASSET}\\b[^.!?]{0,25}\\b(?:is|are|look|looks|seem|seems)\\s+(?:\\w+\\s+)?(?:cheap|expensive|a bargain|attractive)\\b`, 'i'),
  new RegExp(`\\b(?:investors|shareholders|readers|savers)\\s+(?:should|must|ought to|would do well to|would be wise to)\\b`, 'i'),
]
const TRADE = new RegExp(`\\b(?:buy|buying|sell|selling|hold|holding)\\s+(?:\\w+\\s+){0,2}${ASSET}\\b`, 'i')
const WRONG = /\b(?:fraud(?:s|ulent(?:ly)?|sters?)?|misled|mislead(?:s|ing)?|deceiv(?:e|es|ed|ing)|deception|lied|lying to|crimes?|criminal(?:s|ly)?|illegal(?:ly)?|unlawful(?:ly)?|cook(?:ed|ing) the books|falsif(?:y|ied|ies|ication)|bribe(?:s|d|ry)?|corrupt(?:ion)?|embezzle(?:d|ment)?|launder(?:ed|ing)|theft|stole|stolen|cheat(?:ed|ing)?|scams?|sham|misconduct|cover-?up|breach(?:ed|es)?|violat(?:ed|es|ions?)|guilty|convicted|manipulat(?:ed|ion|ing)|misstat(?:ed|ements?)|dishonest(?:y|ly)?|negligen(?:t|ce))\b/i
const RELATIVE = /\b(?:yesterday|tomorrow|tonight|(?:this|last|next)\s+(?:week|month|night|morning|evening|afternoon|quarter|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:a|two|three|several|few)\s+(?:days|weeks|months)\s+ago|in recent (?:days|weeks|months))\b/i
const LOOSE = /\b(?:today|recently|currently|(?:this|last|next) year|so far this)\b/i
const OPINION = /\b(?:we (?:think|believe|expect|read|suspect|see)|in our (?:view|opinion)|our (?:view|reading|opinion)|arguably|(?:good|bad|excellent|poor|terrible) news)\b/i
const QUOTED = /[\u201c"]([^\u201c\u201d"]{2,1200})[\u201d"]/g
/** Two or three capitalised words, then a word that only a person does. */
const SPEAKER = /\b([A-Z][a-z]+(?:[ -][A-Z][a-z']+){1,2}),?\s+(?:who\s+)?(?:said|told|added|resigned|stepped down|retired|joined|warned|argued|wrote)\b/g
const CITE = /\[(s[0-9]+)\]/g

function sentencesOf(text: string): string[] {
  // A citation belongs to the sentence it follows: "… fell by 4%. [s1]" is read as one sentence.
  return text.replace(/([.!?]["\u201d]?)\s*((?:\[s[0-9]+\])+)/g, '$2$1').split(/(?<=[.!?]["\u201d]?)\s+(?=[A-Z0-9"\u201c])|\n+/).map(s => s.trim()).filter(Boolean)
}
/** The sentence that holds a quotation: a full stop inside the quotation ends nothing. */
function sentenceRound(text: string, at: number, length: number): string {
  const before = text.slice(0, at), after = text.slice(at + length)
  const start = Math.max(0, ...Array.from(before.matchAll(/[.!?]["\u201d]?(?:\s*\[s[0-9]+\])*\s/g), m => (m.index ?? 0) + m[0].length))
  const end = /[.!?](?:\s*\[s[0-9]+\])*(?=\s|$)/.exec(after)
  return text.slice(start, at + length + (end ? end.index + end[0].length : after.length))
}
function citedIn(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(CITE), m => m[1])))
}
/** "2027-03-03" as a person writes it: "3 March 2027". */
export function newsDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** Checks the "news" part of an answer, its title and its summary, against the sources its brief gives. */
export function checkNews(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title?: unknown, summary?: unknown): void {
  const error = (check: CheckId, message: string, path = AT) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path = AT) => add(check, 'warning', message, path)
  const L = NEWS_LIMITS
  const news = compiled.brief.news
  const sources = compiled.brief.sources ?? []
  if (!news) return
  const official = new Set(sources.filter((_, i) => news.kinds[i] === 'official').map(s => s.id))
  const kept = sources.map(s => s.id)

  for (const key of Object.keys(part)) if (FIELDS.indexOf(key) < 0) error('news.shape', `The item has an unexpected field "${key.slice(0, 40)}".`, 'news')
  for (const key of FIELDS) if (!(key in part)) error('news.shape', `The item is missing its "${key}" field.`, 'news')

  const sections = new Map<string, Block[]>()
  if (Array.isArray(part.sections)) for (const raw of part.sections) if (isRecord(raw) && typeof raw.id === 'string') sections.set(raw.id, validateBlocks(raw.blocks, 'news').blocks)
  sections.forEach((blocks, id) => {
    const odd = blocks.find(b => NEWS_BLOCKS.indexOf(b.type) < 0)
    if (odd) error('news.shape', `Section "${id.slice(0, 40)}" holds a ${odd.type} block; a news item uses only ${NEWS_BLOCKS.join(', ')}.`)
  })
  const textOf = (id: string) => blocksToText(sections.get(id) ?? [])
  const body = Array.from(sections.entries()).filter(([id]) => id !== 'sources-used')
  const bodyText = body.map(([, blocks]) => blocksToText(blocks)).join('\n')
  const head = [typeof title === 'string' ? title : '', typeof summary === 'string' ? summary : '']

  // The title: short, and not a riddle.
  if (head[0].trim().length > L.titleChars) error('news.shape', `The title is ${head[0].trim().length} characters; it must be at most ${L.titleChars}.`, 'title')
  if (/[?!]/.test(head[0])) warn('news.shape', 'The title asks or exclaims; it should say what happened.', 'title')

  // ── Sources ──
  const cited = citedSources(part.sections)
  for (const id of cited) if (kept.indexOf(id) < 0) error('news.sources', `The item cites [${id}], which is not one of the sources given.`)
  for (const odd of lookAlikeCitations(bodyText, kept.length).slice(0, 3)) error('news.sources', `A citation is written "${odd.slice(0, 40)}"; write each source as its own id in square brackets, like [s1][s2].`)
  if (cited.length > L.cited) error('news.sources', `The item cites ${cited.length} sources; it may cite at most ${L.cited}.`)
  const list = part.sourcesCited
  if (!Array.isArray(list) || !list.every(x => typeof x === 'string')) { if ('sourcesCited' in part) error('news.shape', '"sourcesCited" must be a list of source ids.', 'news.sourcesCited') }
  else if (list.length !== cited.length || cited.some(id => list.indexOf(id) < 0)) warn('news.sources', `"sourcesCited" does not list exactly the sources cited in the text (${cited.length ? cited.join(', ') : 'none'}); the text's citations are the ones kept.`, 'news.sourcesCited')
  const listed = (sections.get('sources-used') ?? []).map(b => (b.type === 'paragraph' ? (/^\[(s[0-9]+)\]/.exec(b.text.trim()) ?? [])[1] ?? '' : ''))
  if (listed.length > 0 && listed.indexOf('') >= 0) error('news.sources', 'Every paragraph of "sources-used" must start with a source id in square brackets, like [s1].')
  else if (listed.length > 0 && (listed.length !== cited.length || cited.some(id => listed.indexOf(id) < 0))) error('news.sources', `"sources-used" must list exactly the sources cited in the text (${cited.length ? cited.join(', ') : 'none'}), each once.`)
  // Every block that states facts in "what happened" rests on an official source.
  const happened = sections.get('what-happened') ?? []
  happened.forEach((block, i) => {
    if (block.type === 'heading') return
    const ids = citedIn(blocksToText([block]))
    if (ids.length === 0) error('news.sources', `Part ${i + 1} of "what-happened" cites no source; every part of it cites an official one.`)
    else if (!ids.some(id => official.has(id))) error('news.sources', `Part ${i + 1} of "what-happened" rests on the press alone (${ids.join(', ')}); cite the official source, or leave it out.`)
  })
  // Elsewhere: a paragraph with a figure or a date needs a source; one that rests on the press alone is shown.
  for (const [id, blocks] of body) {
    if (id === 'what-happened') continue
    for (const block of blocks) {
      if (block.type === 'heading') continue
      const text = blocksToText([block]), ids = citedIn(text)
      if (ids.length === 0 && /[0-9]/.test(text)) warn('news.sources', `A part of "${id.slice(0, 40)}" gives a figure or a date and cites no source: "${text.slice(0, 80)}".`)
      else if (ids.length > 0 && !ids.some(x => official.has(x))) warn('news.sources', `A part of "${id.slice(0, 40)}" rests on the press alone (${ids.join(', ')}); check that it states no fact on that ground.`)
    }
  }
  // Figures: a number that stands in no source given.
  const known = new Set(sources.reduce<number[]>((all, s) => all.concat(amountsOf(`${s.title} ${s.passage}`)), []))
  const strange = Array.from(new Set(amountsOf(bodyText.replace(CITE, ' ')))).filter(n => !known.has(n) && !(n >= 0 && n <= 12 && Number.isInteger(n)))
  if (sources.length > 0) for (const n of strange.slice(0, 5)) warn('news.figures', `The figure ${n.toLocaleString('en-GB')} stands in no source given; check where it comes from (a sum of ours must be said to be one).`)

  // ── The day ──
  if (happened.length > 0 && textOf('what-happened').indexOf(newsDay(news.happenedOn)) < 0) error('news.dates', `"what-happened" does not give the day of the event as ${newsDay(news.happenedOn)}.`)
  for (const s of [...head, ...sentencesOf(bodyText)]) {
    const rel = RELATIVE.exec(s.replace(QUOTED, ' '))
    if (rel) error('news.dates', `"${rel[0]}" will be wrong when the item is read later; give the date: "${s.slice(0, 80)}".`)
    else { const loose = LOOSE.exec(s.replace(QUOTED, ' ')); if (loose) warn('news.dates', `"${loose[0]}" depends on the day of reading; consider a date: "${s.slice(0, 80)}".`) }
  }

  // ── Opinion in its own place ──
  if (sections.has('our-reading')) {
    const reading = (sections.get('our-reading') ?? []).filter(b => b.type !== 'heading')
    if (reading.length > 0 && !/^\W*our reading\b/i.test(blocksToText([reading[0]]).trim())) error('news.reading', '"our-reading" must open with the words "Our reading", so that a reader knows whose opinion it is.')
    if (citedIn(textOf('our-reading')).length === 0) error('news.reading', '"our-reading" cites no source; name the facts it rests on.')
  }
  for (const [id, blocks] of body) {
    if (id === 'our-reading') continue
    const hit = OPINION.exec(blocksToText(blocks).replace(QUOTED, ' '))
    if (hit) add('news.reading', id === 'what-happened' ? 'error' : 'warning', `"${id.slice(0, 40)}" holds an opinion ("${hit[0]}"); opinion stands only in "our-reading".`, AT)
  }

  // ── No investment advice, no accusation without its source ──
  const said = [...head.map(text => ({ text, head: true })), ...sentencesOf(bodyText).map(text => ({ text, head: false }))]
  for (const { text, head: top } of said) {
    const advice = ADVICE.map(p => p.exec(text)).find(Boolean)
    if (advice) error('news.advice', `Reads as investment advice ("${advice[0].trim().slice(0, 60)}"); say what the event means for the accounts and the risks instead.`)
    else { const trade = TRADE.exec(text); if (trade) warn('news.advice', `Speaks of a trade in an investment ("${trade[0].slice(0, 60)}"); check that it reports a fact and advises nobody.`) }
    const wrong = WRONG.exec(text)
    if (!wrong) continue
    if (top) error('news.fairness', `The title or the summary uses "${wrong[0]}"; a word for wrongdoing stands only in the text, beside the official source that used it.`)
    else if (!citedIn(text).some(id => official.has(id))) error('news.fairness', `"${wrong[0]}" stands in a sentence without an official source: "${text.slice(0, 100)}".`)
    else warn('news.fairness', `"${wrong[0]}": check that the official source says so, and that the sentence tells an allegation from a finding: "${text.slice(0, 100)}".`)
  }

  // ── Persons ──
  const people = part.personsNamed
  const names: string[] = []
  if (!Array.isArray(people) || people.length > L.persons || !people.every(p => isRecord(p) && Object.keys(p).sort().join(',') === 'name,role' && typeof p.name === 'string' && p.name.trim() !== '' && p.name.length <= L.personChars && typeof p.role === 'string' && p.role.trim() !== '' && p.role.length <= L.roleChars)) {
    if ('personsNamed' in part) error('news.shape', `"personsNamed" must be a list of at most ${L.persons}, each exactly a name and a role (an empty list when nobody is named).`, 'news.personsNamed')
  } else for (const { name, role } of people as { name: string; role: string }[]) {
    names.push(name)
    const inIt = sentencesOf(bodyText).filter(s => designKey(s).indexOf(designKey(name)) >= 0)
    if (inIt.length === 0) error('news.persons', `"personsNamed" lists ${name.slice(0, 60)}, who is not named in the text.`, 'news.personsNamed')
    else if (!inIt.some(s => designKey(s).indexOf(designKey(role)) >= 0)) error('news.persons', `${name.slice(0, 60)} is named without the role ("${role.slice(0, 60)}") in the same sentence.`)
    else warn('news.persons', `${name.slice(0, 60)} is named, as ${role.slice(0, 60)}: check that the name is needed and the role is right.`)
  }
  for (const m of Array.from(bodyText.matchAll(SPEAKER)).slice(0, 5)) if (!names.some(n => designKey(m[1]).indexOf(designKey(n)) >= 0 || designKey(n).indexOf(designKey(m[1])) >= 0)) warn('news.persons', `"${m[1]}" reads like a person and is not in "personsNamed"; if it is one, add the role.`)

  // ── Quotations ──
  const quotedFrom = new Map<string, number>()
  for (const [, blocks] of body) for (const block of blocks) { const text = blocksToText([block]); for (const q of Array.from(text.matchAll(QUOTED))) {
    const words = designKey(q[1].replace(CITE, ' ')), n = words.split(' ').filter(Boolean).length
    if (n <= L.quotedTermWords) continue
    if (n >= L.quoteWords) error('news.quotes', `A quotation has ${n} words; it must have fewer than ${L.quoteWords}: "${q[1].slice(0, 60)}".`)
    const from = sources.find(x => designKey(x.passage).indexOf(words) >= 0)
    if (!from) error('news.quotes', `A quotation stands in no source word for word: "${q[1].slice(0, 80)}".`)
    else {
      if (citedIn(sentenceRound(text, q.index ?? 0, q[0].length)).indexOf(from.id) < 0) error('news.quotes', `The quotation "${q[1].slice(0, 60)}" is from ${from.id}, which its sentence does not cite.`)
      quotedFrom.set(from.id, (quotedFrom.get(from.id) ?? 0) + 1)
    }
  } }
  quotedFrom.forEach((n, id) => { if (n > 1) error('news.quotes', `Source ${id} is quoted ${n} times; quote it once and say the rest in your own words.`) })

  // ── Own words ──
  const own = bodyText.replace(QUOTED, ' \u2022 ')
  for (const s of sources) {
    const n = designKey(s.passage).split(' ').length
    if (n < LESSON_LIMITS.copiedRunFloor) continue
    if (copiesRun(own, s.passage, Math.min(LESSON_LIMITS.copiedRunWords, n))) error('news.own-words', `The item repeats ${LESSON_LIMITS.copiedRunWords} words or more of source ${s.id}; say it in your own words.`)
    else if (n >= LESSON_LIMITS.sharePassageWords && copiedShare(own, s.passage, LESSON_LIMITS.shareRunWords) > LESSON_LIMITS.shareLimit) error('news.own-words', `The item repeats more than a quarter of the passage of source ${s.id} in pieces; say it in your own words.`)
    else if (copiesRun(own, s.passage, LESSON_LIMITS.flaggedRunWords)) warn('news.own-words', `The item repeats ${LESSON_LIMITS.flaggedRunWords} words or more of source ${s.id} word for word; check that it is said in our own words.`)
  }
}
