// The gate's checks of a film script (C6, D2): its shape, its acts, what stands on the screen beside its source, what a voice can say,
// and the rules a news item is held to. Every text people meet is held to them: the title, the question, the thumbnail, the tags and the
// summary too (VF2). Whether a sentence tells its material rightly is for the person who signs. Called by runGate; it only adds
// findings and never throws.
import { EVIDENCE, FILM_ELEMENTS, FILM_LAYOUTS, FILM_LIMITS as L, filmSources, filmSpec, type FilmLayout } from './blueprints/film-script'
import { countWords, isRecord } from './blocks'
import { FIGURE_IN_WORDS, comparedAnew, datesInDigits, directionAt, fitOf, miscounted, nearAbout, numbersIn, outOfOrder, periodFits, saidBy, sideAt, spokenAgainst, spokenAsShown, spokenNumbers, strangeDates, toldOf, turnedRound, wordsOnly, wrongSide, type FilmNumber } from './film-facts'
import { chartOf } from './film-figures'
import { copiesRun } from './lesson-gate'
import { designKey } from './design-gate'
import { cutQuotation, properNames, quotationsOf, quotes, sentenceRisks, speakerBeside, type FilmPlace } from './news-gate'
import { DIGIT, DOTTED, LINK, MARKS, SYMBOL, visualIn } from './script-gate'
import type { CheckId, CompiledPrompt, Severity } from './types'
import { FAR_OVER, FAR_UNDER } from './word-limits'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void
export interface FilmResult { texts: { path: string; text: string }[]; words: number; scenes: number; elements: number }

const FIELDS = ['question', 'thumbnailText', 'description', 'tags', 'scenes']
const SCENE_FIELDS = ['id', 'layout', 'reading', 'kicker', 'heading', 'subheading', 'sources', 'elements', 'narration']
const ELEMENT_FIELDS = ['cue', 'title', 'text']
const isText = (v: unknown): v is string => typeof v === 'string'
/** A number as a finding names it: a year without a comma, an amount with one. */
const said = (n: FilmNumber): string => (n.unit === '' || n.unit === 'things' ? n.value.toLocaleString('en-GB', { useGrouping: n.value >= 2100 || n.value < 1500 }) : n.shown)
/** Days that everybody's calendar names: they are no persons. */
const FEASTS = /\b(?:New Year(?:['\u2019]s (?:Day|Eve))?|Christmas (?:Day|Eve)|Boxing Day|Easter (?:Monday|Sunday)|Good Friday|Black Friday)\b/g
/** A small whole number may count things in plain words ("three levers"); never money, a share or a figure of the evidence. */
const counts12 = (n: FilmNumber): boolean => (n.unit === '' || n.unit === 'things') && n.value >= 0 && n.value <= 12 && Number.isInteger(n.value)

export function checkFilm(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title: unknown, summary?: unknown): FilmResult {
  const result: FilmResult = { texts: [], words: 0, scenes: 0, elements: 0 }
  const film = compiled.brief.film
  if (!film) return result
  const S = filmSpec(compiled.brief), documentary = film.format === 'documentary'
  const known = new Map(filmSources(film.materials).map(s => [s.id, s] as const))
  const material = film.materials.map(m => `${m.title}\n${m.text}`).join('\n')
  const hasNews = film.materials.some(m => m.kind === 'news'), all = toldOf(material), allKey = all.key, taught = film.materials.filter(m => m.kind === 'note').map(m => `${m.title}\n${m.text}`).join('\n')
  /** What ONE source says: of a published item, the sentences that rest on it. */
  const byId = new Map(filmSources(film.materials).map(s => [s.id, s.published ? saidBy(s.text, s.id) : s.text] as const))
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)
  const fields = (raw: Record<string, unknown>, names: readonly string[], label: string, path: string) => {
    for (const key of names) if (!(key in raw)) error('script.scenes', `${label}: is missing its "${key}" field.`, path)
    for (const key of Object.keys(raw)) if (names.indexOf(key) < 0) error('script.scenes', `${label}: has an unexpected field "${key.slice(0, 40)}".`, path)
  }
  const risks = (label: string, text: string, place: FilmPlace, path: string) => { for (const r of sentenceRisks(text, material, place)) add(r.check, r.severity, `${label}: ${r.message}.`, path) }
  /** The figures and the dates of a text people meet beside the film: each stands somewhere in the texts it is made from. */
  const beside = (label: string, text: string, path: string) => {
    risks(label, text, { head: true, news: hasNews, taught }, path)
    const read = numbersIn(text)
    for (const n of read.numbers) {
      const other = miscounted(n, all.numbers)
      if (n.year ? !all.years.has(n.value) : !counts12(n) && !fitOf(n, all.numbers) && !nearAbout(n, all.numbers)) error('news.figures', `${label}: gives ${said(n)}, which stands nowhere in the material.`, path)
      else if (counts12(n) && other) error('news.figures', `${label}: gives ${n.shown} (${n.things[0]}), and the material counts ${other.shown}.`, path)
      else if (!n.year && !counts12(n) && fitOf(n, all.numbers) === 'bare') warn('news.figures', `${label}: gives ${said(n)}${n.things.length ? ` (${n.things[0]})` : ''}; the text has this number, and may be counting something else. Read the text and check.`, path)
      else if (wrongSide(n, all.numbers)) error('news.figures', `${label}: gives ${said(n)} as a ${n.side}, and the material tells it as a ${n.side === 'loss' ? 'profit' : 'loss'}.`, path)
      else if (turnedRound(n, all.numbers)) error('news.figures', `${label}: gives ${said(n)} as a ${n.dir > 0 ? 'rise' : 'fall'}, and the material tells it as a ${n.dir > 0 ? 'fall' : 'rise'}.`, path)
    }
    // A figure in words is held to the texts like one in digits; only one that says it is rounded may be near.
    for (const n of spokenNumbers(wordsOnly(text))) {
      const far = spokenAgainst(n, all), exact = n.year || n.about || (!n.great && !n.percent && n.value <= 12) || fitOf(spokenAsShown(n), all.numbers) !== null
      if (far === 'side') error('news.figures', `${label}: gives "${n.words}" as a ${n.side}, and the material tells it as a ${n.side === 'loss' ? 'profit' : 'loss'}.`, path)
      else if (far === 'turned') error('news.figures', `${label}: gives "${n.words}" as a ${n.dir > 0 ? 'rise' : 'fall'}, and the material tells it as a ${n.dir > 0 ? 'fall' : 'rise'}.`, path)
      else if (far === 'far' || !exact) error('news.figures', `${label}: gives "${n.words}", which stands nowhere in the material.`, path)
    }
    for (const p of read.periods) if (!periodFits(p, all)) error('news.dates', `${label}: gives ${p.shown}, a time that stands nowhere in the material.`, path)
    const anew = comparedAnew(text, all)
    if (anew) error('news.figures', `${label}: says "${anew.slice(0, 60)}", a comparison that the material neither makes nor bears out.`, path)
    for (const name of [...read.names, ...read.odd]) if (!allKey.includes(` ${designKey(name)} `)) error('news.figures', `${label}: gives "${name.slice(0, 40)}", which stands nowhere in the material.`, path)
    const odd = strangeDates(datesInDigits(text), material)
    for (const d of [...odd.days, ...odd.wrong]) error('news.dates', `${label}: gives ${d}, a date that stands nowhere in the material.`, path)
    for (const d of odd.months) warn('news.dates', `${label}: gives ${d}; the material names the month and not together with this year. Check it.`, path)
  }
  /** A text of the screen; the empty text is allowed unless it is required. */
  const screen = (value: unknown, path: string, label: string, max: number, required: boolean): string => {
    if (!isText(value)) { error('script.scenes', `${label} must be text.`, path); return '' }
    const words = countWords(value)
    if (required && value.trim() === '') error('script.screen', `${label} is empty.`, path)
    if (words > max) error('script.screen', `${label} has ${words} words; at most ${max} fit on the screen.`, path)
    if (MARKS.test(value)) error('script.screen', `${label} contains an asterisk, < or >; a text of the screen has no marks.`, path)
    if (value.trim() !== '') result.texts.push({ path, text: value })
    return value
  }

  // ── The texts beside the film ──
  fields(part, FIELDS, 'The film', 'film')
  if (isText(title)) {
    if (title.trim().length > L.titleChars) error('script.upload', `The title is ${title.trim().length} characters; a video's title has at most ${L.titleChars}.`, 'title')
    beside('The title', title, 'title')
  }
  if (isText(summary)) beside('The summary', summary, 'summary')
  if ('question' in part) {
    const q = part.question
    if (!isText(q) || q.trim() === '' || countWords(q) > L.questionWords || !/\?$/.test(q.trim())) error('script.scenes', `"question" must be one question of at most ${L.questionWords} words that ends with a question mark.`, 'film.question')
    else { if (MARKS.test(q)) error('script.screen', 'The question contains an asterisk, < or >.', 'film.question'); beside('The question', q, 'film.question'); result.texts.push({ path: 'film.question', text: q }) }
  }
  if ('thumbnailText' in part) {
    const t = part.thumbnailText
    if (!isText(t) || t.trim() === '' || countWords(t) > L.thumbnailWords || MARKS.test(t)) error('script.upload', `The thumbnail text must be 1 to ${L.thumbnailWords} words without marks.`, 'film.thumbnailText')
    else { beside('The thumbnail text', t, 'film.thumbnailText'); result.texts.push({ path: 'film.thumbnailText', text: t }) }
  }
  if ('description' in part) {
    const d = part.description
    if (!isText(d)) error('script.upload', 'The description must be text.', 'film.description')
    else {
      const words = countWords(d)
      if (words < S.descriptionWords.min || words > S.descriptionWords.max) warn('script.upload', `The description has ${words} words; it should have ${S.descriptionWords.min} to ${S.descriptionWords.max}.`, 'film.description')
      if (LINK.test(d)) error('script.upload', 'The description contains a link; leave links out (the site adds them).', 'film.description')
      if (MARKS.test(d)) error('script.upload', 'The description contains an asterisk, < or >.', 'film.description')
      // That a film has a reading of ours may be announced; what we read may not.
      beside('The description', d.replace(/\bour (?:own )?reading (?:is (?:marked|said|labelled|kept)|stands|has its own)\b/gi, 'it is marked'), 'film.description')
      result.texts.push({ path: 'film.description', text: d })
    }
  }
  if ('tags' in part) {
    const tags = part.tags
    if (!Array.isArray(tags) || !tags.every(t => isText(t) && t.trim() !== '')) error('script.upload', 'tags must be a list of texts.', 'film.tags')
    else {
      if (tags.length < L.tags.min || tags.length > L.tags.max) warn('script.upload', `There are ${tags.length} tags; there should be ${L.tags.min} to ${L.tags.max}.`, 'film.tags')
      tags.forEach((t: string, i: number) => {
        if (t.trim().length > L.tagChars) error('script.upload', `Tag ${i + 1} has ${t.trim().length} characters; at most ${L.tagChars}.`, `film.tags[${i}]`)
        if (MARKS.test(t) || LINK.test(t)) error('script.upload', `Tag ${i + 1} contains a mark or a link.`, `film.tags[${i}]`)
        beside(`Tag ${i + 1}`, t, `film.tags[${i}]`)
        result.texts.push({ path: `film.tags[${i}]`, text: t })
      })
      const total = tags.reduce((n: number, t: string) => n + t.trim().length + 1, -1)
      if (total > L.tagsTotalChars) error('script.upload', `The tags have ${total} characters in all; at most ${L.tagsTotalChars}.`, 'film.tags')
    }
  }

  // ── The scenes ──
  const scenes = part.scenes
  if (!Array.isArray(scenes)) { if ('scenes' in part) error('script.scenes', 'The film needs a list of scenes.', 'film.scenes'); return result }
  result.scenes = scenes.length
  if (scenes.length < S.scenes.min || scenes.length > S.scenes.max) error('script.scenes', `There are ${scenes.length} scenes; this film has ${S.scenes.min} to ${S.scenes.max}.`, 'film.scenes')
  const used = new Set<string>(), layouts: string[] = [], counts: number[] = [], spoken: string[] = [], quotedFrom = new Map<string, number>()
  let ours = 0
  scenes.forEach((raw, i) => {
    const path = `film.scenes[${i}]`, label = `Scene ${i + 1}`
    if (!isRecord(raw)) { layouts.push(''); error('script.scenes', `${label}: must be a scene object.`, path); return }
    fields(raw, SCENE_FIELDS, label, path)
    if ('id' in raw && raw.id !== i + 1) error('script.scenes', `${label}: its id should be ${i + 1}.`, `${path}.id`)
    const layout = isText(raw.layout) && (FILM_LAYOUTS as readonly string[]).indexOf(raw.layout) >= 0 ? raw.layout as FilmLayout : null
    layouts.push(layout ?? '')
    if ('layout' in raw && !layout) error('script.scenes', `${label}: its layout must be one of ${FILM_LAYOUTS.join(', ')}.`, `${path}.layout`)
    if ('reading' in raw && typeof raw.reading !== 'boolean') error('script.scenes', `${label}: "reading" must be true or false.`, `${path}.reading`)
    const reading = raw.reading === true
    if (reading) ours++
    if (reading && layout && (EVIDENCE.indexOf(layout) >= 0 || layout === 'title_card' || layout === 'act_card')) error('news.reading', `${label}: a ${layout} shows facts and cannot be our reading.`, `${path}.reading`)

    // The sources of the scene
    const list = Array.isArray(raw.sources) ? raw.sources : []
    if ('sources' in raw && (!Array.isArray(raw.sources) || !list.every(isText))) error('script.scenes', `${label}: "sources" must be a list of ids.`, `${path}.sources`)
    const ids = list.filter(isText)
    for (const id of ids) if (!known.has(id)) error('news.sources', `${label}: names the source "${id.slice(0, 20)}", which MATERIAL does not give.`, `${path}.sources`)
    ids.forEach(id => used.add(id))
    if (new Set(ids).size !== ids.length) error('news.sources', `${label}: names a source twice.`, `${path}.sources`)
    const cited = ids.flatMap(id => { const s = known.get(id); return s ? [s] : [] })
    if (layout && EVIDENCE.indexOf(layout) >= 0 && cited.length === 0) error('news.sources', `${label}: shows a figure, a date or a quotation, and does not say which text it comes from.`, `${path}.sources`)

    const kicker = screen(raw.kicker, `${path}.kicker`, `${label}: the kicker`, L.kickerWords, false)
    const heading = screen(raw.heading, `${path}.heading`, `${label}: the heading`, L.headingWords, true)
    const under = screen(raw.subheading, `${path}.subheading`, `${label}: the subheading`, L.subheadingWords, false)

    // Elements and their cues
    const shown: { title: string; text: string }[] = []
    const lines = Array.isArray(raw.narration) ? raw.narration.length : 0
    if (!Array.isArray(raw.elements)) { if ('elements' in raw) error('script.scenes', `${label}: elements must be a list.`, `${path}.elements`) }
    else {
      result.elements += raw.elements.length
      let before = 0
      raw.elements.forEach((el, j) => {
        const at = `${path}.elements[${j}]`, eLabel = `${label}, element ${j + 1}`
        if (!isRecord(el)) { error('script.scenes', `${eLabel}: must be an object with cue, title and text.`, at); shown.push({ title: '', text: '' }); return }
        fields(el, ELEMENT_FIELDS, eLabel, at)
        if ('cue' in el && !(typeof el.cue === 'number' && Number.isInteger(el.cue) && el.cue > before && el.cue < lines)) error('script.cues', `${eLabel}: ${before + 1 < lines ? `it must appear with a spoken line from ${before + 1} to ${lines - 1} (its cue)` : 'no spoken line is left for it to appear with (its cue); give the scene another line'}.`, `${at}.cue`)
        if (typeof el.cue === 'number') before = Math.max(before, el.cue)
        const quote = layout === 'quotation'
        shown.push({ title: screen(el.title, `${at}.title`, `${eLabel}: the title`, L.elementTitleWords + (quote ? 6 : 0), layout !== null && EVIDENCE.indexOf(layout) >= 0),
          text: screen(el.text, `${at}.text`, `${eLabel}: the text`, quote ? L.quoteWords : L.elementTextWords, layout !== null && EVIDENCE.indexOf(layout) >= 0) })
      })
      if (layout) {
        const { min, max } = FILM_ELEMENTS[layout]
        if (shown.length < min || shown.length > max) error('script.screen', max === 0 ? `${label}: ${layout} holds only its heading and what is spoken; take its ${shown.length === 1 ? 'item' : 'items'} away.` : `${label}: has ${shown.length} ${shown.length === 1 ? 'item' : 'items'}; ${layout} has ${min === max ? min : `${min} to ${max}`}.`, `${path}.elements`)
      }
    }

    // What the evidence shows
    if (layout === 'bar_chart' || layout === 'line_chart') {
      const chart = chartOf(shown.map(e => e.text))
      if (!chart.ok) error('news.figures', `${label}, element ${chart.at + 1}: "${(shown[chart.at]?.text ?? '').slice(0, 40)}" ${chart.why}.`, `${path}.elements[${chart.at}].text`)
    }
    if (layout === 'key_figure') shown.forEach((e, j) => { if (e.text.trim() !== '' && !DIGIT.test(e.text)) error('news.figures', `${label}, element ${j + 1}: "${e.text.slice(0, 40)}" holds no figure in digits.`, `${path}.elements[${j}].text`) })
    if (layout === 'timeline' || layout === 'line_chart') {
      if (outOfOrder(shown.map(e => e.title)) >= 0) error('news.dates', layout === 'timeline' ? `${label}: the events of the timeline do not stand in their order.` : `${label}: the periods of the line do not stand in their order.`, `${path}.elements`)
      if (layout === 'timeline') shown.forEach((e, j) => { if (e.title !== '' && !DIGIT.test(e.title)) warn('news.dates', `${label}, element ${j + 1}: "${e.title.slice(0, 40)}" gives no date.`, `${path}.elements[${j}].title`) })
    }
    if (layout === 'quotation' && shown.length === 1) {
      if (cited.length !== 1) error('news.quotes', `${label}: a quotation names exactly the one source it comes from.`, `${path}.sources`)
      if (/["\u201c\u201d]/.test(shown[0].text)) error('news.quotes', `${label}: leave the quotation marks out; the site sets them.`, `${path}.elements[0].text`)
      else if (cited.length > 0 && !cited.some(s => quotes(s.text, shown[0].text))) error('news.quotes', `${label}: these words do not stand inside quotation marks in the material of its source.`, `${path}.elements[0].text`)
      else {
        const cut = cited.map(s => cutQuotation(s.text, shown[0].text)).find(Boolean)
        if (cut) error('news.quotes', `${label}: this quotation leaves out "${cut.slice(0, 80)}", which may turn its meaning round; give the whole sentence, or another quotation.`, `${path}.elements[0].text`)
        // Whose words they are is said in the material's own words.
        if (cited.length > 0 && !cited.some(s => speakerBeside(s.text, shown[0].text, shown[0].title) || designKey(shown[0].title).split(' ').some(w => w.length > 3 && ` ${designKey(s.line)} `.includes(` ${w} `)))) warn('news.quotes', `${label}: "${shown[0].title.slice(0, 60)}" is said to have spoken; the text does not name it beside these words. Check whose words they are.`, `${path}.elements[0].title`)
        for (const id of ids) quotedFrom.set(id, (quotedFrom.get(id) ?? 0) + 1)
      }
    }
    // Every figure and every date of the screen stands in the material that the scene names, counting the same thing. On a scene of plain
    // teaching a small whole number may count things, and a figure of another chosen text is only pointed out.
    const onScreen = [kicker, heading, under, ...shown.flatMap(e => [e.title, e.text])], evidence = layout !== null && EVIDENCE.indexOf(layout) >= 0
    const told = cited.map(s => `${s.line}\n${byId.get(s.id) ?? s.text}`).join('\n'), theirs = toldOf(told), theirKey = theirs.key, seen = new Set<string>()
    // An item is read whole for a rise or a fall: "Fall in profit" stands above "17%".
    const wayOf = (text: string): number => { const e = shown.find(x => x.text === text); return e ? Math.sign(directionAt(e.title, e.title.length, e.title.length)) : 0 }
    for (const text of onScreen) {
      const read = numbersIn(text)
      // "Part 2" is the film's own count of its parts.
      if (/^(?:part|act|step|chapter) [0-9]{1,2}$/i.test(text.trim())) continue
      for (const n of read.numbers) {
        const key = `${n.value}|${n.unit}|${n.things[0] ?? ''}`, way = n.dir === 0 ? wayOf(text) : n.dir
        const other = miscounted(n, (evidence ? theirs : all).numbers)
        if (turnedRound({ ...n, dir: way }, (evidence ? theirs : all).numbers)) error('news.figures', `${label}: shows ${said(n)} as a ${way > 0 ? 'rise' : 'fall'}, and the material tells it as a ${way > 0 ? 'fall' : 'rise'}.`, path)
        const near = shown.find(x => x.text === text), side = n.side || (near ? sideAt(near.title, near.title.length, near.title.length) : '')
        if (wrongSide({ ...n, side }, (evidence ? theirs : all).numbers)) error('news.figures', `${label}: shows ${said(n)} as a ${side}, and the material tells it as a ${side === 'loss' ? 'profit' : 'loss'}.`, path)
        if (!evidence && counts12(n) && other) warn('news.figures', `${label}: shows ${n.shown} (${n.things[0]}), and the material counts ${other.shown}. Check it.`, path)
        if (seen.has(key) || (!evidence && counts12(n))) continue
        seen.add(key)
        const fit = n.year ? (theirs.years.has(n.value) ? 'same' as const : null) : fitOf(n, theirs.numbers), any = fit ?? (n.year ? (all.years.has(n.value) ? 'same' as const : null) : fitOf(n, all.numbers))
        if (fit === 'bare') warn('news.figures', `${label}: shows ${said(n)}; the text has this number, and may be counting something else. Read the text and check.`, path)
        else if (fit === null && any === null) error('news.figures', all.numbers.some(t => t.value === n.value) ? `${label}: shows ${said(n)}, and the material gives ${n.value.toLocaleString('en-GB')} for something else (${all.numbers.find(t => t.value === n.value)?.shown}).` : `${label}: shows ${said(n)}, which stands nowhere in the material.`, path)
        else if (fit === null && evidence) error('news.figures', `${label}: shows ${said(n)}, which stands in the material of another source than the scene names.`, `${path}.sources`)
        else if (fit === null && cited.length > 0) warn('news.figures', `${label}: shows ${said(n)}, which stands in another of the chosen texts than the scene names.`, `${path}.sources`)
      }
      for (const name of [...read.names, ...read.odd]) if (!(evidence ? theirKey : allKey).includes(` ${designKey(name)} `)) error('news.figures', `${label}: shows "${name.slice(0, 40)}", which stands nowhere in the material${evidence ? ' of its source' : ''}.`, path)
      for (const p of read.periods) if (!periodFits(p, evidence ? theirs : all)) error('news.dates', `${label}: shows ${p.shown}, a time that stands nowhere in the material${evidence ? ' of its source' : ''}.`, path)
      const spelled = layout === 'quotation' ? [] : spokenNumbers(wordsOnly(text)), inWords = spelled.find(n => n.year || n.great || n.percent || (n.unit !== '' && n.unit !== 'things'))
      const strange = spelled.find(n => n !== inWords && !fitOf(spokenAsShown(n), (evidence ? theirs : all).numbers) && (n.value > 12 || spokenAgainst(n, all) !== null))
      if (strange) (strange.value > 12 ? error : warn)('news.figures', `${label}: shows "${strange.words}"${strange.things.length ? ` (${strange.things[0]})` : ''}, which stands nowhere in the material${evidence ? ' of its source' : ''}.`, path)
      if (inWords) error('news.figures', `${label}: writes a figure in words ("${inWords.words.slice(0, 40)}"); on the screen a figure stands in digits.`, path)
      else if (FIGURE_IN_WORDS.test(text) && layout !== 'quotation') error('news.figures', `${label}: writes a figure in words ("${(FIGURE_IN_WORDS.exec(text)?.[0] ?? '').slice(0, 40)}"); on the screen a figure stands in digits.`, path)
      const anew = layout === 'quotation' ? null : comparedAnew(text, all)
      if (anew) warn('news.figures', `${label}: says "${anew.slice(0, 60)}", a comparison that the material neither makes nor bears out by its figures. Check it.`, path)
      const odd = strangeDates(text, evidence ? told : material)
      for (const d of [...odd.days, ...(evidence ? odd.wrong : [])]) error('news.dates', `${label}: gives ${d}, a date that stands nowhere in the material${evidence ? ' of its source' : ''}.`, path)
      for (const d of [...odd.months, ...(evidence ? [] : odd.wrong)]) warn('news.dates', `${label}: gives ${d}; the material names the month and not together with this year. Check it.`, path)
      for (const name of properNames(text)) if (!allKey.includes(` ${designKey(name)} `) && layout !== 'title_card' && layout !== 'act_card') warn('news.sources', `${label}: names "${name.slice(0, 60)}", which the material does not. Check it.`, path)
    }
    const place: FilmPlace = { ours: reading, story: documentary && !evidence, ...(cited.length > 0 ? { own: told } : {}) }
    for (const [text, where] of [[kicker, `${path}.kicker`], [heading, `${path}.heading`], [under, `${path}.subheading`], ...shown.map((e, j) => [layout === 'quotation' ? e.title : `${e.title}. ${e.text}`, `${path}.elements[${j}]`])]) if (text.trim() !== '') risks(label, text, place, where)

    // The narration
    if (!Array.isArray(raw.narration)) { if ('narration' in raw) error('script.scenes', `${label}: narration must be a list of lines.`, `${path}.narration`); return }
    if (raw.narration.length === 0) error('script.narration', `${label}: has no narration.`, `${path}.narration`)
    raw.narration.forEach((line: unknown, j: number) => {
      const at = `${path}.narration[${j}]`, lLabel = `${label}, line ${j}`
      if (!isText(line) || line.trim() === '') { error('script.narration', `${lLabel}: must be spoken text.`, at); return }
      const words = countWords(line)
      result.words += words; counts.push(words)
      if (words > L.lineWords) error('script.narration', `${lLabel}: has ${words} words; one beat has at most ${L.lineWords}.`, at)
      if (DIGIT.test(line)) error('script.narration', `${lLabel}: contains a digit; write numbers as they are spoken.`, at)
      if (SYMBOL.test(line)) error('script.narration', `${lLabel}: contains a symbol such as £, % or /; write it as it is spoken.`, at)
      if (MARKS.test(line)) error('script.narration', `${lLabel}: contains an asterisk, < or >.`, at)
      if (DOTTED.test(line)) error('script.narration', `${lLabel}: writes an abbreviation with dots; write it in capitals with no dots (IFRS, EU).`, at)
      if (LINK.test(line)) error('script.narration', `${lLabel}: contains a web address; say "accounting body dot com".`, at)
      const visual = visualIn(line.toLowerCase().replace(/[‘’]/g, "'"))
      if (visual) error('script.audio', `${lLabel}: says "${visual}"; the sound of the film is heard without its picture too.`, at)
      risks(lLabel, line, place, at)
      // A voice rounds, so a spoken number is held to the texts roughly, and only pointed out.
      for (const n of spokenNumbers(line)) {
        const far = spokenAgainst(n, all)
        if (far === 'far') warn('news.figures', `${lLabel}: says "${n.words}"${n.things.length ? ` (${n.things[0]})` : ''}, and no figure of the material is near it. Check it.`, at)
        else if (far === 'side') error('news.figures', `${lLabel}: tells "${n.words}" as a ${n.side}, and the material tells it as a ${n.side === 'loss' ? 'profit' : 'loss'}.`, at)
        else if (far === 'turned') warn('news.figures', `${lLabel}: tells "${n.words}" as a ${n.dir > 0 ? 'rise' : 'fall'}, and the material tells it the other way round. Check it.`, at)
      }
      const odd = strangeDates(datesInDigits(line), material), anew = comparedAnew(line, all)
      for (const d of [...odd.days, ...odd.wrong, ...odd.months]) warn('news.dates', `${lLabel}: says ${d}, a date that the material does not give. Check it.`, at)
      if (anew) warn('news.figures', `${lLabel}: says "${anew.slice(0, 60)}", a comparison that the material neither makes nor bears out by its figures. Check it.`, at)
      for (const name of properNames(line.replace(FEASTS, ' '))) if (!allKey.includes(` ${designKey(name)} `)) warn('news.persons', `${lLabel}: names "${name.slice(0, 60)}", which the material does not. Check it.`, at)
      spoken.push(line)
      result.texts.push({ path: at, text: line })
    })
  })

  // ── The film as a whole ──
  // Other people's words: a few short quotations from one source, and no longer passage read out.
  quotedFrom.forEach((n, id) => { if (n > L.quotesFromOne) error('news.quotes', `Source ${id} is quoted in ${n} scenes; at most ${L.quotesFromOne}. Say the rest in our own words.`, 'film.scenes') })
  const aloud = spoken.join('\n')
  for (const m of film.materials) for (const q of quotationsOf(m.text)) if (countWords(q) > L.quoteWords && copiesRun(aloud, q, L.quoteWords + 1)) error('news.quotes', `The narrator reads out more than ${L.quoteWords} words of a quotation in "${m.title.slice(0, 60)}"; say it in our own words.`, 'film.scenes')
  if (layouts[0] !== 'title_card') error('script.scenes', 'Scene 1 must be the title card.', 'film.scenes[0]')
  layouts.forEach((l, i) => { if (i > 0 && l === 'title_card') error('script.scenes', `Scene ${i + 1}: only scene 1 is a title card.`, `film.scenes[${i}]`) })
  if (layouts.length > 1 && layouts[layouts.length - 1] !== 'checklist') error('script.scenes', 'The last scene must be a checklist: the answer, and what is worth keeping.', `film.scenes[${layouts.length - 1}]`)
  const acts = layouts.reduce<number[]>((all, l, i) => (l === 'act_card' ? [...all, i] : all), [])
  if (acts.length < S.acts.min || acts.length > S.acts.max) error('script.scenes', documentary ? `There are ${acts.length} act cards; a documentary has ${S.acts.min} to ${S.acts.max}.` : 'A news film has no act_card.', 'film.scenes')
  if (documentary && acts.length > 0) {
    if (acts[0] > 2) error('script.scenes', 'The first act card must be scene 2 or 3.', `film.scenes[${acts[0]}]`)
    acts.forEach((a, k) => { if ((acts[k + 1] ?? layouts.length - 1) - a < 3) error('script.scenes', `Act ${k + 1} has fewer than two scenes after its card.`, `film.scenes[${a}]`) })
  }
  const shown = layouts.filter(l => EVIDENCE.indexOf(l) >= 0).length
  if (shown < S.evidence) error('script.scenes', `${shown} ${shown === 1 ? 'scene shows' : 'scenes show'} evidence; this film needs at least ${S.evidence} (${EVIDENCE.join(', ')}).`, 'film.scenes')
  layouts.forEach((l, i) => { if (i > 1 && l !== '' && l === layouts[i - 1] && l === layouts[i - 2]) warn('script.screen', `Scene ${i + 1}: ${l} stands three times in a row; vary the pictures.`, `film.scenes[${i}]`) })
  if (!documentary && ours === 0) error('news.reading', 'No scene is our reading; a news film has at least one, marked as such.', 'film.scenes')
  // A round-up tells each of its items: the person chose them, and the page under the film names them all.
  if (film.format === 'news-round-up') film.materials.forEach(m => { if (!m.sources.some(s => used.has(s.id))) error('news.sources', `The item "${m.title.slice(0, 80)}" is told in no scene; a round-up tells every item it is made from.`, 'film.scenes') })
  if (counts.length > 0) {
    const average = result.words / counts.length
    if (average < L.lineAverage.min || average > L.lineAverage.max) warn('script.narration', `The lines average ${Math.round(average * 10) / 10} words; spoken lines average ${L.lineAverage.min} to ${L.lineAverage.max}.`, 'film.scenes')
  }
  if (result.words < FAR_UNDER * S.words.min || result.words > FAR_OVER * S.words.max) error('words.total', `The narration has ${result.words} words, far outside the ${S.words.min} to ${S.words.max} words asked for.`, 'film')
  else if (result.words < S.words.min || result.words > S.words.max) warn('words.total', `The narration has ${result.words} words; it should have ${S.words.min} to ${S.words.max}.`, 'film')
  return result
}
