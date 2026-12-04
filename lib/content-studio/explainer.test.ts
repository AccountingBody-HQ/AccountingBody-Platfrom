import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled } from '@/lib/content-engine'
import { explainerOutput } from '@/lib/content-engine/fixtures/outputs'
import { briefQuestionOf, explainerBrief, explainerRowOf, explainerSlugOf, normaliseQuestionId } from './explainer'
import { ETICPA_ROW, NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import { WORDING } from './wording'

const ROOT = process.cwd()
const FILE = readFileSync(path.join(ROOT, 'migrations', '0039_question_explainers.sql'), 'utf8')
const README = readFileSync(path.join(ROOT, 'migrations', 'README.md'), 'utf8')

function sha16(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

/** Part B as `sed -n '/^BEGIN;/,/^COMMIT;/p'` extracts it. */
function partB(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^BEGIN;/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return lines.slice(start, end + 1).join('\n') + '\n'
}

const ROW = {
  type: 'multiple-choice',
  question_text: '  What entry records an unbilled electricity charge at the year end?  ',
  option_a: 'Debit expense, credit accruals',
  option_b: 'Debit accruals, credit expense',
  option_c: 'Debit prepayments, credit expense',
  option_d: 'No entry until the invoice arrives',
  correct_index: 0,
  explanation: ' The cost belongs to the year it was used. ',
}

describe('the explainer question', () => {
  it('is a question id in lower case, or null', () => {
    expect(normaliseQuestionId(' 0B3C7C1E-4D2A-4F7E-9A51-2C6D8E1F0A11 ')).toBe('0b3c7c1e-4d2a-4f7e-9a51-2c6d8e1f0a11')
    for (const bad of ['', 'AB-QZ-00183', '0b3c7c1e4d2a4f7e9a512c6d8e1f0a11', 12, null]) expect(normaliseQuestionId(bad)).toBeNull()
  })

  it('takes a multiple-choice row with four options and an answer from A to D, trimmed', () => {
    expect(briefQuestionOf(ROW)).toEqual({
      questionText: 'What entry records an unbilled electricity charge at the year end?',
      options: ['Debit expense, credit accruals', 'Debit accruals, credit expense', 'Debit prepayments, credit expense', 'No entry until the invoice arrives'],
      correctIndex: 0,
      explanation: 'The cost belongs to the year it was used.',
    })
    expect(briefQuestionOf({ ...ROW, type: null, explanation: null })?.explanation).toBe('')
  })

  it('refuses a written question, a missing option, a missing or out-of-range answer, or no text', () => {
    for (const change of [
      { type: 'writing' }, { type: 'scenario' }, { option_c: '' }, { option_d: null }, { correct_index: null },
      { correct_index: 4 }, { correct_index: -1 }, { correct_index: 1.5 }, { correct_index: '0' }, { question_text: ' ' },
      { question_text: 'x'.repeat(5001) },
    ]) {
      expect(briefQuestionOf({ ...ROW, ...change })).toBeNull()
    }
  })
})

describe('the explainer brief', () => {
  const question = briefQuestionOf(ROW)!

  it('comes from the study note: topic, subject, rules; the question from the database; the level chosen', () => {
    const made = explainerBrief(noteOf(NOTE_ROW), question, 'beginner', { level: 'aat' })
    if (!made.ok) throw new Error(made.message)
    expect(made.brief).toEqual({
      contentType: 'question-explainer',
      topic: 'Accruals at a small manufacturer',
      level: 'aat',
      subject: 'financial-accounting',
      jurisdiction: 'uk-ifrs',
      difficulty: 'beginner',
      question,
    })
    const compiled = compilePrompt(made.brief)
    expect(isCompiled(compiled)).toBe(true)
    if (!isCompiled(compiled)) return
    expect(compiled.text).toContain('THE QUESTION TO EXPLAIN:')
    expect(compiled.text).toContain("The title is the page's heading: up to 90 characters, naming the skill the question tests")
  })

  it('leaves out an unknown difficulty, follows Ethiopian rules for an ETICPA note, and needs the date for taxation', () => {
    const plain = explainerBrief(noteOf(NOTE_ROW), question, 'expert', { level: 'acca' })
    expect(plain.ok && 'difficulty' in plain.brief).toBe(false)
    const et = explainerBrief(noteOf(ETICPA_ROW), question, null, { level: 'eticpa-atq' })
    if (!et.ok) throw new Error(et.message)
    expect([et.brief.jurisdiction, et.brief.eticpa]).toEqual(['ethiopia', { level: 'level-1', module: 'introduction-to-accounting' }])
    expect(explainerBrief(noteOf(TAX_ROW), question, null, { level: 'acca' })).toEqual({ ok: false, message: WORDING.validAsAtNeeded })
    const tax = explainerBrief(noteOf(TAX_ROW), question, null, { level: 'acca', validAsAt: '2026-04-06' })
    expect(tax.ok && tax.brief.validAsAt).toBe('2026-04-06')
  })
})

describe('the explainer address and row', () => {
  it('makes the address from the title, plain and at most 100 characters, cut at a word', () => {
    expect(explainerSlugOf('How to measure a restoration provision and its unwinding')).toBe('how-to-measure-a-restoration-provision-and-its-unwinding')
    expect(explainerSlugOf('  IAS 37: Provisions & "unwinding" — café costs! ')).toBe('ias-37-provisions-and-unwinding-cafe-costs')
    expect(explainerSlugOf('???')).toBe('')
    const long = explainerSlugOf(Array.from({ length: 40 }, (_, i) => `word${i}`).join(' '))
    expect(long.length).toBeLessThanOrEqual(100)
    expect(long).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  const made = explainerBrief(noteOf(NOTE_ROW), briefQuestionOf(ROW)!, 'beginner', { level: 'aat' })
  if (!made.ok) throw new Error(made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Error('not compiled')
  const registry = { prompt_id: compiled.promptId, prompt_version: compiled.promptVersion, model: 'outside-ai', quality_score: 95 }
  const ids = { questionId: 'q-1', setId: 's-1' }
  const now = new Date('2026-12-05T10:00:00Z')

  it('holds exactly the columns of migration 0039 that have no default, plus status and published_at', () => {
    const output = explainerOutput(compiled)
    const row = explainerRowOf(output, compiled, registry, now, ids)
    if (!row.ok) throw new Error(row.message)
    expect(row.row).toMatchObject({ question_id: 'q-1', set_id: 's-1', status: 'published', published_at: '2026-12-05T10:00:00.000Z', blueprint: 'question-explainer', content_blocks: output.explainer })
    const created = partB(FILE).slice(partB(FILE).indexOf('CREATE TABLE'), partB(FILE).indexOf('CONSTRAINT question_explainers_one_per_question'))
    const columns = Array.from(created.matchAll(/^ {2}([a-z_]+) +(?:uuid|text|jsonb|smallint|timestamptz)/gm), m => m[1])
    expect(columns).toHaveLength(17)
    expect(Object.keys(row.row).sort()).toEqual(columns.filter(c => !['id', 'created_at', 'updated_at'].includes(c)).sort())
  })

  it('is not made for a title over 90 characters, a summary over 300, an empty address or no blocks', () => {
    for (const change of [
      (o: ReturnType<typeof explainerOutput>) => { o.title = 'A'.repeat(91) },
      (o: ReturnType<typeof explainerOutput>) => { o.summary = 'S'.repeat(301) },
      (o: ReturnType<typeof explainerOutput>) => { o.title = '!!!' },
      (o: ReturnType<typeof explainerOutput>) => { o.explainer.blocks = [] },
    ]) {
      const output = explainerOutput(compiled)
      change(output)
      expect(explainerRowOf(output, compiled, registry, now, ids)).toEqual({ ok: false, message: WORDING.notPublishable })
    }
  })
})

describe('migration 0039 (the explainer table)', () => {
  it('is the reviewed file', () => {
    expect(sha16(FILE)).toBe('654b56da1a9cd967')
    expect(FILE.split('\n').length - 1).toBe(168)
  })

  it('has the reviewed Part B', () => {
    const b = partB(FILE)
    expect(sha16(b)).toBe('cf33bbc8002ec31e')
    expect(b.split('\n').length - 1).toBe(107)
  })

  it('creates one table only, with row level security on, no policy and no browser rights; changes nothing else', () => {
    const b = partB(FILE)
    expect(b.match(/CREATE TABLE/g)).toHaveLength(1)
    expect(b).toContain('CREATE TABLE public.question_explainers (')
    expect(b).toContain('ALTER TABLE public.question_explainers ENABLE ROW LEVEL SECURITY;')
    expect(b).toContain('REVOKE ALL ON TABLE public.question_explainers FROM anon, authenticated;')
    expect(b).not.toMatch(/\b(UPDATE|DELETE FROM|INSERT|GRANT|DROP|CREATE POLICY|CREATE TRIGGER|CREATE INDEX)\b/)
    expect(b.match(/ALTER TABLE/g)).toHaveLength(1)
    expect(b.match(/CONSTRAINT question_explainers_/g)).toHaveLength(14)
    expect(b).toContain('REFERENCES public.questions (id) ON DELETE CASCADE')
    expect(b).toContain('REFERENCES public.question_sets (id) ON DELETE CASCADE')
  })

  it('stops itself when the table exists, and checks its own result', () => {
    const b = partB(FILE)
    expect(b).toContain("RAISE EXCEPTION 'e4b1_stop: public.question_explainers already exists';")
    expect(b).toContain('IF n_cols <> 17 OR n_rules <> 14 OR n_rows <> 0 OR n_rights <> 0 OR n_pol <> 0 OR rls_on IS NOT TRUE THEN')
    expect(b).toContain("SELECT 'b|created|question_explainers|columns|17|rules|14|rows|0|browser_rights|0|policies|0|rls|true';")
  })

  it('keeps the undo as comments only', () => {
    const undo = FILE.slice(FILE.indexOf('Part C'))
    expect(undo).toContain('-- DROP TABLE public.question_explainers;')
    expect(FILE.split('\n').filter(l => /^DROP/.test(l))).toEqual([])
  })

  it('is listed once in the README, directly below 0038, and its table is in the scope list', () => {
    const lines = README.split('\n')
    const rows = lines.filter(l => l.startsWith('| `0039_question_explainers.sql` |'))
    expect(rows).toHaveLength(1)
    const at = lines.indexOf(rows[0])
    expect(lines[at - 1].startsWith('| `0038_note_repeated_titles.sql` |')).toBe(true)
    expect(rows[0]).toContain('**Not applied when committed; run once by the E4b-1 database step after a fresh backup and before the E4b-1 release is merged (D401).')
    const scope = README.slice(README.indexOf('Migrations in this directory cover only'), README.indexOf('## Files'))
    expect(scope).toContain('\nquestion_sets  questions  question_cases\nquestion_explainers\n')
    expect(scope).toContain('is owned here (owner approval D401)')
  })
})
