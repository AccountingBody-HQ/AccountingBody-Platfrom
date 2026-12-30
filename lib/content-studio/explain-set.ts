// The "Explain a question" tab's set lookup (E4b-2, D401): from what the owner
// types (a set ID, a set address or words of its title) to one published
// practice set with its questions in page order, each marked as explained,
// not suitable, or ready to explain. Reads only; flat queries; no write.
import { checkRead } from '@/lib/db-check'
import { explainerPath } from '@/lib/explainer'
import { getServerSupabase } from '@/lib/supabase-server'
import { defaultLevelOf, needsValidAsAt } from './brief'
import { briefQuestionOf } from './explainer'
import { wordPattern, wordsOf } from './find-content'
import { readStudyNote } from './note'
import { WORDING } from './wording'
import type { LevelId } from '@/lib/content-engine'

export type SetLookup =
  | { kind: 'id'; contentId: string }
  | { kind: 'slug'; slug: string }
  | { kind: 'words'; words: string }

export const SET_WORDS_MIN = 3
export const SET_WORDS_MAX = 120
export const SET_MATCHES_MAX = 10

/** What the owner typed, read as a set ID (AB-QZ-<digits>, five digits at least), a set address, or title words; null when none fits. */
export function setLookupOf(raw: unknown): SetLookup | null {
  if (typeof raw !== 'string') return null
  const typed = raw.trim()
  if (typed === '' || typed.length > 300) return null
  const id = /^AB-QZ-([0-9]{1,10})$/i.exec(typed)
  if (id) return { kind: 'id', contentId: `AB-QZ-${id[1].padStart(5, '0')}` }
  const address = /(?:^|\/)practice-questions\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?(?:[?#].*)?$/.exec(typed)
  if (address) return { kind: 'slug', slug: address[1] }
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(typed) && typed.length <= 200) return { kind: 'slug', slug: typed }
  const words = typed.replace(/\s+/g, ' ')
  if (words.length < SET_WORDS_MIN || words.length > SET_WORDS_MAX) return null
  return { kind: 'words', words }
}


export interface ExplainQuestionView {
  id: string
  /** The question's number on the practice page (1 = first by question order). */
  number: number
  text: string
  options: string[]
  correctIndex: number | null
  /** False when the question cannot be explained (not four options and a correct answer). */
  suitable: boolean
  /** The explainer page's address when the question already has one. */
  explainedPath: string | null
}

export interface ExplainSetView {
  contentId: string
  title: string
  slug: string
  /** The set's home (its study note's, D396); its explainers follow it. */
  home: 'accountingbody.com' | 'ethiotax.com'
  defaultLevel: LevelId
  needsValidAsAt: boolean
  /** Why nothing in the set can be explained yet, or null. */
  problem: string | null
  questions: ExplainQuestionView[]
}

export type SetFind =
  | { kind: 'set'; set: ExplainSetView }
  | { kind: 'matches'; matches: { contentId: string; title: string }[]; more: boolean }
  | { kind: 'none' }
  | { kind: 'error' }

const SET_COLUMNS = 'id, content_id, slug, title, status, article_slug'
const QUESTION_COLUMNS = 'id, set_id, question_order, type, question_text, option_a, option_b, option_c, option_d, correct_index'

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function findExplainSet(lookup: SetLookup): Promise<SetFind> {
  const supabase = getServerSupabase('admin')
  let row: Record<string, unknown> | null = null
  if (lookup.kind === 'words') {
    // P-2 (D434): every word must appear, in any order, as in every other Content Studio search.
    const words = wordsOf(lookup.words)
    if (words.length === 0) return { kind: 'none' }
    let query = supabase.from('question_sets').select('content_id, title').eq('status', 'published')
    for (const word of words) query = query.ilike('title', wordPattern(word))
    const read = checkRead(
      await query.order('title', { ascending: true }).limit(SET_MATCHES_MAX + 1),
      'content studio: explain set search',
    )
    if (!read.ok) return { kind: 'error' }
    const rows = ((read.data ?? []) as Record<string, unknown>[]).filter(r => str(r.content_id) && str(r.title))
    if (rows.length === 0) return { kind: 'none' }
    if (rows.length > 1) return { kind: 'matches', matches: rows.slice(0, SET_MATCHES_MAX).map(r => ({ contentId: str(r.content_id), title: str(r.title) })), more: rows.length > SET_MATCHES_MAX }
    return findExplainSet({ kind: 'id', contentId: str(rows[0].content_id) })
  }
  const read = checkRead(
    lookup.kind === 'id'
      ? await supabase.from('question_sets').select(SET_COLUMNS).eq('content_id', lookup.contentId).eq('status', 'published').limit(1).maybeSingle()
      : await supabase.from('question_sets').select(SET_COLUMNS).eq('slug', lookup.slug).eq('status', 'published').limit(1).maybeSingle(),
    'content studio: explain set',
  )
  if (!read.ok) return { kind: 'error' }
  row = read.data as Record<string, unknown> | null
  // P-2b (D436): an address name that finds nothing is searched as title words.
  if (!row && lookup.kind === 'slug') return findExplainSet({ kind: 'words', words: lookup.slug.replace(/-/g, ' ') })
  if (!row || !str(row.id) || !str(row.slug) || !str(row.content_id)) return { kind: 'none' }

  const questionsRead = checkRead(
    await supabase.from('questions').select(QUESTION_COLUMNS).eq('set_id', str(row.id)).order('question_order', { ascending: true }),
    'content studio: explain set questions',
  )
  if (!questionsRead.ok) return { kind: 'error' }
  const explainersRead = checkRead(
    await supabase.from('question_explainers').select('question_id, slug').eq('set_id', str(row.id)),
    'content studio: explain set explainers',
  )
  if (!explainersRead.ok) return { kind: 'error' }
  const explained = new Map(((explainersRead.data ?? []) as Record<string, unknown>[]).map(r => [str(r.question_id), str(r.slug)] as const))

  // The note gives the home, the default level and whether a date is needed (as the publish route reads it).
  let note: Awaited<ReturnType<typeof readStudyNote>> = { kind: 'not-found' }
  const articleSlug = str(row.article_slug)
  if (articleSlug) {
    const idRead = checkRead(
      await supabase.from('articles').select('content_id').eq('slug', articleSlug).eq('status', 'published').limit(1).maybeSingle(),
      'content studio: explain set note id',
    )
    if (!idRead.ok) return { kind: 'error' }
    const idRow = idRead.data as Record<string, unknown> | null
    if (idRow && str(idRow.content_id)) note = await readStudyNote(str(idRow.content_id))
    if (note.kind === 'error') return { kind: 'error' }
  }

  const slug = str(row.slug)
  const rows = ((questionsRead.data ?? []) as Record<string, unknown>[])
    .filter(q => str(q.id))
    .sort((a, b) => Number(a.question_order ?? 0) - Number(b.question_order ?? 0))
  const questions: ExplainQuestionView[] = rows.map((q, i) => {
    const brief = briefQuestionOf(q)
    const explainerSlug = explained.get(str(q.id))
    return {
      id: str(q.id),
      number: i + 1,
      text: str(q.question_text).trim(),
      options: [q.option_a, q.option_b, q.option_c, q.option_d].map(o => str(o).trim()),
      correctIndex: brief ? brief.correctIndex : null,
      suitable: brief !== null,
      explainedPath: explainerSlug ? explainerPath(slug, explainerSlug) : null,
    }
  })
  return {
    kind: 'set',
    set: {
      contentId: str(row.content_id),
      title: str(row.title),
      slug,
      home: note.kind === 'found' ? note.note.home : 'accountingbody.com',
      defaultLevel: note.kind === 'found' ? defaultLevelOf(note.note) : 'acca',
      needsValidAsAt: note.kind === 'found' ? needsValidAsAt(note.note) : false,
      problem: note.kind === 'found' ? null : WORDING.explainerNoNote,
      questions,
    },
  }
}
