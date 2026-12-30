// Films (C6, D2): a documentary made from several published texts, or a news film made from one published news item. The server reads
// the texts again from the database, numbers their sources in one row, and has the engine write a script held to them; the checked
// script becomes the ONE file the video maker draws from, with the source of every scene in it. Nothing is stored here.
import { chartOf, compilePrompt, countWords, filmSources, isCompiled, sourceFromHtml, FILM_FORMATS, FILMS } from '@/lib/content-engine'
import type { Brief, CompiledPrompt, FilmFormat, FilmMaterial, FilmOutput, FilmScene } from '@/lib/content-engine'
import { blocksToText, blueprintFor, sectionsFor, validateBlocks, NEWS_CLOSING } from '@/lib/content-engine'
import { isIsoDate } from '@/lib/content-engine/brief'
import { checkRead } from '@/lib/db-check'
import { NEWS_COLUMNS, newsPath } from '@/lib/news-public'
import { getServerSupabase } from '@/lib/supabase-server'
import { needsValidAsAt } from './brief'
import { readStudyNote, type StudyNote } from './note'
import { fileStemOf, seriesOf, taggedLink, type VideoPreview, type FilmVoice } from './video'
import { WORDING } from './wording'

const SITE = 'https://accountingbody.com'
export const FILM_LIMIT = { topicChars: 200, texts: 8 } as const
/** A chosen text by its own name: a study note's ID, or "news:" and the address of a news item. */
const NEWS_ID = /^news:([a-z0-9]+(?:-[a-z0-9]+)*)$/
const NOTE_ID = /^AB-ART-[0-9]{1,10}$/
export interface FilmChoices { film: FilmFormat; topic: string; texts: string[]; validAsAt?: string }
type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const oneLine = (t: string): string => t.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim()

/** The owner's choices from a request body, or null. */
export function parseFilmChoices(body: unknown): FilmChoices | null {
  if (!isRecord(body)) return null
  const { film, topic, texts, validAsAt } = body
  if (typeof film !== 'string' || !(FILM_FORMATS as readonly string[]).includes(film)) return null
  if (!Array.isArray(texts) || texts.length < 1 || texts.length > FILM_LIMIT.texts || !texts.every(t => typeof t === 'string' && (NEWS_ID.test(t) || NOTE_ID.test(t))) || new Set(texts).size !== texts.length) return null
  if (film !== 'documentary' && (texts.length < (FILMS[film as FilmFormat].fewest ?? 1) || texts.length > FILMS[film as FilmFormat].materials || !texts.every(t => NEWS_ID.test(t as string)))) return null
  if (typeof topic !== 'string' || topic.length > FILM_LIMIT.topicChars || (film === 'documentary') !== (oneLine(topic) !== '')) return null
  if (validAsAt !== undefined && !isIsoDate(validAsAt)) return null
  return { film: film as FilmFormat, topic: oneLine(topic), texts: texts as string[], ...(validAsAt !== undefined ? { validAsAt: validAsAt as string } : {}) }
}

/** One published text as it was read: what a film may tell, and where its sources and its own page are. */
export interface FilmText { id: string; kind: 'note' | 'news'; title: string; text: string; sources: { mark: string; line: string; address: string }[]; link: string; note: StudyNote | null; newsKind: 'analysis' | 'brief' | null }
export type TextRead = { kind: 'found'; text: FilmText } | { kind: 'not-found' } | { kind: 'parked' } | { kind: 'error' }

/** A row of news_items as a film's text; null when it is no item a visitor can read on accountingbody.com. */
export function newsText(row: Row): FilmText | null {
  const kind = row.kind === 'analysis' || row.kind === 'brief' ? row.kind : null, slug = str(row.slug), title = oneLine(str(row.title))
  if (!kind || slug === '' || title === '' || row.status !== 'published' || !Array.isArray(row.show_on_sites) || !row.show_on_sites.includes('ab')) return null
  const given = Array.isArray(row.sections) ? row.sections.filter(isRecord) : []
  const parts = sectionsFor(blueprintFor(kind === 'analysis' ? 'news-analysis' : 'news-brief')).filter(s => s.id !== 'sources-used').flatMap(s => {
    const text = blocksToText(validateBlocks(given.find(x => x.id === s.id)?.blocks, 'news').blocks).trim()
    return text === '' ? [] : [`${s.title}\n${text}`]
  })
  const sources = (Array.isArray(row.sources) ? row.sources.filter(isRecord) : []).map(s => ({ mark: str(s.mark), line: [oneLine(str(s.publisher)), oneLine(str(s.title))].filter(Boolean).join(', '), address: str(s.address) })).filter(s => /^s[0-9]+$/.test(s.mark) && s.line !== '')
  if (parts.length === 0 || sources.length === 0) return null
  return { id: `news:${slug}`, kind: 'news', title, text: `${oneLine(str(row.summary))}\n${parts.join('\n')}`, sources, link: `${SITE}${newsPath(slug)}`, note: null, newsKind: kind }
}
function noteText(note: StudyNote): FilmText {
  const read = sourceFromHtml(note.html, note.title)
  return { id: note.contentId, kind: 'note', title: oneLine(note.title), text: read.sections.map(s => `${s.heading}\n${s.text}`).join('\n'), sources: [], link: '', note, newsKind: null }
}

export async function readFilmText(id: string): Promise<TextRead> {
  const slug = NEWS_ID.exec(id)?.[1]
  if (slug === undefined) {
    const read = await readStudyNote(id)
    if (read.kind !== 'found') return read
    return read.note.home === 'accountingbody.com' ? { kind: 'found', text: noteText(read.note) } : { kind: 'parked' }
  }
  const read = checkRead(await getServerSupabase('admin').from('news_items').select(NEWS_COLUMNS).eq('slug', slug).eq('status', 'published').limit(1).maybeSingle(), 'content studio: film, news item')
  if (!read.ok) return { kind: 'error' }
  const text = isRecord(read.data) ? newsText(read.data) : null
  return text ? { kind: 'found', text } : { kind: 'not-found' }
}

export interface FilmNews { id: string; title: string; kind: 'analysis' | 'brief'; publishedOn: string }
/** The newest published news items, for the list to choose from; null when they could not be read. */
export async function recentNews(): Promise<FilmNews[] | null> {
  const read = checkRead(await getServerSupabase('admin').from('news_items').select('slug, kind, title, published_at').eq('status', 'published').contains('show_on_sites', ['ab']).order('published_at', { ascending: false }).limit(40), 'content studio: film, list of news')
  if (!read.ok) return null
  return ((read.data ?? []) as Row[]).flatMap(r => (r.kind === 'analysis' || r.kind === 'brief') && str(r.slug) !== '' ? [{ id: `news:${str(r.slug)}`, title: str(r.title), kind: r.kind, publishedOn: str(r.published_at).slice(0, 10) }] : [])
}

/** The texts as the engine takes them: m1, m2 …, and every kept source counted on through all of them; its marks in the text follow. */
export function materialsOf(texts: readonly FilmText[]): { materials: FilmMaterial[]; places: Map<string, { line: string; address: string; from: number }> } {
  const places = new Map<string, { line: string; address: string; from: number }>()
  let next = 0
  const materials = texts.map((t, i): FilmMaterial => {
    const id = `m${i + 1}`, renamed = new Map<string, string>()
    if (t.kind === 'note') { places.set(id, { line: `Accounting Body study note: ${t.title}`, address: '', from: i }); return { id, kind: 'note', title: t.title, text: t.text, sources: [] } }
    const sources = t.sources.map(s => { next += 1; renamed.set(s.mark, `s${next}`); places.set(`s${next}`, { line: s.line, address: s.address, from: i }); return { id: `s${next}`, line: s.line } })
    // A mark that names no kept source is no citation and is taken out.
    return { id, kind: 'news', title: t.title, text: t.text.replace(/\[(s[0-9]+)\]/g, (_, m: string) => (renamed.has(m) ? `[${renamed.get(m)}]` : '')), sources }
  })
  return { materials, places }
}

export type FilmMade = { ok: true; compiled: CompiledPrompt; texts: FilmText[]; places: Map<string, { line: string; address: string; from: number }> } | { ok: false; status: 400 | 404 | 503; message: string }
/** From the choices to the prompt: the texts are read again, never taken from the browser. */
export async function prepareFilm(choices: FilmChoices): Promise<FilmMade> {
  const reads = await Promise.all(choices.texts.map(readFilmText)), texts: FilmText[] = []
  for (let i = 0; i < reads.length; i++) {
    const r = reads[i]
    if (r.kind === 'error') return { ok: false, status: 503, message: WORDING.filmNotRead }
    if (r.kind === 'parked') return { ok: false, status: 400, message: WORDING.videoEthioTaxParked }
    if (r.kind === 'not-found') return { ok: false, status: 404, message: WORDING.filmTextGone(choices.texts[i]) }
    texts.push(r.text)
  }
  if (choices.film === 'news-analysis' && texts[0].newsKind !== 'analysis') return { ok: false, status: 400, message: WORDING.filmNeedsAnalysis }
  const words = texts.reduce((n, t) => n + countWords(t.text), 0), least = FILMS[choices.film].materialWords
  if (words < least) return { ok: false, status: 400, message: WORDING.filmTooLittle(words, least) }
  const taxed = texts.some(t => t.note !== null && needsValidAsAt(t.note))
  if (taxed && !choices.validAsAt) return { ok: false, status: 400, message: WORDING.validAsAtNeeded }
  const { materials, places } = materialsOf(texts)
  const brief: Brief = {
    contentType: choices.film === 'documentary' ? 'documentary-script' : 'news-film-script', topic: choices.film === 'documentary' ? choices.topic : choices.film === 'news-round-up' ? `A round-up of ${texts.length} news items for people who work with accounts` : texts[0].title,
    // A film names no level and takes its rules from its texts alone: the three fields every brief has say nothing to the writer.
    level: 'acca', subject: taxed ? 'taxation' : 'financial-accounting', jurisdiction: 'uk-ifrs',
    ...(taxed && choices.validAsAt ? { validAsAt: choices.validAsAt } : {}), film: { format: choices.film, materials },
  }
  const compiled = compilePrompt(brief)
  return isCompiled(compiled) ? { ok: true, compiled, texts, places } : { ok: false, status: 400, message: WORDING.filmTextsUnfit }
}

/** The page of a text on our site, with a tag that says where the visit came from (D423). */
function pageOf(text: FilmText, outlet: 'youtube' | 'podcast'): string {
  if (text.note) return taggedLink(text.note, outlet)
  return `${text.link}?${outlet === 'youtube' ? 'utm_source=youtube&utm_medium=video' : 'utm_source=podcast&utm_medium=audio'}&utm_campaign=${encodeURIComponent(text.id.slice(5))}`
}
export const FILM_HONEST = 'This film is written from texts of Accounting Body written or reviewed by a qualified accountant.'
/** A film made from news items alone rests on them and on the sources they name. */
export const FILM_HONEST_MIXED = 'This film is written from Accounting Body study notes written or reviewed by a qualified accountant, and from news items published by Accounting Body.'
export const FILM_HONEST_NEWS = 'This film is written from news items published by Accounting Body; the sources behind them are named in the film.'

/** The ids that the scenes name, each once, in the order in which the film first shows them. */
export const namedSources = (scenes: readonly FilmScene[]): string[] => Array.from(new Set(scenes.flatMap(s => s.sources)))

/** The one file the video maker works from: the checked script, the figure behind every piece of a chart, and the sources in words. */
export function filmFile(output: FilmOutput, made: Extract<FilmMade, { ok: true }>, voice: FilmVoice): { name: string; text: string } {
  const film = made.compiled.brief.film as NonNullable<Brief['film']>, stem = fileStemOf(output.title).slice(0, 74).replace(/-+$/, '') + (film.format === 'documentary' ? '-documentary' : '-news')
  const lineOf = new Map(filmSources(film.materials).map(s => [s.id, s.line] as const)), named = namedSources(output.film.scenes)
  const scenes = output.film.scenes.map(s => {
    const chart = s.layout === 'bar_chart' || s.layout === 'line_chart' ? chartOf(s.elements.map(e => e.text)) : null
    return { ...s, sourceLine: s.sources.flatMap(id => lineOf.get(id) ?? []), elements: s.elements.map((e, i) => ({ ...e, ...(chart?.ok ? { value: chart.values[i] } : {}) })) }
  })
  const used = made.texts.filter((_, i) => named.some(id => made.places.get(id)?.from === i)), pages = used.length > 0 ? used : made.texts
  const read = (outlet: 'youtube' | 'podcast') => `Read ${pages.length === 1 ? 'the text' : 'the texts'} behind this film, free of charge:\n${pages.map(t => `${t.title}: ${pageOf(t, outlet)}`).join('\n')}`
  // A documentary that is made from a news item too carries the news film's line: education, and no advice.
  const honest = made.texts.every(t => t.kind === 'news') ? `${FILM_HONEST_NEWS}\n\n${NEWS_CLOSING}` : made.texts.some(t => t.kind === 'news') ? `${FILM_HONEST_MIXED}\n\n${NEWS_CLOSING}` : FILM_HONEST
  const note = made.texts.find(t => t.note !== null)?.note
  return { name: `${stem}.json`, text: JSON.stringify({
    title: output.title, fileStem: stem, format: 'film', film: film.format, question: output.film.question, thumbnailText: output.film.thumbnailText, series: film.format === 'documentary' ? (note ? seriesOf(note.category) : '') : 'News and analysis',
    voice, madeFrom: made.texts.map(t => t.id).join(', '), credits: named.flatMap(id => lineOf.get(id) ?? []), script: { scenes },
    pack: { description: output.film.description, tags: output.film.tags, sources: named.flatMap(id => { const p = made.places.get(id); return p && p.address !== '' ? [`${p.line} ${p.address}`] : [] }),
      youtube: { read: read('youtube'), honest }, podcast: { read: read('podcast'), honest } },
  }, null, 1) }
}

/** What the screen shows of a checked film (data only): its scenes with their sources in words. */
export interface FilmPreview extends Omit<VideoPreview, 'scenes'> { question: string; scenes: (FilmScene & { sourceLine: string[] })[] }
export function filmPreview(output: FilmOutput, compiled: CompiledPrompt): FilmPreview {
  const lineOf = new Map(filmSources(compiled.brief.film?.materials ?? []).map(s => [s.id, s.line] as const)), { question, thumbnailText, description, tags, scenes } = output.film
  // The calm pace of the kit with its pauses: about 128 words a minute; the page of sources and the end card add some twenty seconds.
  const words = scenes.reduce((n, s) => n + s.narration.reduce((m, l) => m + countWords(l), 0), 0)
  return { title: output.title, thumbnailText, description, tags: tags.slice(), minutes: Math.max(0.5, Math.round((words / 128 + 0.35) * 2) / 2), question, scenes: scenes.map(s => ({ ...s, sourceLine: s.sources.flatMap(id => lineOf.get(id) ?? []) })) }
}
