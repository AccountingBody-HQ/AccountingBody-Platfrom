// The course editor's rules that need no page (CS3): a title being typed outlives a quiet reading of the course, and an
// answer that never came is told as what it is. Pure.
import type { AdminResponse } from '@/lib/admin-fetch'

export interface TitledChapter { id: string; chapter_title: string; lessons: { id: string; title: string }[] }
/** The titles of chapters and lessons as they are saved, by id. */
export type SavedTitles = ReadonlyMap<string, string>

export const titlesOf = (chapters: readonly TitledChapter[]): Map<string, string> =>
  new Map(chapters.flatMap(ch => [[ch.id, ch.chapter_title] as const, ...ch.lessons.map(l => [l.id, l.title] as const)]))

/** The titles on the page that are not the saved ones. */
export const typedTitles = (chapters: readonly TitledChapter[], saved: SavedTitles): Map<string, string> =>
  new Map(Array.from(titlesOf(chapters)).filter(([id, title]) => saved.get(id) !== title))

/** The course as it was read again, with what is still being typed in its boxes. A title that was refused (`back`) goes back to the saved one. */
export function keepTyped<T extends TitledChapter>(shown: readonly T[], read: readonly T[], saved: SavedTitles, back?: string): T[] {
  const typed = typedTitles(shown, saved)
  if (back !== undefined) typed.delete(back)
  return read.map(ch => ({ ...ch, chapter_title: typed.get(ch.id) ?? ch.chapter_title, lessons: ch.lessons.map(l => ({ ...l, title: typed.get(l.id) ?? l.title })) }))
}

/** How long a press waits for its answer: a little longer than the route may work (60 seconds). */
export const ANSWER_WAIT_MS = 65_000
/** No answer came, or not from our own route, or the database gave none: the change may stand there all the same. */
export class NoAnswer extends Error {}
/** Our own route looked at the change and said no: nothing of it stands. */
export class Refused extends Error {}
export const NO_ANSWER = 'We lost the connection, so it is not known whether this was saved.'
export const COURSE_MAYBE_DELETED = 'We lost the connection, so it is not known whether the course was deleted. Go back to Courses and look whether it is still in the list.'

/** What a change that was not answered with success throws: our route's own sentence, or that no answer came. */
export function refusalOf(res: Pick<AdminResponse, 'status' | 'said' | 'signedOut' | 'error'>, lost: string = NO_ANSWER): Error {
  if (res.signedOut) return new Error('You are signed out. Sign in again: nothing was saved.')
  if (!res.said || res.status === 504) return new NoAnswer(lost)
  return res.status < 500 ? new Refused(res.error ?? '') : new Error(res.error ?? '')
}

/** What is said of a change that failed. That the page shows what is saved is said only when the course could be read again. */
export function whatFailed(e: unknown, read: boolean): string {
  const said = e instanceof Error && e.message !== '' ? e.message : 'The change could not be saved.'
  if (!read) return `${said} The course could not be read again either: reload the page before you go on.`
  return e instanceof NoAnswer ? `${said} The page now shows what is saved: if the change is there, do not make it again.` : said
}
