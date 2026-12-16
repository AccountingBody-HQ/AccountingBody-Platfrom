// W3-5 (D570): how a course's title and counts show on the public pages.
//   - Accounting Body shows a course title WITHOUT its ETICPA level bracket ("(ETICPA ATQ Level 1)",
//     "(ATQ Level 2)"): ETICPA labels are EthioTax only (D318). EthioTax shows the title as stored.
const ETICPA_BRACKET = /\s*\((?:ETICPA\b|ATQ\b)[^)]*\)\s*$/i

/** A course title as this brand shows it. */
export function courseTitleFor(title: string, isEthioTax: boolean): string {
  if (isEthioTax) return title
  const shown = title.replace(ETICPA_BRACKET, '').trim()
  return shown || title
}

/** "1 lesson", "18 lessons". */
export function countLabel(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

// W3-5b (D570 (4), D575): the Bookkeeping Essentials lessons were first saved with "test-3-chN-lM"
// addresses (kept when the course itself moved, M-98). Migration 0046 renamed them to the house pattern
// "<course>-chN-lM", as every other course uses. Each old address forwards permanently to its new one,
// and a visitor's saved progress under an old address still counts.
const MOVED_LESSON_PREFIXES: Readonly<Record<string, string>> = {
  'bookkeeping-essentials-recording-financial-transactions': 'test-3-',
}

/** The new address of a moved lesson ("test-3-ch4-l1" becomes "<course>-ch4-l1"), or null. */
export function movedLessonSlug(courseSlug: string, lessonSlug: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(MOVED_LESSON_PREFIXES, courseSlug)) return null
  const prefix = MOVED_LESSON_PREFIXES[courseSlug]
  if (!lessonSlug.startsWith(prefix)) return null
  const rest = lessonSlug.slice(prefix.length)
  return /^ch[1-9][0-9]*-l[1-9][0-9]*$/.test(rest) ? `${courseSlug}-${rest}` : null
}

/** Saved progress as current lesson addresses: moved ones replaced by their new address, each address once. */
export function currentLessonSlugs(courseSlug: string, saved: unknown): string[] {
  if (!Array.isArray(saved)) return []
  const out: string[] = []
  for (const item of saved) {
    if (typeof item !== 'string') continue
    const now = movedLessonSlug(courseSlug, item) ?? item
    if (!out.includes(now)) out.push(now)
  }
  return out
}
