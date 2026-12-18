// TP-1 (D602, D607): proposes topics for a note or practice set from its own
// words (title, excerpt, headings). No AI call and no cost: every word of a
// topic's name that carries meaning is looked for; the note's own subject
// counts first. The editor shows the proposals; a person accepts or changes.

export type SuggestTopic = { slug: string; subjectSlug: string; name: string; shown: boolean }

const STOP = new Set(['and', 'of', 'the', 'in', 'for', 'to', 'a', 'an', 'on', 'with', 'by', 'or', 'general', 'basics'])
// Words so common in accounting that they never decide a topic on their own.
const WEAK = new Set(['account', 'accounting', 'cost', 'costing', 'statement', 'tax', 'audit', 'management', 'financial', 'business', 'us', 'federal', 'individual', 'entity', 'report', 'reporting'].map(w => w.replace(/(ing|ed|es|s)$/, '')))

function stem(w: string): string {
  return w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '')
}

export function wordsOf(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(stem)
}

/** Up to `max` topic slugs, best first; only shown topics; never one already chosen. */
export function suggestTopics(
  input: { title: string; excerpt?: string; headings?: readonly string[]; subjectSlug?: string; chosen?: readonly string[] },
  topics: readonly SuggestTopic[],
  max = 3,
): string[] {
  const titleWords = new Set(wordsOf(input.title))
  const bodyWords = new Set(wordsOf([input.excerpt ?? '', ...(input.headings ?? [])].join(' ')))
  const chosen = new Set(input.chosen ?? [])
  const scored = topics
    .filter(t => t.shown && !chosen.has(t.slug))
    .map(t => {
      const words = Array.from(new Set(wordsOf(t.name)))
      if (!words.length) return { t, score: 0 }
      const inTitle = words.filter(w => titleWords.has(w)).length
      const inBody = words.filter(w => bodyWords.has(w)).length
      // The deciding words must be there: half of the strong words (all words when none is strong), one of them in the title.
      const strong = words.filter(w => !WEAK.has(w))
      const key = strong.length ? strong : words
      const keyTitle = key.filter(w => titleWords.has(w)).length
      const keyAny = key.filter(w => titleWords.has(w) || bodyWords.has(w)).length
      let score = (2 * inTitle + inBody) / words.length
      const need = strong.length ? Math.ceil(key.length / 2) : key.length
      if (keyTitle === 0 || keyAny < need) score = 0
      if (score > 0 && t.subjectSlug === input.subjectSlug) score += 0.5
      return { t, score }
    })
    .filter(x => x.score >= 1)
    .sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name))
  return scored.slice(0, max).map(x => x.t.slug)
}

/** The topic list in an answer of the admin subjects route, or null when it is missing (the editors then offer no picker). */
export function topicsFromAnswer(body: unknown): SuggestTopic[] | null {
  const list = (body as { topics?: unknown } | null)?.topics
  if (!Array.isArray(list)) return null
  return list.filter((r): r is SuggestTopic => {
    if (typeof r !== 'object' || r === null) return false
    const t = r as Record<string, unknown>
    return typeof t.slug === 'string' && t.slug.length > 0 && typeof t.subjectSlug === 'string' &&
      typeof t.name === 'string' && t.name.length > 0 && typeof t.shown === 'boolean'
  }).map(t => ({ slug: t.slug, subjectSlug: t.subjectSlug, name: t.name, shown: t.shown }))
}

/** The h2 and h3 heading texts of a note's HTML, for the topic proposals. */
export function headingsOf(html: string | undefined): string[] {
  if (!html) return []
  return Array.from(html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)).map(m => m[1].replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40)
}
