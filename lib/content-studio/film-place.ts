// Where a finished film belongs (PG1; the blueprint's sections 8 and 10): the playlist on YouTube, one for each course and each
// subject, and the season of the podcast, one for each course and one for the news. Read from the text the film is made from.
import { readStudyNote } from './note'
import { lessonIdOf, readLessonSource } from './lesson-source'
import { NEWS_SEASON, SEASON_MOST } from '@/lib/podcast/episode'
import { readSubjects } from '@/lib/subjects'
import { seriesOf } from './video'

export interface FilmPlace { playlist: string; season: string }
export const DOCUMENTARIES = 'Documentaries'
/** A name both YouTube and our own record take: one line, no signs < or >, cut at a word when it is too long. */
const nameOf = (raw: string): string => {
  const name = raw.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim()
  return name.length <= SEASON_MOST ? name : name.slice(0, SEASON_MOST + 1).replace(/\s+\S*$/, '').slice(0, SEASON_MOST).trim()
}
/** null when the text could not be read, so that nobody is told a film belongs nowhere. A text that is gone gives no place. */
export async function placeOfFilm(film: { name: string; from: readonly string[] }): Promise<FilmPlace | null> {
  // A news film names no note or lesson; a lesson whose title ends in "news" does.
  if (film.name.endsWith('-news') && film.from.length === 0) return { playlist: NEWS_SEASON, season: NEWS_SEASON }
  if (film.name.endsWith('-documentary')) return { playlist: DOCUMENTARIES, season: DOCUMENTARIES }
  if (film.from.length !== 1) return { playlist: '', season: '' }
  const lesson = lessonIdOf(film.from[0]), read = await (lesson ? readLessonSource(lesson) : readStudyNote(film.from[0]))
  if (read.kind === 'error') return null
  if (read.kind !== 'found') return { playlist: '', season: '' }
  if (read.note.lesson) { const course = nameOf(read.note.lesson.course); return { playlist: course, season: course } }
  return { playlist: nameOf(seriesOf(read.note.category, await readSubjects())), season: '' }
}
