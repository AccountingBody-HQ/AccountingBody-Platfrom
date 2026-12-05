// Upgrading an existing study note (D410): the exact request bodies and the
// rules for the Publish button. No visible text lives here (WORDING).
import type { LevelId, NoteInfo } from './view'

export interface UpgradeChoices { noteId: string; level: LevelId; validAsAt?: string }
export type UpgradeAnswer = { door: 'copy' | 'generate'; answer: string }

/** The choices sent to the server: the date only when the note needs one (and only a full date). */
export function upgradeChoicesOf(note: NoteInfo, level: LevelId, validAsAt: string): UpgradeChoices | null {
  if (note.needsValidAsAt && !/^\d{4}-\d{2}-\d{2}$/.test(validAsAt)) return null
  return { noteId: note.contentId, level, ...(note.needsValidAsAt ? { validAsAt } : {}) }
}

/** After the prompt, every request carries the note version the prompt was written from (a changed note is refused). */
export const upgradeBodies = {
  prompt: (c: UpgradeChoices) => ({ mode: 'upgrade', ...c }),
  check: (c: UpgradeChoices, version: string, a: UpgradeAnswer) => ({ mode: 'upgrade', ...c, version, door: a.door, answer: a.answer }),
  generate: (c: UpgradeChoices, version: string) => ({ kind: 'upgrade', ...c, version }),
  shorten: (c: UpgradeChoices, version: string, previous: string) => ({ kind: 'upgrade-shorten', ...c, version, previous }),
  publish: (c: UpgradeChoices, version: string, a: UpgradeAnswer) => ({ ...c, version, door: a.door, answer: a.answer }),
}

/** Publish works only for the output that was checked and ready, while it is still in the box. */
export function canPublishUpgrade(s: { busy: boolean; answer: string; ready: boolean; checked: UpgradeAnswer | null }): boolean {
  if (s.busy || !s.ready || !s.checked) return false
  return s.checked.door === 'generate' || s.checked.answer === s.answer
}

/** The publish answer: the note's ID and its unchanged address, or null. */
export function publishedUpgradeOf(body: unknown): { contentId: string; path: string } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const b = body as Record<string, unknown>
  if (typeof b.contentId !== 'string' || typeof b.path !== 'string' || !b.path.startsWith('/')) return null
  return { contentId: b.contentId, path: b.path }
}
