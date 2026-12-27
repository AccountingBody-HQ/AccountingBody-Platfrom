// The checks every multiple-choice question passes, in ONE place: the note
// maker's question set (gate.ts) and a course's assessment item
// (assessment-gate.ts) run the same code, so the two cannot drift apart: the
// options, the texts, the explanation, the balance of the answers' positions,
// the doubled question texts.
// Moved out of gate.ts as it stood (release B3b); nothing was reworded.
import { countWords } from './blocks'
import { BANNED_OPTIONS, LETTER_REFERENCE_PATTERNS, LETTER_REFERENCE_WARNING_PATTERNS } from './packs/assessment'
import type { CheckId } from './types'

export interface QuestionReport {
  error(check: CheckId, message: string, path?: string): void
  warn(check: CheckId, message: string, path?: string): void
}
export interface QuestionTexts { texts: { path: string; text: string }[]; words: number }
export type QuestionTextKey = 'questionText' | 'explanation' | 'writingModelAnswer'
const TEXT_PARTS: Record<QuestionTextKey, string> = { questionText: 'the question text', explanation: 'the explanation', writingModelAnswer: 'the model answer' }

export function normaliseTitle(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, ' ')
}

export function lastSentenceStartsWithRemember(text: string): boolean {
  const trimmed = text.trim()
  const at = trimmed.lastIndexOf('Remember:')
  if (at < 0) return false
  if (at > 0 && !/[.!?]["')\]]?\s+$/.test(trimmed.slice(0, at))) return false
  return !/[.!?]["')\]]?\s+\S/.test(trimmed.slice(at))
}

function wordSet(text: string): string[] {
  const words = text.toLowerCase().replace(/[^a-z0-9£%.\s]/g, ' ').split(/\s+/).filter(Boolean)
  return words.filter((w, i) => words.indexOf(w) === i)
}

function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 1
  let shared = 0
  for (const w of a) if (b.indexOf(w) >= 0) shared++
  return shared / (a.length + b.length - shared)
}

/** Exactly four options, none empty, none twice, none of the banned kinds. */
export function checkOptionList(r: QuestionReport, label: string, path: string, options: unknown, result: QuestionTexts): void {
  if (!Array.isArray(options) || options.length !== 4) {
    r.error('q.options', `${label}: must have exactly 4 options.`, `${path}.options`)
  }
  if (Array.isArray(options)) {
    const seenOptions: string[] = []
    options.forEach((option, k) => {
      const optionPath = `${path}.options[${k}]`
      if (typeof option !== 'string' || option.trim() === '') {
        r.error('q.options', `${label}: option ${k + 1} is empty.`, optionPath)
        return
      }
      const norm = option.toLowerCase().trim().replace(/\s+/g, ' ')
      if (seenOptions.indexOf(norm) >= 0) r.error('q.options', `${label}: two options are the same.`, optionPath)
      seenOptions.push(norm)
      const bare = norm.replace(/[.!?;:,]+$/, '').trim()
      if (BANNED_OPTIONS.indexOf(bare) >= 0) r.error('q.banned', `${label}: "${option.trim().slice(0, 40)}" is not allowed as an option.`, optionPath)
      result.texts.push({ path: optionPath, text: option })
      result.words += countWords(option)
    })
  }
}

/** Each named text of a question: counted, kept for the house-style checks, and never pointing at an option by its letter or position. */
export function checkQuestionTexts(r: QuestionReport, label: string, path: string, raw: Record<string, unknown>, keys: readonly QuestionTextKey[], result: QuestionTexts, options = true): void {
  for (const key of keys) {
    const text = raw[key]
    if (typeof text !== 'string') continue
    result.texts.push({ path: `${path}.${key}`, text })
    result.words += countWords(text)
    // `options` false: a question without options (a written one) has nothing a letter could point at.
    if (!options) continue
    const part = TEXT_PARTS[key]
    LETTER_REFERENCE_PATTERNS.forEach((pattern, p) => {
      if (pattern.test(text)) {
        r.error('q.letterRefs', `${label}: ${part} refers to an option by its letter or position (pattern P${p + 1}).`, `${path}.${key}`)
      }
    })
    for (const n of [1, 4] as const) {
      if (LETTER_REFERENCE_WARNING_PATTERNS[n].test(text) && !LETTER_REFERENCE_PATTERNS[n - 1].test(text)) {
        r.warn('q.letterRefs', `${label}: ${part} may refer to an option by its letter or position (pattern P${n}). If it does, name the option by its content.`, `${path}.${key}`)
      }
    }
  }
}

/** The teaching explanation of a question with options: 120 to 300 words, ending on its "Remember:" sentence. */
export function checkExplanation(r: QuestionReport, label: string, path: string, explanation: unknown): void {
  if (typeof explanation === 'string') {
    const words = countWords(explanation)
    if (words < 120 || words > 300) r.error('q.explanation', `${label}: the explanation has ${words} words; it should have 120 to 300.`, `${path}.explanation`)
    if (!lastSentenceStartsWithRemember(explanation)) {
      r.error('q.explanation', `${label}: the explanation's last sentence must start with "Remember:".`, `${path}.explanation`)
    }
  }
}

/**
 * Where the correct answers stand (warnings only): in a list of ten or more questions each position should hold 20
 * to 30% of them, and four or more in a row in one position are flagged. `positions` holds each question's
 * correctIndex, or null where it has none that can be read; `base` is the path of the list.
 */
export function checkAnswerBalance(r: QuestionReport, positions: readonly (number | null)[], base: string): void {
  const total = positions.length
  if (total >= 10) {
    for (let p = 0; p < 4; p++) {
      const share = positions.filter(x => x === p).length / total
      if (share < 0.2 || share > 0.3) {
        r.warn('q.balance', `The correct answer is in position ${p + 1} for ${Math.round(share * 100)}% of the questions; aim for 20-30%.`, base)
      }
    }
  }
  let run = 1
  for (let i = 1; i <= positions.length; i++) {
    if (i < positions.length && positions[i] !== null && positions[i] === positions[i - 1]) {
      run++
      continue
    }
    if (run >= 4) {
      r.warn('q.balance', `Questions ${i - run + 1} to ${i} all have the correct answer in the same position.`, `${base}[${i - run}]`)
    }
    run = 1
  }
}

/** No two questions with the same text (an error) or nearly the same (a warning). `base` is the path of the list. */
export function checkDuplicateStems(r: QuestionReport, stems: readonly { index: number; text: string }[], base: string): void {
  for (let a = 0; a < stems.length; a++) {
    for (let b = a + 1; b < stems.length; b++) {
      const x = stems[a]
      const y = stems[b]
      if (normaliseTitle(x.text) === normaliseTitle(y.text)) {
        r.error('q.dupStem', `Questions ${x.index + 1} and ${y.index + 1} have the same question text.`, `${base}[${y.index}].questionText`)
      } else if (jaccard(wordSet(x.text), wordSet(y.text)) >= 0.9) {
        r.warn('q.dupStem', `Questions ${x.index + 1} and ${y.index + 1} have nearly the same question text.`, `${base}[${y.index}].questionText`)
      }
    }
  }
}
