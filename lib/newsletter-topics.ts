// MK1: what a reader of the newsletter wants to hear about, and what an issue covers. No server code: the reader's page, the
// admin's form and the sender use the same list and the same rule.
//
// - A reader who never chose gets everything; that is kept as "nothing chosen" (null), never as a list of all.
// - An issue that covers everything is kept as null too.
// - A reader gets an issue when it covers at least one thing the reader chose. So whoever chose anything still gets the issue
//   that covers everything, and nobody is left with nothing: wanting nothing is unsubscribing.

export const TOPICS = ['jobs', 'study', 'news', 'scholarships'] as const
export type Topic = (typeof TOPICS)[number]

/** How the reader's page and the admin's form name them. */
export const TOPIC_WORDS: Record<Topic, { name: string; more: string }> = {
  jobs: { name: 'Jobs', more: 'new accounting and finance jobs on the site' },
  study: { name: 'Study and exams', more: 'articles, courses and practice questions' },
  news: { name: 'News', more: 'tax deadlines, rule changes and news of the profession' },
  scholarships: { name: 'Scholarships', more: 'scholarships that are open for applications' },
}

/** A choice as it came from a page: the known topics, each once and in our order. `bad`: not a list of our topics, or an empty one. */
export function readTopics(value: unknown): { ok: true; topics: Topic[] | null } | { ok: false } {
  if (!Array.isArray(value) || value.length === 0 || value.length > TOPICS.length) return { ok: false }
  if (!value.every(item => TOPICS.includes(item as Topic))) return { ok: false }
  const topics = TOPICS.filter(topic => value.includes(topic))
  return { ok: true, topics: topics.length === TOPICS.length ? null : topics }
}

/** What stands in the database, read with care: an unknown word is left out, and nothing known left means everything. */
export function keptTopics(value: unknown): Topic[] | null {
  if (!Array.isArray(value)) return null
  const topics = TOPICS.filter(topic => value.includes(topic))
  return topics.length === 0 || topics.length === TOPICS.length ? null : topics
}

/** Whether a reader gets an issue: the same rule as `readersRule`, for one row. */
export function wants(reader: Topic[] | null, issue: Topic[] | null): boolean {
  return reader === null || issue === null || reader.some(topic => issue.includes(topic))
}

/** The rule as a condition of the data service; null when the issue is for every reader. */
export const readersRule = (issue: Topic[] | null): string | null => (issue === null ? null : `topics.is.null,topics.ov.{${issue.join(',')}}`)

/** A choice in words: "Jobs and News"; "everything" when nothing was chosen. */
export function topicsSaid(topics: Topic[] | null): string {
  if (topics === null) return 'everything'
  const names = topics.map(topic => TOPIC_WORDS[topic].name)
  return names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
}
