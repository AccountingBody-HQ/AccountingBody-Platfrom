// The gate's checks of a lesson script (MV-1, D419). Shape, on-screen limits,
// cues, spoken narration and the upload texts — never facts (D335). Called by
// runGate; it only adds findings and never throws.
import {
  SCRIPT_ELEMENT_TYPES,
  SCRIPT_LAYOUTS,
  SCRIPT_LIMITS,
  SCRIPT_PURPOSES,
  UPRIGHT_LIMITS,
  isUpright,
  videoLengthOf,
} from './blueprints/lesson-script'
import { countWords, isRecord } from './blocks'
import type { CheckId, CompiledPrompt, Severity } from './types'
import { FAR_OVER, FAR_UNDER } from './word-limits'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

export interface ScriptResult { texts: { path: string; text: string }[]; words: number; scenes: number; elements: number }

const UPLOAD_FIELDS = ['thumbnailText', 'description', 'tags', 'scenes']
const SCENE_FIELDS = ['id', 'purpose', 'layout', 'kicker', 'heading', 'subheading', 'elements', 'narration']
const ELEMENT_FIELDS = ['cue', 'type', 'title', 'text']
/** Things a voice cannot read as written (MV-1 rule: numbers and symbols are written as spoken). */
export const DIGIT = /[0-9]/
export const SYMBOL = /[£$€%&/@#+=]/
export const MARKS = /[*<>]/
/** A dotted abbreviation (E.U., I.F.R.S., e.g.): the voice reads each dot as the end of a sentence (MV-1b). */
export const DOTTED = /\b(?:[A-Za-z]\.){2,}/
export const LINK = /https?:\/\/|www\./i
/** Lines that only make sense with a picture; the same audio is a podcast episode. */
export const VISUAL_PHRASES = ['as you can see', 'on screen', 'on the screen', 'shown here', 'this slide', 'in this video']
/** The first of them that a spoken line says, in whole words ("on screening" is none). The line comes in small letters. */
export const visualIn = (lower: string): string | undefined => VISUAL_PHRASES.find(p => new RegExp(`\\b${p}\\b`).test(lower))

function isText(value: unknown): value is string {
  return typeof value === 'string'
}

function list(items: readonly string[]): string {
  return items.join(', ')
}

/** Checks the "script" part of an answer and returns its texts and counts. */
export function checkScript(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title: unknown): ScriptResult {
  const result: ScriptResult = { texts: [], words: 0, scenes: 0, elements: 0 }
  const length = videoLengthOf(compiled.brief)
  // C3: a short for phones has a hook, no recap and no quick check of its own; fewer parts stand on its screen.
  const upright = isUpright(compiled.brief)
  const L = upright ? { ...SCRIPT_LIMITS, ...UPRIGHT_LIMITS } : SCRIPT_LIMITS
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)
  const screenText = (value: unknown, path: string, label: string, max: number, required: boolean) => {
    if (!isText(value)) {
      error('script.scenes', `${label} must be text.`, path)
      return
    }
    const words = countWords(value)
    if (required && value.trim() === '') error('script.screen', `${label} is empty.`, path)
    if (words > max) error('script.screen', `${label} has ${words} words; at most ${max} fit on screen.`, path)
    if (MARKS.test(value)) error('script.screen', `${label} contains an asterisk, < or >; on-screen text has no marks.`, path)
    if (value.trim() !== '') result.texts.push({ path, text: value })
  }

  // The upload texts
  for (const key of Object.keys(part)) {
    if (UPLOAD_FIELDS.indexOf(key) < 0) error('script.upload', `The script has an unexpected field "${key.slice(0, 40)}".`, 'script')
  }
  for (const key of UPLOAD_FIELDS) {
    if (!(key in part)) error('script.upload', `The script is missing its "${key}" field.`, 'script')
  }
  if (isText(title) && title.trim().length > L.titleChars) {
    error('script.upload', `The title is ${title.trim().length} characters; a video title must be at most ${L.titleChars}.`, 'title')
  }
  if ('thumbnailText' in part) {
    const t = part.thumbnailText
    if (!isText(t) || t.trim() === '' || countWords(t) > L.thumbnailWords) {
      error('script.upload', `The thumbnail text must be 1 to ${L.thumbnailWords} words.`, 'script.thumbnailText')
    } else {
      if (MARKS.test(t)) error('script.upload', 'The thumbnail text contains an asterisk, < or >.', 'script.thumbnailText')
      result.texts.push({ path: 'script.thumbnailText', text: t })
    }
  }
  if ('description' in part) {
    const d = part.description
    if (!isText(d)) error('script.upload', 'The description must be text.', 'script.description')
    else {
      const words = countWords(d)
      if (words < L.descriptionWords.min || words > L.descriptionWords.max) {
        warn('script.upload', `The description has ${words} words; it should have ${L.descriptionWords.min} to ${L.descriptionWords.max}.`, 'script.description')
      }
      if (LINK.test(d)) error('script.upload', 'The description contains a link; leave links out (the site adds them).', 'script.description')
      if (MARKS.test(d)) error('script.upload', 'The description contains an asterisk, < or >.', 'script.description')
      result.texts.push({ path: 'script.description', text: d })
    }
  }
  if ('tags' in part) {
    const tags = part.tags
    if (!Array.isArray(tags) || !tags.every(t => isText(t) && t.trim() !== '')) {
      error('script.upload', 'tags must be a list of texts.', 'script.tags')
    } else {
      if (tags.length < L.tags.min || tags.length > L.tags.max) {
        warn('script.upload', `There are ${tags.length} tags; there should be ${L.tags.min} to ${L.tags.max}.`, 'script.tags')
      }
      tags.forEach((t: string, i: number) => {
        if (t.trim().length > L.tagChars) error('script.upload', `Tag ${i + 1} has ${t.trim().length} characters; at most ${L.tagChars}.`, `script.tags[${i}]`)
        if (MARKS.test(t) || LINK.test(t)) error('script.upload', `Tag ${i + 1} contains a mark or a link.`, `script.tags[${i}]`)
        result.texts.push({ path: `script.tags[${i}]`, text: t })
      })
      const total = tags.reduce((n: number, t: string) => n + t.trim().length, 0) + Math.max(0, tags.length - 1)
      if (total > L.tagsTotalChars) error('script.upload', `The tags have ${total} characters in all; at most ${L.tagsTotalChars}.`, 'script.tags')
    }
  }

  // The scenes
  const scenes = part.scenes
  if (!Array.isArray(scenes)) {
    error('script.scenes', 'The script needs a list of scenes.', 'script.scenes')
    return result
  }
  result.scenes = scenes.length
  if (scenes.length < length.scenes.min || scenes.length > length.scenes.max) {
    error('script.scenes', `There are ${scenes.length} scenes; this length needs ${length.scenes.min} to ${length.scenes.max}.`, 'script.scenes')
  }
  const layouts: string[] = []
  let examples = 0
  let checks = 0
  const lineCounts: number[] = []
  scenes.forEach((raw, i) => {
    const path = `script.scenes[${i}]`
    const label = `Scene ${i + 1}`
    if (!isRecord(raw)) {
      error('script.scenes', `${label}: must be a scene object.`, path)
      return
    }
    for (const key of SCENE_FIELDS) if (!(key in raw)) error('script.scenes', `${label}: is missing its "${key}" field.`, path)
    for (const key of Object.keys(raw)) {
      if (SCENE_FIELDS.indexOf(key) < 0) error('script.scenes', `${label}: has an unexpected field "${key.slice(0, 40)}".`, path)
    }
    if ('id' in raw && raw.id !== i + 1) error('script.scenes', `${label}: its id should be ${i + 1}.`, `${path}.id`)
    const purpose = isText(raw.purpose) && (SCRIPT_PURPOSES as readonly string[]).indexOf(raw.purpose) >= 0 ? raw.purpose : null
    const layout = isText(raw.layout) && (SCRIPT_LAYOUTS as readonly string[]).indexOf(raw.layout) >= 0 ? raw.layout : null
    if ('purpose' in raw && !purpose) error('script.scenes', `${label}: its purpose must be one of ${list(SCRIPT_PURPOSES)}.`, `${path}.purpose`)
    if ('layout' in raw && !layout) error('script.scenes', `${label}: its layout must be one of ${list(SCRIPT_LAYOUTS)}.`, `${path}.layout`)
    if (layout) layouts.push(layout)
    if (purpose === 'example') examples++
    if (purpose === 'check') {
      checks++
      if (layout !== 'quick_check') error('script.scenes', `${label}: a quick check uses the quick_check layout.`, `${path}.layout`)
      if (Array.isArray(raw.elements) && raw.elements.length !== 2) error('script.scenes', `${label}: a quick check has exactly two elements, the question and the answer.`, `${path}.elements`)
      if (!upright && i !== scenes.length - 2) warn('script.scenes', `${label}: the quick check usually comes just before the recap.`, path)
    } else if (layout === 'quick_check') {
      error('script.scenes', `${label}: only the quick check uses the quick_check layout.`, `${path}.layout`)
    }
    if (i === 0 && (purpose !== 'title' || layout !== 'title_card')) error('script.scenes', 'Scene 1 must be the title card (purpose title, layout title_card).', path)
    if (i > 0 && (purpose === 'title' || layout === 'title_card')) error('script.scenes', `${label}: only scene 1 is a title card.`, path)
    if (upright && i === 0) {
      const first = Array.isArray(raw.narration) && isText(raw.narration[0]) ? countWords(raw.narration[0]) : 0
      if (first > UPRIGHT_LIMITS.hookWords) error('script.narration', `The first line has ${first} words; the hook of a short has at most ${UPRIGHT_LIMITS.hookWords}.`, `${path}.narration[0]`)
      if (Array.isArray(raw.elements) && raw.elements.length > 0) error('script.screen', 'The hook of a short has no elements: its heading stands alone.', `${path}.elements`)
    }
    if (upright && isText(raw.subheading) && raw.subheading.trim() !== '') error('script.screen', `${label}: a short shows no subheading; leave it an empty text.`, `${path}.subheading`)
    if (upright && purpose === 'recap') error('script.scenes', `${label}: a short has no recap.`, `${path}.purpose`)
    if (!upright && i === scenes.length - 1 && i > 0) {
      if (purpose !== 'recap') error('script.scenes', 'The last scene must be the recap (purpose recap).', path)
      else if (layout && layout !== 'checklist') warn('script.scenes', 'The recap usually uses the checklist layout.', `${path}.layout`)
    }

    screenText(raw.kicker, `${path}.kicker`, `${label}: the kicker`, L.kickerWords, false)
    screenText(raw.heading, `${path}.heading`, `${label}: the heading`, L.headingWords, true)
    screenText(raw.subheading, `${path}.subheading`, `${label}: the subheading`, L.subheadingWords, false)

    // Elements and their cues
    const elements = raw.elements
    let elementCount = -1
    if (!Array.isArray(elements)) {
      if ('elements' in raw) error('script.scenes', `${label}: elements must be a list.`, `${path}.elements`)
    } else {
      elementCount = elements.length
      result.elements += elements.length
      if (elements.length > L.elementsPerScene) error('script.screen', `${label}: has ${elements.length} elements; at most ${L.elementsPerScene} fit on screen.`, `${path}.elements`)
      elements.forEach((el, j) => {
        const ePath = `${path}.elements[${j}]`
        const eLabel = `${label}, element ${j + 1}`
        if (!isRecord(el)) {
          error('script.scenes', `${eLabel}: must be an object with cue, type, title and text.`, ePath)
          return
        }
        for (const key of ELEMENT_FIELDS) if (!(key in el)) error('script.scenes', `${eLabel}: is missing its "${key}" field.`, ePath)
        for (const key of Object.keys(el)) {
          if (ELEMENT_FIELDS.indexOf(key) < 0) error('script.scenes', `${eLabel}: has an unexpected field "${key.slice(0, 40)}".`, ePath)
        }
        // MV-1b: an element names the narration line it appears with; cues rise, from 1, below the number of lines.
        const lines = Array.isArray(raw.narration) ? raw.narration.length : 0
        const before = j === 0 ? 0 : (isRecord(elements[j - 1]) && typeof (elements[j - 1] as Record<string, unknown>).cue === 'number' ? (elements[j - 1] as Record<string, unknown>).cue as number : 0)
        if ('cue' in el && !(typeof el.cue === 'number' && Number.isInteger(el.cue) && el.cue > before && el.cue >= 1 && el.cue < lines)) {
          error('script.cues', `${eLabel}: its cue must be a whole number above ${before} and below ${lines}, the number of narration lines.`, `${ePath}.cue`)
        }
        if ('type' in el && !(isText(el.type) && (SCRIPT_ELEMENT_TYPES as readonly string[]).indexOf(el.type) >= 0)) {
          error('script.scenes', `${eLabel}: its type must be one of ${list(SCRIPT_ELEMENT_TYPES)}.`, `${ePath}.type`)
        }
        screenText(el.title, `${ePath}.title`, `${eLabel}: the title`, L.elementTitleWords, false)
        screenText(el.text, `${ePath}.text`, `${eLabel}: the text`, L.elementTextWords, false)
      })
    }

    // Narration: one line for the heading, then one per element
    const narration = raw.narration
    if (!Array.isArray(narration)) {
      if ('narration' in raw) error('script.scenes', `${label}: narration must be a list of lines.`, `${path}.narration`)
      return
    }
    if (elementCount >= 0 && narration.length < elementCount + 1) {
      error('script.cues', `${label}: has ${elementCount} elements, so it needs at least ${elementCount + 1} narration lines (one for the heading, then one for each element to appear with); it has ${narration.length}.`, `${path}.narration`)
    }
    narration.forEach((line, k) => {
      const lPath = `${path}.narration[${k}]`
      const lLabel = `${label}, narration line ${k}`
      if (!isText(line) || line.trim() === '') {
        error('script.narration', `${lLabel}: must be spoken text.`, lPath)
        return
      }
      const words = countWords(line)
      result.words += words
      if (words > L.lineWords) error('script.narration', `${lLabel}: has ${words} words; a line has at most ${L.lineWords}.`, lPath)
      if (DIGIT.test(line)) error('script.narration', `${lLabel}: contains a digit; write numbers as they are spoken.`, lPath)
      if (SYMBOL.test(line)) error('script.narration', `${lLabel}: contains a symbol such as £, % or /; write it as it is spoken.`, lPath)
      if (MARKS.test(line)) error('script.narration', `${lLabel}: contains an asterisk, < or >.`, lPath)
      if (DOTTED.test(line)) error('script.narration', `${lLabel}: writes an abbreviation with dots; write it in capitals with no dots (IFRS, EU).`, lPath)
      lineCounts.push(words)
      // MV-1b: the voice never reads the screen word for word.
      const shown = Array.isArray(elements) ? elements.find(e => isRecord(e) && e.cue === k) as Record<string, unknown> | undefined : undefined
      const label4 = shown && isText(shown.text) && countWords(shown.text) >= 4 ? shown.text.trim().toLowerCase().replace(/[.!?]+$/, '') : ''
      if (label4 && line.toLowerCase().includes(label4)) warn('script.narration', `${lLabel}: reads its element's text word for word; say a full sentence around it instead.`, lPath)
      const lower = line.toLowerCase().replace(/[‘’]/g, "'")
      const visual = visualIn(lower)
      if (visual) warn('script.audio', `${lLabel}: says "${visual}"; the lesson is also heard with no picture.`, lPath)
      result.texts.push({ path: lPath, text: line })
    })
  })
  if (lineCounts.length > 0) {
    const avg = lineCounts.reduce((n, w) => n + w, 0) / lineCounts.length
    if (avg < L.lineAverage.min || avg > L.lineAverage.max) {
      warn('script.narration', `The narration lines average ${Math.round(avg * 10) / 10} words; short spoken beats average ${L.lineAverage.min} to ${L.lineAverage.max}.`, 'script.scenes')
    }
  }
  if (!upright && scenes.length > 0 && checks === 0) warn('script.scenes', 'There is no quick check; add one just before the recap.', 'script.scenes')
  if (checks > 1) warn('script.scenes', `There are ${checks} quick checks; one is enough.`, 'script.scenes')
  if (!upright && scenes.length > 0 && examples === 0) warn('script.scenes', 'No scene is a worked example; add one from the note if it has one.', 'script.scenes')
  const distinct = layouts.filter((l, i) => layouts.indexOf(l) === i).length
  if (!upright && scenes.length >= 5 && distinct < 4) warn('script.scenes', `The scenes use only ${distinct} different layouts; vary them to suit the content.`, 'script.scenes')

  const w = length.words
  if (result.words < FAR_UNDER * w.min || result.words > FAR_OVER * w.max) {
    error('words.total', `The narration has ${result.words} words, far outside the ${w.min} to ${w.max} words asked for.`, 'script')
  } else if (result.words < w.min || result.words > w.max) {
    warn('words.total', `The narration has ${result.words} words; it should have ${w.min} to ${w.max}.`, 'script')
  }
  return result
}
