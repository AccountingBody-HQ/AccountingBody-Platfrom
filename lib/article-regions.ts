// The regions a study note is for (QF-3, D532–D536). Stored in articles.regions
// (text[]). Empty = every region: the note suits every qualification (most notes
// do: 1,969 of 2,019 when sorted in December 2026). A note with regions shows
// only for qualifications whose market is in its list. Practice sets follow
// their note. Pure: no database, safe in the browser.
import { MARKETS, type Market } from './subjects-rules'

export const REGION_WORDING = {
  heading: 'Region',
  all: 'All regions',
  help: 'Most notes suit every region. Choose regions only for a note about one country\'s rules (for example US tax, or one IFRS standard), so it shows only for qualifications in those regions. Its practice set follows it.',
  names: {
    'uk-international': 'UK & International',
    us: 'United States',
    canada: 'Canada',
    'australia-nz': 'Australia & New Zealand',
  } satisfies Record<Market, string>,
} as const

const KNOWN = new Set<string>(MARKETS)

/** Only known regions, each once, in the market list's order; anything else is dropped. Empty = all regions. */
export function cleanRegions(input: unknown): Market[] {
  if (!Array.isArray(input)) return []
  const given = new Set(input.filter((v): v is string => typeof v === 'string').map(v => v.trim().toLowerCase()))
  return MARKETS.filter(m => given.has(m) && KNOWN.has(m))
}

/** True when a note with these regions suits a qualification of this market. */
export function noteSuitsMarket(regions: readonly string[] | null | undefined, market: string): boolean {
  const r = cleanRegions(regions ?? [])
  return r.length === 0 || r.includes(market as Market)
}

/** One click on a region chip: "All regions" clears the list; a region is added or removed. */
export function toggleRegion(current: readonly string[] | null | undefined, choice: Market | 'all'): Market[] {
  if (choice === 'all') return []
  const now = cleanRegions(current ?? [])
  return cleanRegions(now.includes(choice) ? now.filter(m => m !== choice) : [...now, choice])
}
