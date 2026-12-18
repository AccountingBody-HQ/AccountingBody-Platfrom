// TP-3 (D602, D603, D621): the public exam-paper pages. Server only.
//
// A paper is a list of topics (qualification_papers, set in the admin); its
// study notes and practice sets are the published Accounting Body items that
// carry ANY of those topics (articles.topics, question_sets.topics). Nothing is
// ever tagged to a paper. Hidden papers are never shown (the page answers 404).
//
// Reads are cached for an hour behind the cache guard and tagged 'topics', so an
// admin topic or paper save (lib/topics-http.ts refreshTopicsCache) shows at
// once; the item lists are also tagged 'articles' and 'question-sets'. A failed
// read is never cached: the cached function throws and the page shows its error.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { withOneRetry } from '@/lib/read-retry'
import { getServerSupabase } from '@/lib/supabase-server'
import { paperHref, type PublicPaper } from '@/lib/paper-path'
import { PAPER_COLUMNS, TOPIC_COLUMNS, paperFromRow, sortPapers, topicFromRow, type Paper, type Topic } from '@/lib/topics-rules'
import type { ArticleSummary } from '@/lib/db'

export { paperHref, type PublicPaper }

export interface PaperNote { slug: string; title: string; category: string; topics: string[] }
export interface PaperSet { slug: string; title: string; topics: string[] }

/** A paper as the public pages show it, or null when it is hidden or its address does not start with its qualification. */
export function toPublicPaper(p: Paper, topicNames: ReadonlyMap<string, string>): PublicPaper | null {
  const prefix = `${p.qualificationSlug}-`
  if (!p.shown || !p.slug.startsWith(prefix) || p.slug.length === prefix.length) return null
  return {
    slug: p.slug, short: p.slug.slice(prefix.length), qualificationSlug: p.qualificationSlug,
    code: p.code, name: p.name, stage: p.stage,
    topics: p.topics.filter(t => topicNames.has(t)).map(t => ({ slug: t, name: topicNames.get(t) as string })),
  }
}

async function fetchShownPapers(): Promise<PublicPaper[]> {
  const client = getServerSupabase('publicRead')
  const [t, p] = await Promise.all([
    client.from('study_topics').select(TOPIC_COLUMNS).eq('shown', true).limit(5000),
    client.from('qualification_papers').select(PAPER_COLUMNS).eq('shown', true).limit(5000),
  ])
  if (t.error || p.error) throw new Error(`fetchShownPapers: read failed (status ${t.status}/${p.status})`)
  const names = new Map(((t.data ?? []) as unknown[]).map(topicFromRow).filter((x): x is Topic => x !== null).map(x => [x.slug, x.name]))
  const papers = sortPapers(((p.data ?? []) as unknown[]).map(paperFromRow).filter((x): x is Paper => x !== null))
  return papers.map(x => toPublicPaper(x, names)).filter((x): x is PublicPaper => x !== null)
}

const PAPERS_KEY = ['public-papers']
const guardedPapers = guardCachedRead(PAPERS_KEY, () =>
  unstable_cache(() => withOneRetry(fetchShownPapers), PAPERS_KEY, { revalidate: 3600, tags: ['topics'] })()
)

/** Every shown paper (all qualifications), in the admin's order. Throws on a failed read. */
export const getShownPapers = cache(async (): Promise<PublicPaper[]> => guardedPapers())

/** The shown papers of one qualification; [] when none or when they cannot be read (the qualification home then shows its stages as before). */
export async function papersOfQualification(qualificationSlug: string): Promise<PublicPaper[]> {
  try {
    return (await getShownPapers()).filter(p => p.qualificationSlug === qualificationSlug)
  } catch {
    console.error('papersOfQualification: papers read failed')
    return []
  }
}

const PAGE = 1000

async function readOverlapping<T>(table: 'articles' | 'question_sets', columns: string, topics: string[]): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error, status } = await getServerSupabase('publicRead')
      .from(table)
      .select(columns)
      .eq('status', 'published')
      .contains('show_on_sites', ['ab'])
      .overlaps('topics', topics)
      .order('title', { ascending: true })
      .order('slug', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error || !Array.isArray(data)) throw new Error(`paper items: ${table} read failed (status ${status})`)
    out.push(...(data as T[]))
    if (data.length < PAGE) return out
  }
  return out
}

async function fetchPaperItems(topics: string[]): Promise<{ notes: PaperNote[]; sets: PaperSet[] }> {
  if (topics.length === 0) return { notes: [], sets: [] }
  const [notes, sets] = await Promise.all([
    readOverlapping<PaperNote>('articles', 'slug, title, category, topics', topics),
    readOverlapping<PaperSet>('question_sets', 'slug, title, topics', topics),
  ])
  return { notes, sets }
}

const ITEMS_KEY = ['public-paper-items']
const guardedItems = guardCachedRead(ITEMS_KEY, (topics: string[]) =>
  unstable_cache(() => withOneRetry(() => fetchPaperItems(topics)), [...ITEMS_KEY, ...topics], { revalidate: 3600, tags: ['topics', 'articles', 'question-sets'] })()
)

/** The published notes and sets carrying any of the paper's topics. Throws on a failed read. */
export const getPaperItems = cache(async (paper: PublicPaper) => guardedItems(paper.topics.map(t => t.slug)))

// D625: the A–Z notes list of a qualification home. The notes are the
// published Accounting Body notes of the qualification's SHOWN papers — those
// carrying any topic of any of them, each note once — in the columns and order
// of the exam_body list it replaces (lib/db.ts getArticlesByCategory).
const QUALIFICATION_NOTE_COLUMNS = 'id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at, author_name'
const QUALIFICATION_NOTES_KEY = ['qualification-notes']
const guardedQualificationNotes = guardCachedRead(QUALIFICATION_NOTES_KEY, (topics: string[]) =>
  unstable_cache(() => withOneRetry(() => readOverlapping<ArticleSummary>('articles', QUALIFICATION_NOTE_COLUMNS, topics)), [...QUALIFICATION_NOTES_KEY, ...topics], { revalidate: 3600, tags: ['topics', 'articles'] })()
)

/**
 * The A–Z notes of a qualification home (D625): the notes of its shown papers,
 * or null when it has no shown paper with a topic (the home then keeps the
 * exam_body list, as before). Throws on a failed read of the notes.
 */
export async function notesOfShownPapers(papers: readonly PublicPaper[]): Promise<ArticleSummary[] | null> {
  const topics = Array.from(new Set(papers.flatMap(p => p.topics.map(t => t.slug)))).sort()
  if (topics.length === 0) return null
  const seen = new Set<string>()
  const notes: ArticleSummary[] = []
  for (const n of await guardedQualificationNotes(topics)) {
    if (seen.has(n.slug)) continue
    seen.add(n.slug)
    notes.push(n)
  }
  return notes
}

/**
 * The paper's topics, each with the notes listed under it. A note that carries
 * several of the paper's topics is listed once, under its own most central one
 * (the first of its topics that the paper has). Topics with no note are left out.
 */
export function notesByTopic(paper: PublicPaper, notes: readonly PaperNote[]): { slug: string; name: string; notes: PaperNote[] }[] {
  const inPaper = new Set(paper.topics.map(t => t.slug))
  const by = new Map<string, PaperNote[]>()
  const seen = new Set<string>()
  for (const n of notes) {
    if (seen.has(n.slug)) continue
    const home = n.topics.find(t => inPaper.has(t))
    if (!home) continue
    seen.add(n.slug)
    by.set(home, [...(by.get(home) ?? []), n])
  }
  return paper.topics.filter(t => by.has(t.slug)).map(t => ({ ...t, notes: (by.get(t.slug) as PaperNote[]).slice().sort((a, b) => a.title.localeCompare(b.title, 'en-GB')) }))
}
