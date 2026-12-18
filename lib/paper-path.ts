// TP-3: a public exam paper's shape and address. Pure and client-safe.
export interface PublicPaper {
  slug:              string
  /** The address part after the qualification: "acca-fr" → "fr". */
  short:             string
  qualificationSlug: string
  code:              string
  name:              string
  stage:             string
  /** The paper's topics in its own order, with their names (hidden or unknown topics left out). */
  topics:            { slug: string; name: string }[]
}

/** The address of a paper page. */
export function paperHref(p: Pick<PublicPaper, 'qualificationSlug' | 'short'>): string {
  return `/study/${p.qualificationSlug}/papers/${p.short}`
}
