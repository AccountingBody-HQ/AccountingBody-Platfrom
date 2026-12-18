// Study notes and guides in the Content Studio (E3; D383, D384): the owner's
// choices, the brief they make, and the articles row a checked answer
// becomes. The server builds the brief, the page HTML and the row itself;
// nothing the browser sends is used as a prompt, as HTML or as a row.
import { isIsoDate } from '@/lib/content-engine/brief'
import {
  CONTENT_TYPES,
  ETICPA_MODULES,
  SUBJECT_KEYS,
  blueprintFor,
  renderDocument,
  sectionBlocks,
  sectionsFor,
  validateBrief,
} from '@/lib/content-engine'
import type { Block, Brief, CompiledPrompt, ContentType, DocumentOutput, SubjectKey } from '@/lib/content-engine'
import { topicsOfOutput } from '@/lib/content-engine/gate'
import type { TopicChoice } from '@/lib/content-engine/types'
import { normaliseArticle, validateNormalisedArticle } from '@/lib/article-normaliser'
import type { RegistryColumns } from '@/lib/question-registry'
import type { Subject } from '@/lib/subjects-rules'
import { topicOf } from './brief'
import { normaliseNoteId, type StudyNote } from './note'
import { CATEGORY_OF, categoryTitleOf, noteNeedsDate } from './note-options'
import { isStudioLevel, jurisdictionOf, levelFieldsOf, type StudioLevel } from './qualification-levels'
import { addedNoteSubjects, isAddedSubject, listedOf, subjectFieldsOf } from './subject-rules'
import { SUBJECT_OPTIONS, WORDING } from './wording'

/** The eleven content types written as a document (a note or a guide). */
export const DOCUMENT_TYPES: readonly ContentType[] = CONTENT_TYPES.filter(t => blueprintFor(t).blueprint.output === 'document')

/**
 * The subjects a note can be made for (the screen's list), each with the study
 * category its notes appear in (D386: ethics under Audit and Assurance,
 * business law under Business Management). "general" has no study category,
 * so it is not offered.
 */
export const NOTE_SUBJECTS: readonly { key: SubjectKey; category: string; title: string }[] = SUBJECT_OPTIONS.map(s => ({
  key: s.id,
  category: CATEGORY_OF[s.id],
  title: categoryTitleOf(s.id),
}))

export const TOPIC_MIN = 3
export const TOPIC_MAX = 120

export interface DocumentChoices {
  contentType: ContentType
  topic: string
  /** One of NOTE_SUBJECTS' keys, or (S-1d) the address of a subject added in the admin Subjects list. */
  subject: string
  /** S-1d: the study category whose Subjects-list row gives the AI rules (an upgrade: the note's own); default the subject. */
  category?: string
  /** One of today's six levels, or (QF-4c) the address of a qualification added in the Subjects list. */
  level: StudioLevel
  eticpa?: { level: string; module: string }
  sourceNoteId?: string
  validAsAt?: string
}

type Made<T> = { ok: true } & T | { ok: false; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** An optional text field: absent or blank → undefined; not text → null (refused). */
function optionalText(value: unknown): string | undefined | null {
  if (value === undefined) return undefined
  if (typeof value !== 'string') return null
  return value.trim() === '' ? undefined : value.trim()
}

/** The owner's choices from a request body. `subjects`: the admin Subjects list (S-1d: its shown added subjects are offered too). */
export function parseDocumentChoices(body: unknown, subjects: readonly Subject[] = []): Made<{ choices: DocumentChoices }> {
  const wrong = { ok: false as const, message: WORDING.somethingWrong }
  if (!isRecord(body)) return wrong
  const { contentType, topic, subject, level } = body
  if (typeof contentType !== 'string' || !(DOCUMENT_TYPES as readonly string[]).includes(contentType)) return wrong
  if (typeof subject !== 'string' || !(NOTE_SUBJECTS.some(s => s.key === subject) || addedNoteSubjects(subjects).some(s => s.id === subject))) return wrong
  if (!isStudioLevel(level, subjects)) return wrong
  // A guide is written for its own subject (a tax guide is always Taxation).
  const preset = blueprintFor(contentType as ContentType).preset
  if (preset && preset.subject !== subject) return wrong
  if (typeof topic !== 'string') return wrong
  const cleanTopic = topic.trim().replace(/\s+/g, ' ')
  if (cleanTopic.length < TOPIC_MIN || cleanTopic.length > TOPIC_MAX) return { ok: false, message: WORDING.topicNeeded }

  const moduleText = optionalText(body.eticpaModule)
  const sourceText = optionalText(body.sourceNoteId)
  const validAsAt = optionalText(body.validAsAt)
  if (moduleText === null || sourceText === null || validAsAt === null) return wrong

  const choices: DocumentChoices = {
    contentType: contentType as ContentType,
    topic: cleanTopic,
    subject,
    level,
  }
  if (moduleText !== undefined) {
    // An open ETICPA module ("level-2/financial-accounting"); open modules are ATQ levels.
    const [moduleLevel, moduleSlug, extra] = moduleText.split('/')
    if (extra !== undefined || level !== 'eticpa-atq') return wrong
    if (!ETICPA_MODULES.some(m => m.level === moduleLevel && m.module === moduleSlug)) return wrong
    choices.eticpa = { level: moduleLevel, module: moduleSlug }
  }
  if (sourceText !== undefined) {
    const id = normaliseNoteId(sourceText)
    if (!id) return { ok: false, message: WORDING.notFound }
    choices.sourceNoteId = id
  }
  if (validAsAt !== undefined) choices.validAsAt = validAsAt
  return { ok: true, choices }
}

/** Tax notes and tax guides are written as at a date. */
export function documentNeedsValidAsAt(choices: Pick<DocumentChoices, 'subject' | 'contentType'>): boolean {
  return noteNeedsDate(choices.contentType as never, choices.subject as never)
}

/**
 * The engine's brief. The same choices (and the same Subjects list) always make
 * the same brief (and so the same prompt). S-1d: a subject added in the
 * Subjects list is the engine's general subject with its own rules; a built-in
 * subject carries rules only when its AI rules box is filled.
 */
/** `topics` (TP-1, D607): the admin topic list; when given, the writer is asked for the note's topics. */
export function documentBrief(choices: DocumentChoices, source: StudyNote | null, subjects: readonly Subject[] = [], topics: readonly TopicChoice[] = []): Made<{ brief: Brief }> {
  const category = choices.category ?? choices.subject
  const known = (SUBJECT_KEYS as readonly string[]).includes(choices.subject)
  if (!known && !isAddedSubject(choices.subject, subjects)) return { ok: false, message: WORDING.somethingWrong }
  const brief: Brief = {
    contentType: choices.contentType,
    topic: choices.topic,
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(category, known ? choices.subject as SubjectKey : 'general', subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, choices.level.startsWith('eticpa') ? 'ethiopia' : 'uk-ifrs'),
    ...(choices.eticpa ? { eticpa: choices.eticpa } : {}),
    ...(source ? { source: { contentId: source.contentId, title: topicOf(source.title), slug: source.slug, html: source.html } } : {}),
    ...(topics.length ? { topicChoices: topics.map(t => ({ slug: t.slug, subject: t.subject })) } : {}),
  }
  if (documentNeedsValidAsAt(choices)) {
    if (!isIsoDate(choices.validAsAt)) return { ok: false, message: WORDING.validAsAtNeeded }
    brief.validAsAt = choices.validAsAt
  }
  const checked = validateBrief(brief)
  if (!checked.brief) return { ok: false, message: WORDING.somethingWrong }
  return { ok: true, brief: checked.brief }
}

/** The page: the safe HTML made from the checked answer's blocks, section titles from the blueprint. */
export function documentHtml(output: DocumentOutput, compiled: CompiledPrompt): string {
  return renderDocument(output, sectionsFor(blueprintFor(compiled.brief.contentType)))
}

/** What the screen shows of a checked answer: its blocks as data, in the page's order (never HTML). */
export interface DocumentPreview {
  title: string
  summary: string
  sections: { title: string; blocks: Block[] }[]
}

export function documentPreview(output: DocumentOutput, compiled: CompiledPrompt): DocumentPreview {
  const byId = new Map(output.document.sections.map(s => [s.id, s.blocks] as const))
  const sections = sectionsFor(blueprintFor(compiled.brief.contentType))
    .filter(s => byId.has(s.id))
    .map(s => ({ title: s.title, blocks: sectionBlocks(s.title, byId.get(s.id) ?? []) }))
  return { title: output.title, summary: output.summary, sections }
}

export type NoteRow = Record<string, unknown> & { title: string; slug: string; category: string }

/** The canonical owner of a new note (D272, D394, D395): chosen for every note, never defaulted. */
export type NoteOwner = 'accountingbody' | 'ethiotax'

export function noteOwnerOf(value: unknown): NoteOwner | null {
  return value === 'accountingbody' || value === 'ethiotax' ? value : null
}

/** The articles row of a checked answer, without its content_id (given at publish). */
export function noteRowOf(
  output: DocumentOutput,
  compiled: CompiledPrompt,
  registry: RegistryColumns,
  now: Date,
  owner: NoteOwner,
): Made<{ row: NoteRow }> {
  const notReady = { ok: false as const, message: WORDING.notPublishable }
  const brief = compiled.brief
  // S-1d: a note for an added subject appears in that subject's own category, under its name.
  const added = brief.subject === 'general' && brief.subjectRules ? { category: brief.subjectRules.slug, title: brief.subjectRules.name } : undefined
  const subject = NOTE_SUBJECTS.find(s => s.key === brief.subject) ?? added
  if (!subject) return notReady
  const title = output.title.trim()
  const summary = output.summary.trim()
  const html = documentHtml(output, compiled)
  if (!title || !summary || !html) return notReady
  let article
  try {
    article = normaliseArticle(JSON.stringify({
      title,
      content: html,
      excerpt: summary,
      category: subject.category,
      category_title: subject.title,
      status: 'published',
    }), listedOf(added ? brief.subjectRules : undefined)).article
  } catch {
    return notReady
  }
  if (validateNormalisedArticle(article).length > 0 || article.slug === 'untitled-article') return notReady
  return {
    ok: true,
    row: {
      title,
      slug: article.slug,
      content: html,
      excerpt: summary,
      category: article.category,
      category_title: article.category_title,
      // QF-4c: a note written at an added qualification's level is tagged with it (reaches /study/<address>); otherwise none, as before.
      exam_body: brief.qualificationRules ? [brief.qualificationRules.slug] : [],
      // Both sites show it; the owner's site code is in the list, so lib/canonical.ts trusts the owner.
      show_on_sites: ['ab', 'et'],
      featured_image_url: null,
      seo_title: article.seo_title,
      seo_description: article.seo_description,
      mcq_url: null,
      read_time: article.read_time,
      author_name: article.author_name,
      last_reviewed: null,
      status: 'published',
      platform: 'ab',
      canonical_owner: owner,
      wp_id: null,
      ai_summary: summary,
      ai_key_terms: output.keyTerms,
      // TP-1 (D607): the topics the writer chose from the list (only listed ones, at most 3); none when not asked.
      topics: topicsOfOutput(output, brief),
      ai_searchable: true,
      eticpa_level: brief.eticpa?.level ?? null,
      eticpa_module: brief.eticpa?.module ?? null,
      eticpa_topic: null,
      content_type: brief.contentType,
      difficulty: null,
      published_at: now.toISOString(),
      content_blocks: output.document,
      blueprint: compiled.blueprintId,
      ...registry,
      valid_as_at: output.validAsAt,
    },
  }
}
