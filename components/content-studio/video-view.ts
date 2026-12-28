// The "Video and podcast" tab (MV-1): the exact request bodies and the rule
// for the production prompt button. No visible text lives here (WORDING).
import type { LevelId, NoteInfo } from './view'

export type VideoLengthId = 'short' | 'standard' | 'deep' | 'upright'
export type VoiceId = 'bf_emma' | 'bm_george' | 'af_heart'
export interface VideoChoices { noteId: string; level: LevelId; videoLength: VideoLengthId; validAsAt?: string }
export type VideoAnswer = { door: 'copy' | 'generate'; answer: string }

/** Only Accounting Body notes get a video for now (EthioTax is parked, D419). */
export function canMakeVideo(note: NoteInfo | null): boolean {
  return note !== null && note.home === 'accountingbody.com'
}

/** The choices sent to the server: the date only when the note needs one (and only a full date). */
export function videoChoicesOf(note: NoteInfo, level: LevelId, videoLength: VideoLengthId, validAsAt: string): VideoChoices | null {
  if (!canMakeVideo(note)) return null
  if (note.needsValidAsAt && !/^\d{4}-\d{2}-\d{2}$/.test(validAsAt)) return null
  return { noteId: note.contentId, level, videoLength, ...(note.needsValidAsAt ? { validAsAt } : {}) }
}

export const videoBodies = {
  prompt: (c: VideoChoices) => ({ mode: 'video', ...c }),
  check: (c: VideoChoices, a: VideoAnswer) => ({ mode: 'video', ...c, door: a.door, answer: a.answer }),
  generate: (c: VideoChoices) => ({ kind: 'video', ...c }),
  maker: (c: VideoChoices, voice: VoiceId, a: VideoAnswer) => ({ mode: 'maker', ...c, voice, answer: a.answer }),
  order: (c: VideoChoices, voice: VoiceId, a: VideoAnswer) => ({ mode: 'order', ...c, voice, answer: a.answer }),
  production: (c: VideoChoices, voice: VoiceId, a: VideoAnswer) => ({ mode: 'production', ...c, voice, answer: a.answer }),
}

/** The production prompt is made only for the script that was checked and ready, while it is still in the box. */
export function canMakeProduction(s: { busy: boolean; answer: string; ready: boolean; checked: VideoAnswer | null }): boolean {
  if (s.busy || !s.ready || !s.checked) return false
  return s.checked.door === 'generate' || s.checked.answer === s.answer
}
