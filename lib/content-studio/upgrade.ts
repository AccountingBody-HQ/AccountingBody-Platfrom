// The legacy-note upgrade (D410): an existing published study note is
// rewritten by the engine from its own text (the gate checks the new note
// covers the old one) and the SAME articles row is updated. Kept: the
// address, the ID, the title, the subject, the owner and sites, the publish
// date and the practice-set link. Changed: the page text, its blocks, the
// summary (and the search description and reading time made from it), the
// quality record and the updated date. The old values are saved first in
// public.article_revisions, so every version can be restored.
import { normaliseArticle } from '@/lib/article-normaliser'
import type { Brief, CompiledPrompt, DocumentOutput } from '@/lib/content-engine'
import type { RegistryColumns } from '@/lib/question-registry'
import type { Subject } from '@/lib/subjects-rules'
import { eticpaOf, needsValidAsAt, subjectOf, topicOf } from './brief'
import { documentBrief, documentHtml } from './document'
import type { StudyNote } from './note'
import type { StudioLevel } from './qualification-levels'
import { isAddedSubject, listedOf } from './subject-rules'
import { WORDING } from './wording'

type Made<T> = ({ ok: true } & T) | { ok: false; message: string }

/** The articles columns an upgrade overwrites; their old values are what a revision keeps. */
export const UPGRADE_COLUMNS = [
  'content', 'content_blocks', 'excerpt', 'seo_description', 'read_time', 'ai_summary', 'ai_key_terms',
  'content_type', 'blueprint', 'prompt_id', 'prompt_version', 'model', 'quality_score', 'valid_as_at', 'updated_at',
] as const

export type UpgradeChoices = { level: StudioLevel; validAsAt?: string }

/** The brief of an upgrade: a study note on the note's own topic, subject and module, written from the note itself. */
export function upgradeBrief(note: StudyNote, choices: UpgradeChoices, subjects: readonly Subject[] = []): Made<{ brief: Brief }> {
  const eticpa = eticpaOf(note)
  return documentBrief(
    {
      contentType: 'study-note',
      topic: topicOf(note.title),
      // S-1d: a note in an added subject keeps that subject (its own rules); the rules come from the note's category.
      subject: isAddedSubject(note.category, subjects) ? note.category : subjectOf(note),
      category: note.category,
      level: choices.level,
      ...(eticpa ? { eticpa } : {}),
      ...(needsValidAsAt(note) && choices.validAsAt !== undefined ? { validAsAt: choices.validAsAt } : {}),
    },
    note,
    subjects,
  )
}

export type UpgradeUpdate = Record<string, unknown> & { content: string; updated_at: string }

/** The new values of the upgraded columns (never the title, address, ID, category, owner, sites or publish date). */
export function upgradeUpdateOf(note: StudyNote, output: DocumentOutput, compiled: CompiledPrompt, registry: RegistryColumns, now: Date): Made<{ update: UpgradeUpdate }> {
  const notReady = { ok: false as const, message: WORDING.notPublishable }
  if (compiled.blueprintId !== 'study-note') return notReady
  const summary = output.summary.trim()
  const html = documentHtml(output, compiled)
  if (!summary || !html.trim()) return notReady
  let article
  try {
    article = normaliseArticle(JSON.stringify({
      title: note.title,
      content: html,
      excerpt: summary,
      category: note.category,
      category_title: note.categoryTitle,
      status: 'published',
    }), listedOf(compiled.brief.subject === 'general' ? compiled.brief.subjectRules : undefined)).article
  } catch {
    return notReady
  }
  return {
    ok: true,
    update: {
      content: html,
      content_blocks: output.document,
      excerpt: summary,
      seo_description: article.seo_description,
      read_time: article.read_time,
      ai_summary: summary,
      ai_key_terms: output.keyTerms,
      content_type: 'study-note',
      blueprint: compiled.blueprintId,
      ...registry,
      valid_as_at: output.validAsAt,
      updated_at: now.toISOString(),
    },
  }
}
