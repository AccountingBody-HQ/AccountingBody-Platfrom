import type { Question, QuestionCase } from '@/lib/db'
import { LETTER_REFERENCE_PATTERNS, LETTER_REFERENCE_WARNING_PATTERNS } from '@/lib/content-engine/packs/assessment'

/** An option's own letter label at its start: "A) …", "B. …", "C: …". */
const SELF_LABEL = /^\s*([A-D])[).:]\s+/

/**
 * True when every option starts with its own letter, A, B, C, D in order
 * (D390). The quiz shows its own letters, so these labels are taken off the
 * option text and the options keep their order.
 */
export function selfLabelled(options: string[]): boolean {
  return options.length >= 2 && options.every((o, i) => SELF_LABEL.exec(o)?.[1] === 'ABCD'[i])
}

/**
 * True when an explanation names an option by its letter or place ("option
 * D", "(b) ", "the first option") — the engine's own rule, blocking and
 * warning patterns alike (D380, D390). Such a question keeps its options in
 * their stored order, so the letter or place is right on the page.
 */
export function namesOptionByPlace(explanation: string): boolean {
  return LETTER_REFERENCE_PATTERNS.some(p => p.test(explanation))
    || Object.values(LETTER_REFERENCE_WARNING_PATTERNS).some(p => p.test(explanation))
}

/**
 * A question's short code for spaced review on the visitor's device (D633):
 * 12 hex characters of the FNV-1a 64-bit hash of its database id. It stays
 * the same when questions are added or moved, and shows nothing of the id.
 */
export function reviewCode(id: string): string {
  let h = BigInt('0xcbf29ce484222325')
  const prime = BigInt('0x100000001b3')
  const mask = (BigInt(1) << BigInt(64)) - BigInt(1)
  for (const b of Array.from(new TextEncoder().encode(id))) {
    h ^= BigInt(b)
    h = (h * prime) & mask
  }
  return h.toString(16).padStart(16, '0').slice(0, 12)
}

// The quiz data QuizRenderer reads (components/QuizRenderer.tsx), built from a
// set's stored questions. Shared by the practice set page and the questions
// under a study note (PQB-4), so both show a question the same way. A
// question whose explanation names an option by letter or place, or whose
// options carry their own A-D labels, keeps its option order (D390). A
// question with a published explainer carries its page's address (E4b-3,
// D401); the questions under a study note pass none.
export function buildQuizJson(questionType: string | undefined, questions: Question[], cases: QuestionCase[], explainerHrefs: Record<string, string> = {}): string {
  return JSON.stringify({
    question_type: questionType ?? 'multiple-choice',
    questions: questions.map((q, i) => {
      const raw = [q.option_a, q.option_b, q.option_c, q.option_d]
      const shown = raw.filter(Boolean).map(o => String(o))
      const labelled = selfLabelled(shown)
      const text = (o: unknown) => (labelled && typeof o === 'string' ? o.replace(SELF_LABEL, '') : o)
      const keepOrder = labelled || namesOptionByPlace(q.explanation ?? '')
      return {
        id: `q${i + 1}`,
        rid: reviewCode(String(q.id)),
        type: q.type ?? 'multiple-choice',
        question: q.question_text,
        options: shown
          .map(o => String(text(o)))
          .map(o => ({ label: o, value: o })),
        correctIndex: q.correct_index,
        correct: text(raw[q.correct_index ?? 0]),
        ...(keepOrder ? { keepOrder: true } : {}),
        explanation: q.explanation ?? '',
        ...(Object.prototype.hasOwnProperty.call(explainerHrefs, q.id) ? { explainer_href: explainerHrefs[q.id] } : {}),
        writing: q.type === 'writing' ? {
          model_answer_html: q.writing_model_answer ?? '',
          explanation_html:  q.writing_explanation ?? '',
        } : undefined,
        case_id: q.case_id ?? undefined,
        meta: { primaryTopic: q.primary_topic ?? '' },
      }
    }),
    cases: cases.map(c => ({
      case_id:      c.case_id,
      title:        c.title,
      exhibit_html: c.exhibit_html,
    })),
  })
}
