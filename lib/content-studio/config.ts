// The Content Studio's settings (D379). STUDIO_MODEL is the one setting to
// change when the site moves to another AI model.

export const STUDIO_MODEL = 'claude-sonnet-4-6'
/**
 * The model of the course system's quality checks (release B4; the owner's decision D1150): another model of the
 * same provider than the writer's, so a lesson is never judged by the platform's own writer (a lesson made from a
 * pasted answer may come from any model: the owner chose it). Its prices are its own.
 */
export const CHECK_MODEL = 'claude-opus-5-6'
export const CHECK_PRICE_INPUT_USD_PER_MTOK = 4
export const CHECK_PRICE_OUTPUT_USD_PER_MTOK = 20
/**
 * One check in one answer: a lesson's statements, or the ten areas of a course. On the provider's current models
 * thinking is always on and counts toward this limit, so it holds room for the thinking and for the answer; a cut-off
 * answer is handled by the caller.
 */
export const MAX_OUTPUT_TOKENS_CHECK = 32000
/** The model recorded for "Copy prompt", where the owner chose the AI. */
export const OUTSIDE_AI_MODEL = 'outside-ai'
/** Per step of at most ten questions. */
export const MAX_OUTPUT_TOKENS_QUESTIONS = 12000
export const MAX_OUTPUT_TOKENS_REVIEW = 4000
/** A whole note or guide in one answer (the longest blueprint allows about 2,100 words). */
export const MAX_OUTPUT_TOKENS_DOCUMENT = 12000
/** One question explainer in one answer (the blueprint allows at most 900 words). */
export const MAX_OUTPUT_TOKENS_EXPLAINER = 4000
/** One lesson script in one answer (MV-1): up to about 2,100 spoken words plus the on-screen text and the upload texts. */
export const MAX_OUTPUT_TOKENS_SCRIPT = 10000
/** Under the generate route's 300-second limit. */
export const AI_TIMEOUT_MS = 270000
/** Estimates only, used for the "up to" cost shown on the screen. */
export const PRICE_INPUT_USD_PER_MTOK = 3
export const PRICE_OUTPUT_USD_PER_MTOK = 15
export const PLAN_PAGE_SIZE = 10
/** Per pasted answer or step answer, in characters. */
export const MAX_ANSWER_CHARS = 300000
export const MAX_STEPS = 3
