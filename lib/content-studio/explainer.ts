// The Question Explainer (D401): from one published practice question to the
// brief, and from a checked answer to the question_explainers row. The
// server always rebuilds the brief from the database question, its set and
// the set's study note; nothing the browser sends is used as the question.
import { isIsoDate } from '@/lib/content-engine/brief'
import { DIFFICULTIES, renderBlocks, validateBrief } from '@/lib/content-engine'
import type { Brief, BriefQuestion, CompiledPrompt, ExplainerOutput } from '@/lib/content-engine'
import { checkRead } from '@/lib/db-check'
import type { RegistryColumns } from '@/lib/question-registry'
import type { Subject } from '@/lib/subjects-rules'
import { getServerSupabase } from '@/lib/supabase-server'
import { eticpaOf, needsValidAsAt, subjectOf, topicOf } from './brief'
import { readStudyNote, type StudyNote } from './note'
import { jurisdictionOf, levelFieldsOf, type StudioLevel } from './qualification-levels'
import { subjectFieldsOf } from './subject-rules'
import { WORDING } from './wording'

type Made<T> = ({ ok: true } & T) | { ok: false; message: string }

/** A question id as a uuid in lower case, or null. */
export function normaliseQuestionId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const id = raw.trim().toLowerCase()
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null
}

/** The question columns the explainer reads (flat, no embedded relations). */
export const EXPLAINER_QUESTION_COLUMNS = 'id, set_id, question_order, type, question_text, option_a, option_b, option_c, option_d, correct_index, explanation, difficulty'

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The engine's question from a database row: a multiple-choice question
 * with four options and an answer from A to D, or null (a written answer or
 * a broken row cannot be explained by this blueprint).
 */
export function briefQuestionOf(row: Record<string, unknown>): BriefQuestion | null {
  const type = row.type === undefined || row.type === null ? 'multiple-choice' : row.type
  if (type !== 'multiple-choice') return null
  const questionText = text(row.question_text)
  const options = [row.option_a, row.option_b, row.option_c, row.option_d].map(text)
  const correctIndex = row.correct_index
  if (!questionText || questionText.length > 5000 || options.some(o => !o)) return null
  if (typeof correctIndex !== 'number' || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) return null
  return { questionText, options, correctIndex, explanation: typeof row.explanation === 'string' ? row.explanation.trim() : '' }
}

/** `level`: one of today's six, or (QF-4c) the address of a qualification added in the Subjects list. */
export type ExplainerChoices = { level: StudioLevel; validAsAt?: string }

/** The brief of an explainer: the question from the database, the rest from its study note. */
export function explainerBrief(note: StudyNote, question: BriefQuestion, difficulty: unknown, choices: ExplainerChoices, subjects: readonly Subject[] = []): Made<{ brief: Brief }> {
  const eticpa = eticpaOf(note)
  const brief: Brief = {
    contentType: 'question-explainer',
    topic: topicOf(note.title),
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(note.category, subjectOf(note), subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, note.eticpaLevel && note.eticpaModule ? 'ethiopia' : 'uk-ifrs'),
    ...((DIFFICULTIES as readonly unknown[]).includes(difficulty) ? { difficulty: difficulty as Brief['difficulty'] } : {}),
    ...(eticpa ? { eticpa } : {}),
    question,
  }
  if (needsValidAsAt(note)) {
    if (!isIsoDate(choices.validAsAt)) return { ok: false, message: WORDING.validAsAtNeeded }
    brief.validAsAt = choices.validAsAt
  }
  const checked = validateBrief(brief)
  if (!checked.brief) return { ok: false, message: WORDING.somethingWrong }
  return { ok: true, brief: checked.brief }
}

/** The address part made from the title: lowercase letters and digits joined by hyphens, at most 100 characters. */
export function explainerSlugOf(title: string): string {
  const words = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  let slug = ''
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word
    if (next.length > 100) break
    slug = next
  }
  return slug
}

export type ExplainerRow = {
  question_id: string
  set_id: string
  slug: string
  title: string
  summary: string
  content: string
  content_blocks: { blocks: unknown[] }
  blueprint: 'question-explainer'
  status: 'published'
  published_at: string
} & RegistryColumns

/** The question_explainers row of a checked answer. */
export function explainerRowOf(
  output: ExplainerOutput,
  compiled: CompiledPrompt,
  registry: RegistryColumns,
  now: Date,
  ids: { questionId: string; setId: string },
): Made<{ row: ExplainerRow }> {
  const notReady = { ok: false as const, message: WORDING.notPublishable }
  if (compiled.blueprintId !== 'question-explainer') return notReady
  const title = output.title.trim()
  const summary = output.summary.trim()
  const slug = explainerSlugOf(title)
  const content = renderBlocks(output.explainer.blocks)
  if (!title || title.length > 90 || !summary || summary.length > 300 || !slug || !content.trim()) return notReady
  return {
    ok: true,
    row: {
      question_id: ids.questionId,
      set_id: ids.setId,
      slug,
      title,
      summary,
      content,
      content_blocks: output.explainer,
      blueprint: 'question-explainer',
      ...registry,
      status: 'published',
      published_at: now.toISOString(),
    },
  }
}

export interface ExplainerTarget {
  questionId: string
  setId: string
  setSlug: string
  question: BriefQuestion
  difficulty: unknown
  note: StudyNote
}

export type TargetRead = { kind: 'found'; target: ExplainerTarget } | { kind: 'refused'; status: number; message: string } | { kind: 'error' }

/** The question, its published set and the set's published study note, read from the database. */
export async function readExplainerTarget(rawId: unknown): Promise<TargetRead> {
  const questionId = normaliseQuestionId(rawId)
  if (!questionId) return { kind: 'refused', status: 404, message: WORDING.questionNotFound }
  const supabase = getServerSupabase('admin')
  const questionRead = checkRead(
    await supabase.from('questions').select(EXPLAINER_QUESTION_COLUMNS).eq('id', questionId).limit(1).maybeSingle(),
    'content studio: explainer question',
  )
  if (!questionRead.ok) return { kind: 'error' }
  const row = questionRead.data as Record<string, unknown> | null
  if (!row || typeof row.set_id !== 'string') return { kind: 'refused', status: 404, message: WORDING.questionNotFound }

  const setRead = checkRead(
    await supabase.from('question_sets').select('id, slug, status, article_slug').eq('id', row.set_id).limit(1).maybeSingle(),
    'content studio: explainer set',
  )
  if (!setRead.ok) return { kind: 'error' }
  const set = setRead.data as Record<string, unknown> | null
  if (!set || set.status !== 'published' || typeof set.slug !== 'string' || !set.slug) {
    return { kind: 'refused', status: 404, message: WORDING.questionNotFound }
  }
  const question = briefQuestionOf(row)
  if (!question) return { kind: 'refused', status: 400, message: WORDING.explainerNotSuitable }

  const articleSlug = typeof set.article_slug === 'string' ? set.article_slug : ''
  if (!articleSlug) return { kind: 'refused', status: 400, message: WORDING.explainerNoNote }
  const idRead = checkRead(
    await supabase.from('articles').select('content_id').eq('slug', articleSlug).eq('status', 'published').limit(1).maybeSingle(),
    'content studio: explainer note id',
  )
  if (!idRead.ok) return { kind: 'error' }
  const idRow = idRead.data as Record<string, unknown> | null
  if (!idRow || typeof idRow.content_id !== 'string') return { kind: 'refused', status: 400, message: WORDING.explainerNoNote }
  const noteRead = await readStudyNote(idRow.content_id)
  if (noteRead.kind === 'error') return { kind: 'error' }
  if (noteRead.kind === 'not-found') return { kind: 'refused', status: 400, message: WORDING.explainerNoNote }

  return {
    kind: 'found',
    target: { questionId, setId: row.set_id, setSlug: set.slug, question, difficulty: row.difficulty, note: noteRead.note },
  }
}
