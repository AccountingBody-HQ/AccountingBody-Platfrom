// The labels a piece of content can carry (LF-1, D499): where else it appears,
// on top of its subject, qualifications and sites. One item may carry several.
// Stored in articles.labels (text[]). Pure: no database, safe in the browser.
export const ARTICLE_LABELS = [
  { value: 'latest', label: 'Latest', hint: 'Home page "Latest from …" and the Articles page' },
] as const

export type ArticleLabel = (typeof ARTICLE_LABELS)[number]['value']

const KNOWN = new Set<string>(ARTICLE_LABELS.map(l => l.value))

/** Only known labels, each once, in the list's order; anything else is dropped. */
export function cleanLabels(input: unknown): ArticleLabel[] {
  if (!Array.isArray(input)) return []
  const given = new Set(input.filter((v): v is string => typeof v === 'string').map(v => v.trim().toLowerCase()))
  return ARTICLE_LABELS.map(l => l.value).filter(v => given.has(v) && KNOWN.has(v))
}
