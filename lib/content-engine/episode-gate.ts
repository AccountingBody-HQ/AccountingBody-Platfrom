// The gate's checks of a podcast episode (C4): shape, what a voice can say, how the voices share the time, and the texts of the
// podcast app — never facts (D335). Called by runGate; it only adds findings and never throws.
import { EPISODE_LIMITS as L, EPISODE_SPEAKERS } from './blueprints/podcast-episode'
import { countWords, isRecord } from './blocks'
import { DIGIT, DOTTED, LINK, MARKS, SYMBOL, visualIn } from './script-gate'
import type { CheckId, Severity } from './types'
import { FAR_OVER, FAR_UNDER } from './word-limits'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void
export interface EpisodeResult { texts: { path: string; text: string }[]; words: number; parts: number; lines: number }
const FIELDS = ['description', 'tags', 'parts'], PART_FIELDS = ['title', 'lines'], LINE_FIELDS = ['who', 'text']
/** Words for the reader of a play, not for a listener: a bracket that holds little more than such a word. */
const DIRECTION = /[([]\s*(?:[a-z]+\s+){0,2}(?:laugh(?:s|ing)?|pauses?|sigh(?:s|ing)?|music|smil(?:es?|ing)|chuckl(?:es?|ing)|whisper(?:s|ing)?|beat|softly|quietly|warmly)(?:\s+[a-z]+ly)?\s*[)\]]/i
const isText = (v: unknown): v is string => typeof v === 'string'

export function checkEpisode(add: Add, part: Record<string, unknown>, title: unknown): EpisodeResult {
  const result: EpisodeResult = { texts: [], words: 0, parts: 0, lines: 0 }
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)
  const fields = (raw: Record<string, unknown>, names: readonly string[], label: string, path: string) => {
    for (const key of names) if (!(key in raw)) error('script.scenes', `${label}: is missing its "${key}" field.`, path)
    for (const key of Object.keys(raw)) if (!names.includes(key)) error('script.scenes', `${label}: has an unexpected field "${key.slice(0, 40)}".`, path)
  }
  fields(part, FIELDS, 'The episode', 'episode')
  if (isText(title) && title.trim().length > L.titleChars) error('script.upload', `The title is ${title.trim().length} characters; an episode's title must be at most ${L.titleChars}.`, 'title')

  if ('description' in part) {
    const d = part.description
    if (!isText(d)) error('script.scenes', 'The description must be text.', 'episode.description')
    else {
      const words = countWords(d)
      if (words < L.descriptionWords.min || words > L.descriptionWords.max) warn('script.upload', `The description has ${words} words; it should have ${L.descriptionWords.min} to ${L.descriptionWords.max}.`, 'episode.description')
      if (LINK.test(d)) error('script.upload', 'The description contains a link; leave links out (the site adds them).', 'episode.description')
      if (MARKS.test(d)) error('script.upload', 'The description contains an asterisk, < or >.', 'episode.description')
      result.texts.push({ path: 'episode.description', text: d })
    }
  }
  if ('tags' in part) {
    const tags = part.tags
    if (!Array.isArray(tags) || !tags.every(t => isText(t) && t.trim() !== '')) error('script.scenes', 'tags must be a list of texts.', 'episode.tags')
    else {
      if (tags.length < L.tags.min || tags.length > L.tags.max) warn('script.upload', `There are ${tags.length} tags; there should be ${L.tags.min} to ${L.tags.max}.`, 'episode.tags')
      tags.forEach((t: string, i: number) => {
        if (t.trim().length > L.tagChars) error('script.upload', `Tag ${i + 1} has ${t.trim().length} characters; at most ${L.tagChars}.`, `episode.tags[${i}]`)
        if (MARKS.test(t) || LINK.test(t)) error('script.upload', `Tag ${i + 1} contains a mark or a link.`, `episode.tags[${i}]`)
        result.texts.push({ path: `episode.tags[${i}]`, text: t })
      })
    }
  }

  const parts = part.parts
  if (!Array.isArray(parts)) {
    if ('parts' in part) error('script.scenes', 'The episode needs a list of parts.', 'episode.parts')
    return result
  }
  result.parts = parts.length
  if (parts.length < L.parts.min || parts.length > L.parts.max) error('script.scenes', `There are ${parts.length} parts; an episode has ${L.parts.min} to ${L.parts.max}.`, 'episode.parts')
  const share: Record<string, number> = {}, counts: number[] = []
  let last = '', run = 0
  parts.forEach((raw, i) => {
    const path = `episode.parts[${i}]`, label = `Part ${i + 1}`
    if (!isRecord(raw)) { error('script.scenes', `${label}: must be an object with a title and lines.`, path); return }
    fields(raw, PART_FIELDS, label, path)
    if (!isText(raw.title)) { if ('title' in raw) error('script.scenes', `${label}: its title must be text.`, `${path}.title`) }
    else {
      if (raw.title.trim() === '' || raw.title.trim().length > L.partTitleChars) error('script.upload', `${label}: its title must have 1 to ${L.partTitleChars} characters; it is a chapter in the podcast app.`, `${path}.title`)
      if (MARKS.test(raw.title)) error('script.upload', `${label}: its title contains an asterisk, < or >.`, `${path}.title`)
      result.texts.push({ path: `${path}.title`, text: raw.title })
    }
    if (!Array.isArray(raw.lines)) { if ('lines' in raw) error('script.scenes', `${label}: lines must be a list.`, `${path}.lines`); return }
    if (raw.lines.length === 0) error('script.scenes', `${label}: has no line.`, `${path}.lines`)
    raw.lines.forEach((line: unknown, j: number) => {
      const lPath = `${path}.lines[${j}]`, lLabel = `${label}, line ${j + 1}`
      if (!isRecord(line)) { error('script.scenes', `${lLabel}: must be an object with who and text.`, lPath); return }
      fields(line, LINE_FIELDS, lLabel, lPath)
      const who = isText(line.who) && (EPISODE_SPEAKERS as readonly string[]).includes(line.who) ? line.who : null
      if (!who && 'who' in line) error('script.scenes', `${lLabel}: who must be one of ${EPISODE_SPEAKERS.join(', ')}.`, `${lPath}.who`)
      if (!isText(line.text)) { if ('text' in line) error('script.scenes', `${lLabel}: must be spoken text.`, `${lPath}.text`); return }
      const text = line.text, at = `${lPath}.text`
      if (text.trim() === '') { error('script.narration', `${lLabel}: is empty.`, at); return }
      if (!/[a-z]/i.test(text)) { error('script.narration', `${lLabel}: holds no word; leave a pause out, the voices make their own.`, at); return }
      const words = countWords(text)
      result.words += words; result.lines++; counts.push(words)
      if (words > L.lineWords) error('script.narration', `${lLabel}: has ${words} words; one breath has at most ${L.lineWords}.`, at)
      if (DIGIT.test(text)) error('script.narration', `${lLabel}: contains a digit; write numbers as they are spoken.`, at)
      if (SYMBOL.test(text)) error('script.narration', `${lLabel}: contains a symbol such as £, % or /; write it as it is spoken.`, at)
      if (MARKS.test(text)) error('script.narration', `${lLabel}: contains an asterisk, < or >.`, at)
      if (DOTTED.test(text)) error('script.narration', `${lLabel}: writes an abbreviation with dots; write it in capitals with no dots (IFRS, EU).`, at)
      if (LINK.test(text)) error('script.narration', `${lLabel}: contains a web address; say "accounting body dot com".`, at)
      if (DIRECTION.test(text)) error('script.narration', `${lLabel}: holds a stage direction; the voice would read it aloud.`, at)
      const lower = text.toLowerCase().replace(/[‘’]/g, "'"), visual = visualIn(lower)
      if (visual) error('script.audio', `${lLabel}: says "${visual}"; an episode has no picture.`, at)
      if (who) {
        share[who] = (share[who] ?? 0) + words
        run = who === last ? run + words : words
        last = who
        if (run > L.runWords) { warn('script.audio', `${lLabel}: the ${who} has spoken ${run} words without the other voice; let the other one ask or react.`, at); run = 0 }
      }
      result.texts.push({ path: at, text })
    })
  })
  if (result.words > 0) {
    for (const who of EPISODE_SPEAKERS) if (!share[who]) error('script.scenes', `The ${who} never speaks; an episode is a conversation of two.`, 'episode.parts')
    const host = (share.host ?? 0) / result.words
    if (share.host && share.guest && (host < 0.2 || host > 0.6)) warn('script.audio', `The host has ${Math.round(host * 100)}% of the words; a conversation gives the host about a third.`, 'episode.parts')
    const avg = result.words / counts.length
    if (avg < L.lineAverage.min || avg > L.lineAverage.max) warn('script.narration', `The lines average ${Math.round(avg * 10) / 10} words; spoken lines average ${L.lineAverage.min} to ${L.lineAverage.max}.`, 'episode.parts')
  }
  const w = L.words
  if (result.words < FAR_UNDER * w.min || result.words > FAR_OVER * w.max) error('words.total', `The conversation has ${result.words} words, far outside the ${w.min} to ${w.max} words asked for.`, 'episode')
  else if (result.words < w.min || result.words > w.max) warn('words.total', `The conversation has ${result.words} words; it should have ${w.min} to ${w.max}.`, 'episode')
  return result
}
