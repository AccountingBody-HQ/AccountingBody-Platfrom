// The gate's checks of a film script (C6, D2): its shape, its acts, what stands on the screen beside its source, what a voice can say,
// and the rules a news item is held to. Whether a sentence tells its material rightly is for the person who signs. Called by runGate;
// it only adds findings and never throws.
import { EVIDENCE, FILM_ELEMENTS, FILM_LAYOUTS, FILM_LIMITS as L, filmSources, filmSpec, type FilmLayout } from './blueprints/film-script'
import { countWords, isRecord } from './blocks'
import { chartOf } from './film-figures'
import { amountsOf } from './lesson-gate'
import { quotes, sentenceRisks } from './news-gate'
import { DIGIT, DOTTED, LINK, MARKS, SYMBOL, visualIn } from './script-gate'
import type { CheckId, CompiledPrompt, Severity } from './types'
import { FAR_OVER, FAR_UNDER } from './word-limits'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void
export interface FilmResult { texts: { path: string; text: string }[]; words: number; scenes: number; elements: number }

const FIELDS = ['question', 'thumbnailText', 'description', 'tags', 'scenes']
const SCENE_FIELDS = ['id', 'layout', 'reading', 'kicker', 'heading', 'subheading', 'sources', 'elements', 'narration']
const ELEMENT_FIELDS = ['cue', 'title', 'text']
const isText = (v: unknown): v is string => typeof v === 'string'
const YEAR = /\b(1[5-9][0-9]{2}|20[0-9]{2})\b/

export function checkFilm(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title: unknown): FilmResult {
  const result: FilmResult = { texts: [], words: 0, scenes: 0, elements: 0 }
  const film = compiled.brief.film
  if (!film) return result
  const S = filmSpec(compiled.brief), documentary = film.format === 'documentary'
  const known = new Map(filmSources(film.materials).map(s => [s.id, s] as const))
  const material = film.materials.map(m => `${m.title}\n${m.text}`).join('\n')
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)
  const fields = (raw: Record<string, unknown>, names: readonly string[], label: string, path: string) => {
    for (const key of names) if (!(key in raw)) error('script.scenes', `${label}: is missing its "${key}" field.`, path)
    for (const key of Object.keys(raw)) if (names.indexOf(key) < 0) error('script.scenes', `${label}: has an unexpected field "${key.slice(0, 40)}".`, path)
  }
  const risks = (label: string, text: string, ours: boolean, path: string) => { for (const r of sentenceRisks(text, material, ours)) add(r.check, r.severity, `${label}: ${r.message}.`, path) }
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
    risks('The title', title, false, 'title')
  }
  if ('question' in part) {
    const q = part.question
    if (!isText(q) || q.trim() === '' || countWords(q) > L.questionWords || !/\?$/.test(q.trim())) error('script.scenes', `"question" must be one question of at most ${L.questionWords} words that ends with a question mark.`, 'film.question')
    else { if (MARKS.test(q)) error('script.screen', 'The question contains an asterisk, < or >.', 'film.question'); result.texts.push({ path: 'film.question', text: q }) }
  }
  if ('thumbnailText' in part) {
    const t = part.thumbnailText
    if (!isText(t) || t.trim() === '' || countWords(t) > L.thumbnailWords || MARKS.test(t)) error('script.upload', `The thumbnail text must be 1 to ${L.thumbnailWords} words without marks.`, 'film.thumbnailText')
    else result.texts.push({ path: 'film.thumbnailText', text: t })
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
      risks('The description', d.replace(/\bour (?:own )?reading (?:is (?:marked|said|labelled|kept)|stands|has its own)\b/gi, 'it is marked'), false, 'film.description')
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
  const layouts: string[] = [], counts: number[] = []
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
    if (new Set(ids).size !== ids.length) error('news.sources', `${label}: names a source twice.`, `${path}.sources`)
    const cited = ids.flatMap(id => { const s = known.get(id); return s ? [s] : [] })
    if (layout && EVIDENCE.indexOf(layout) >= 0 && cited.length === 0) error('news.sources', `${label}: shows evidence and names no source.`, `${path}.sources`)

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
        if ('cue' in el && !(typeof el.cue === 'number' && Number.isInteger(el.cue) && el.cue > before && el.cue < lines)) error('script.cues', `${eLabel}: its cue must be a whole number above ${before} and below ${lines}, the number of narration lines.`, `${at}.cue`)
        if (typeof el.cue === 'number') before = Math.max(before, el.cue)
        const quote = layout === 'quotation'
        shown.push({ title: screen(el.title, `${at}.title`, `${eLabel}: the title`, L.elementTitleWords + (quote ? 6 : 0), layout !== null && EVIDENCE.indexOf(layout) >= 0),
          text: screen(el.text, `${at}.text`, `${eLabel}: the text`, quote ? L.quoteWords : L.elementTextWords, layout !== null && EVIDENCE.indexOf(layout) >= 0) })
      })
      if (layout) {
        const { min, max } = FILM_ELEMENTS[layout]
        if (shown.length < min || shown.length > max) error('script.screen', `${label}: has ${shown.length} elements; ${layout} has ${min === max ? min : `${min} to ${max}`}.`, `${path}.elements`)
      }
    }

    // What the evidence shows
    if (layout === 'bar_chart' || layout === 'line_chart') {
      const chart = chartOf(shown.map(e => e.text))
      if (!chart.ok) error('news.figures', `${label}, element ${chart.at + 1}: "${(shown[chart.at]?.text ?? '').slice(0, 40)}" ${chart.why}.`, `${path}.elements[${chart.at}].text`)
    }
    if (layout === 'timeline') {
      const years = shown.map(e => YEAR.exec(e.title)?.[1]).filter((y): y is string => y !== undefined).map(Number)
      if (years.some((y, k) => k > 0 && y < years[k - 1])) error('news.dates', `${label}: the events of the timeline do not stand in their order.`, `${path}.elements`)
      shown.forEach((e, j) => { if (e.title !== '' && !DIGIT.test(e.title)) warn('news.dates', `${label}, element ${j + 1}: "${e.title.slice(0, 40)}" gives no date.`, `${path}.elements[${j}].title`) })
    }
    if (layout === 'quotation' && shown.length === 1) {
      if (cited.length !== 1) error('news.quotes', `${label}: a quotation names exactly the one source it comes from.`, `${path}.sources`)
      if (/["\u201c\u201d]/.test(shown[0].text)) error('news.quotes', `${label}: leave the quotation marks out; the site sets them.`, `${path}.elements[0].text`)
      else if (cited.length > 0 && !cited.some(s => quotes(s.text, shown[0].text))) error('news.quotes', `${label}: these words do not stand inside quotation marks in the material of its source.`, `${path}.elements[0].text`)
    }
    // Every figure of the screen stands in the material that the scene names; on a scene of plain teaching small whole numbers may count things.
    const onScreen = [kicker, heading, under, ...shown.flatMap(e => [e.title, e.text])].join('\n')
    const theirs = new Set(amountsOf(cited.map(s => s.text).join('\n'))), everywhere = new Set(amountsOf(material))
    const evidence = layout !== null && EVIDENCE.indexOf(layout) >= 0
    for (const n of Array.from(new Set(amountsOf(onScreen)))) {
      if (theirs.has(n) || (!evidence && n >= 0 && n <= 12 && Number.isInteger(n))) continue
      if (!everywhere.has(n)) error('news.figures', `${label}: shows ${n.toLocaleString('en-GB', { useGrouping: n >= 2100 || n < 1500 })}, which stands nowhere in the material.`, path)
      else error('news.figures', `${label}: shows ${n.toLocaleString('en-GB', { useGrouping: n >= 2100 || n < 1500 })}, which stands in the material of another source than the scene names.`, `${path}.sources`)
    }
    for (const [text, where] of [[heading, `${path}.heading`], [under, `${path}.subheading`], ...shown.map((e, j) => [layout === 'quotation' ? '' : `${e.title}. ${e.text}`, `${path}.elements[${j}]`])]) if (text.trim() !== '') risks(label, text, reading, where)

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
      risks(lLabel, line, reading, at)
      result.texts.push({ path: at, text: line })
    })
  })

  // ── The film as a whole ──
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
  if (counts.length > 0) {
    const average = result.words / counts.length
    if (average < L.lineAverage.min || average > L.lineAverage.max) warn('script.narration', `The lines average ${Math.round(average * 10) / 10} words; spoken lines average ${L.lineAverage.min} to ${L.lineAverage.max}.`, 'film.scenes')
  }
  if (result.words < FAR_UNDER * S.words.min || result.words > FAR_OVER * S.words.max) error('words.total', `The narration has ${result.words} words, far outside the ${S.words.min} to ${S.words.max} words asked for.`, 'film')
  else if (result.words < S.words.min || result.words > S.words.max) warn('words.total', `The narration has ${result.words} words; it should have ${S.words.min} to ${S.words.max}.`, 'film')
  return result
}
