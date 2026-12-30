// lib/library-choices.ts — how the team finds a study note or a question set in the long lists (PA3): by its title, its own
// number (AB-ART-02016) or its address; by its state, its site and its qualification. One place for both lists.

export interface LibraryChoices { search: string; letter: string; status: string; site: string; body: string }
type Raw = Partial<Record<'search' | 'letter' | 'status' | 'site' | 'body', string | string[] | undefined>>
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '')

/** What stands in the address; only known choices are kept. */
export function libraryChoices(raw: Raw): LibraryChoices {
  const status = one(raw.status), site = one(raw.site), body = one(raw.body).toLowerCase()
  return {
    search: one(raw.search).replace(/\s+/g, ' ').trim().slice(0, 120),
    letter: /^[a-z]/i.test(one(raw.letter)) ? one(raw.letter).slice(0, 1).toUpperCase() : '',
    status: status === 'published' || status === 'draft' ? status : '', site: site === 'ab' || site === 'et' ? site : '', body: /^[a-z0-9-]{1,40}$/.test(body) ? body : '',
  }
}
export const isChosen = (c: LibraryChoices): boolean => Object.values(c).some(Boolean)
/** An address of the list with these choices, changed as asked; an empty choice is left out, and the page starts again. */
export function libraryHref(base: string, c: LibraryChoices, change: Record<string, string> = {}): string {
  const params = new URLSearchParams(Object.entries({ ...c, ...change }).filter(([, v]) => v)), q = params.toString()
  return q ? `${base}?${q}` : base
}

interface Query { or(f: string): Query; ilike(c: string, p: string): Query; eq(c: string, v: string): Query; contains(c: string, v: string[]): Query }
/** Signs that mean something in a filter of the data service stand for "any one sign", so that a title pasted whole is found: "IFRS 16 (Leases)" (PA4). */
export const searchPattern = (typed: string): string => typed.replace(/[,()%"\\*:]/g, '_')
/** The choices as filters of a query on `articles` or `question_sets`. */
export function chosenIn<Q>(query: Q, c: LibraryChoices): Q {
  let q = query as unknown as Query // the client's own type is too deep to be followed here
  const p = searchPattern(c.search)
  if (p.replace(/_/g, '').trim()) q = q.or(`title.ilike.%${p}%,content_id.ilike.%${p}%,slug.ilike.%${p}%`)
  if (c.letter) q = q.ilike('title', `${c.letter}%`)
  if (c.status) q = q.eq('status', c.status)
  if (c.site) q = q.contains('show_on_sites', [c.site])
  if (c.body) q = q.contains('exam_body', [c.body])
  return q as unknown as Q
}
