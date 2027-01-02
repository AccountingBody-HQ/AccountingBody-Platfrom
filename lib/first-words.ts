// The words of an address, one of each. A word written twice (?letter=A&letter=B) reaches a page as a LIST, not as a word, and a
// page that treats it as a word ended in an error (CA1, found by asking every public page). The first one counts, as elsewhere.
export function firstWords<T extends object>(words: T | undefined): { [K in keyof T]: Exclude<T[K], string[]> } {
  return Object.fromEntries(Object.entries(words ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as { [K in keyof T]: Exclude<T[K], string[]> }
}
