// P-2 (D434): one search for every Content Studio box that asks for a study
// note (or, on the Social tab, a study note or a practice set). What the
// owner types — an ID, an address, or a few words of the title — becomes a
// short list of published items to choose from. Reads only; flat queries;
// every title word must appear (any order, without case); %, _ and \ are
// matched as themselves.
import { checkRead } from '@/lib/db-check'
import { getServerSupabase } from '@/lib/supabase-server'

export type FindKinds = 'notes' | 'notes-and-sets'

export type ContentLookup =
  | { kind: 'id'; table: 'articles' | 'question_sets'; contentId: string }
  | { kind: 'slug'; tables: ('articles' | 'question_sets')[]; slug: string }
  | { kind: 'words'; words: string[] }

export const FIND_TEXT_MAX = 300
export const FIND_WORDS_MIN = 3
export const FIND_WORDS_MAX = 120
export const FIND_WORD_COUNT_MAX = 8
export const FIND_MATCHES_MAX = 10

export interface ContentMatch {
  contentId: string
  title: string
  /** 'note' for a study note, 'set' for a practice set, 'lesson' for a lesson of a published course (lesson-source.ts). */
  kind: 'note' | 'set' | 'lesson'
  /** The note's subject, or '' (sets carry none). */
  subjectTitle: string
}

export type ContentFind =
  | { kind: 'matches'; matches: ContentMatch[]; more: boolean }
  | { kind: 'error' }

/** The words of a title search: lower case, split on spaces and on `*` (a wildcard to the database, so never sent), each once, at most FIND_WORD_COUNT_MAX. */
export function wordsOf(text: string): string[] {
  const words: string[] = []
  for (const w of text.toLowerCase().split(/[\s*]+/)) if (w !== '' && !words.includes(w)) words.push(w)
  return words.slice(0, FIND_WORD_COUNT_MAX)
}

/** One word as a safe ilike pattern: % and _ and \ are matched as themselves. */
export function wordPattern(word: string): string {
  return `%${word.replace(/[\\%_]/g, c => `\\${c}`)}%`
}

/** What the owner typed, read as an ID, an address, a bare address name, or title words; null when none fits. */
export function contentLookupOf(raw: unknown, kinds: FindKinds): ContentLookup | null {
  if (typeof raw !== 'string') return null
  const typed = raw.trim()
  if (typed === '' || typed.length > FIND_TEXT_MAX) return null
  for (let i = 0; i < typed.length; i++) {
    const code = typed.charCodeAt(i)
    if (code < 32 || code === 127) return null
  }
  const sets = kinds === 'notes-and-sets'
  const note = /^AB-ART-([0-9]{1,10})$/i.exec(typed)
  if (note) return { kind: 'id', table: 'articles', contentId: `AB-ART-${note[1].padStart(5, '0')}` }
  const set = /^AB-QZ-([0-9]{1,10})$/i.exec(typed)
  if (set) return sets ? { kind: 'id', table: 'question_sets', contentId: `AB-QZ-${set[1].padStart(5, '0')}` } : null
  const slug = '([a-z0-9]+(?:-[a-z0-9]+)*)\\/?(?:[?#].*)?$'
  const setAddress = new RegExp(`(?:^|\\/)practice-questions\\/${slug}`).exec(typed)
  if (setAddress) return sets ? { kind: 'slug', tables: ['question_sets'], slug: setAddress[1] } : null
  const noteAddress = new RegExp(`(?:^|\\/)(?:study\\/[a-z0-9-]+|articles)\\/${slug}`).exec(typed)
  if (noteAddress) return { kind: 'slug', tables: ['articles'], slug: noteAddress[1] }
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(typed) && typed.length <= 200) {
    return { kind: 'slug', tables: sets ? ['articles', 'question_sets'] : ['articles'], slug: typed }
  }
  const words = typed.replace(/\s+/g, ' ')
  if (words.length < FIND_WORDS_MIN || words.length > FIND_WORDS_MAX) return null
  const list = wordsOf(words)
  return list.length === 0 ? null : { kind: 'words', words: list }
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

const COLUMNS: Record<'articles' | 'question_sets', string> = {
  articles: 'content_id, title, category, category_title',
  question_sets: 'content_id, title',
}

function matchOf(table: 'articles' | 'question_sets', row: Record<string, unknown>): ContentMatch | null {
  const contentId = str(row.content_id)
  const title = str(row.title).trim()
  if (contentId === '' || title === '') return null
  return table === 'articles'
    ? { contentId, title, kind: 'note', subjectTitle: str(row.category_title) || str(row.category) }
    : { contentId, title, kind: 'set', subjectTitle: '' }
}

/** Published items for a lookup: notes first, then sets; at most FIND_MATCHES_MAX, with `more` when the search found more. */
export async function findContent(lookup: ContentLookup, kinds: FindKinds): Promise<ContentFind> {
  const supabase = getServerSupabase('admin')
  const tables: ('articles' | 'question_sets')[] =
    lookup.kind === 'id' ? [lookup.table] : lookup.kind === 'slug' ? lookup.tables : kinds === 'notes-and-sets' ? ['articles', 'question_sets'] : ['articles']
  const matches: ContentMatch[] = []
  let more = false
  for (const table of tables) {
    let query = supabase.from(table).select(COLUMNS[table]).eq('status', 'published')
    if (lookup.kind === 'id') query = query.eq('content_id', lookup.contentId)
    else if (lookup.kind === 'slug') query = query.eq('slug', lookup.slug)
    else for (const word of lookup.words) query = query.ilike('title', wordPattern(word))
    const read = checkRead(await query.order('title', { ascending: true }).limit(FIND_MATCHES_MAX + 1), `content studio: find ${table}`)
    if (!read.ok) return { kind: 'error' }
    for (const row of (read.data ?? []) as unknown as Record<string, unknown>[]) {
      const match = matchOf(table, row)
      if (match) matches.push(match)
    }
  }
  // P-2b (D436): an address name that finds nothing is searched as title words ("deferred-tax-explained").
  if (matches.length === 0 && lookup.kind === 'slug') return findContent({ kind: 'words', words: wordsOf(lookup.slug.replace(/-/g, ' ')) }, kinds)
  if (matches.length > FIND_MATCHES_MAX) more = true
  return { kind: 'matches', matches: matches.slice(0, FIND_MATCHES_MAX), more }
}
