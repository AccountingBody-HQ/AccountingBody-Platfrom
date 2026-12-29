// The film maker's choices and request bodies (C6, D2). Pure.
import type { FoundItem } from './view'
import type { FilmVoiceId, VideoAnswer } from './video-view'

export type FilmKind = 'documentary' | 'news-brief' | 'news-analysis'
export interface FilmNews { id: string; title: string; kind: 'analysis' | 'brief'; publishedOn: string }
export interface Chosen { id: string; title: string }
export interface FilmChoices { film: FilmKind; topic: string; texts: string[]; validAsAt?: string }
export const MOST_TEXTS = 8

/** The choices when they are whole enough to ask for a prompt, else null. The date goes along only when the page asks for it. */
export function filmChoicesOf(film: FilmKind, topic: string, chosen: readonly Chosen[], news: string, validAsAt: string | null): FilmChoices | null {
  const about = topic.replace(/\s+/g, ' ').trim()
  if (film !== 'documentary') return news === '' ? null : { film, topic: '', texts: [news] }
  if (about === '' || chosen.length === 0) return null
  return { film, topic: about, texts: chosen.map(c => c.id), ...(validAsAt ? { validAsAt } : {}) }
}
/** The list with one text more; null when it holds it already or is full. */
export const withText = (chosen: readonly Chosen[], item: Chosen): Chosen[] | null => (chosen.length >= MOST_TEXTS || chosen.some(c => c.id === item.id) ? null : [...chosen, item])
export const noteOf = (m: FoundItem): Chosen => ({ id: m.contentId, title: m.title })
/** The news items that fit the film: an analysis film needs an analysis. */
export const newsFor = (film: FilmKind, news: readonly FilmNews[]): FilmNews[] => news.filter(n => film !== 'news-analysis' || n.kind === 'analysis')

export const filmBodies = {
  news: () => ({ mode: 'film-news' }),
  prompt: (c: FilmChoices) => ({ mode: 'film', ...c }),
  generate: (c: FilmChoices) => ({ kind: 'film', ...c }),
  check: (c: FilmChoices, a: VideoAnswer) => ({ mode: 'film', ...c, door: a.door, answer: a.answer }),
  maker: (c: FilmChoices, voice: FilmVoiceId, a: VideoAnswer) => ({ mode: 'film-maker', ...c, voice, answer: a.answer }),
  order: (c: FilmChoices, voice: FilmVoiceId, a: VideoAnswer) => ({ mode: 'film-order', ...c, voice, answer: a.answer }),
}
