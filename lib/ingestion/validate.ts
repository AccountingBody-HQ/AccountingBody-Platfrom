import { PROVIDER_SOURCES } from '@/lib/provider-rules'
import type { NormalisedJob } from './normalise'
import { ACCOUNTING_FINANCE_KEYWORDS, OTHER_TRADE, OTHER_TRADE_OUTRIGHT, OUR_ROLE, WIDE_KEYWORDS } from './keywords'

export interface ValidationResult {
  valid: NormalisedJob[]
  rejected: NormalisedJob[]
  rejectionReasons: Map<string, string>
}

// ── Relevance check ────────────────────────────────────────────────────────

// Escape a keyword for safe use inside a RegExp.
function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Normalise text before keyword matching. Job titles routinely
// write '&' where the taxonomy stores 'and' ("Finance & Operations
// Director" vs 'finance and operations director'), so fold them
// together rather than storing both spellings of every phrase.
// Collapse the resulting whitespace so 'A & B' and 'A and B'
// produce identical text.
function normaliseForMatching(s: string): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\baccount (payable|receivable)/g, 'accounts $1')   // WR1: a common spelling
    .replace(/\s+/g, ' ')
    .trim()
}

// Build a word-boundary matcher for a keyword. Matching on whole
// words only prevents 'AP' matching inside 'apply' and 'AR'
// matching inside 'career'.
// The keyword must go through the SAME normalisation as the search
// text (normaliseForMatching, not a bare .toLowerCase()) — otherwise
// an ampersand keyword like 'FP&A' is built as a literal '&' matcher
// while the search text it's tested against never contains '&' any
// more, and the keyword can never match again.
// NOTE: do NOT use the /u flag — it causes TS1501 in this repo
// (see the repo's TypeScript conventions).
function buildKeywordMatcher(keyword: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(normaliseForMatching(keyword))}([^a-z0-9]|$)`, 'i')
}

// Precomputed once at module scope — the per-job loop must not rebuild
// the keyword regex list for every job. Carries the source keyword
// alongside its matcher so callers (explainRelevance) can report which
// keyword hit.
const KEYWORD_MATCHERS: { keyword: string; re: RegExp }[] = ACCOUNTING_FINANCE_KEYWORDS
  .map(keyword => ({ keyword, re: buildKeywordMatcher(keyword) }))

// RL1 (2 January 2027). THE RULE, in the order it is asked:
//   0. The title is another trade even if it names ours ("Payroll Software Engineer", "Finance Recruiter"; RL2): out.
//   1. The TITLE names accounting or finance ("Tax Manager", "Payroll Administrator", "Compliance Officer"): in.
//   2. The title names another trade ("Retail Store Manager", "Buyer"): out, whatever the description says; but one that names
//      BOTH ("Finance & HR Officer"; RL2) is in when the description names accounting or finance at least once.
//   3. The title holds the plain word itself ("Finance Lead", "Audit Trainee"): in.
//   4. The title holds only a wide word ("Business Analyst", "Operations Controller"): in, when the description names accounting
//      or finance at least once.
//   5. The title says nothing of either ("Assistant Manager"): in, when the description names it in two different ways.
// Before, one wide word in a title was enough, and for any title two words out of several hundred in the description, "retail"
// and "SAP" among them: sellers, buyers and engineers came in by the thousand (LIST.md, the jobs list as a visitor sees it).
//
// Takes plain strings (not a NormalisedJob) so callers re-evaluating existing `jobs` table rows don't have to fabricate one.
const isWide = (keyword: string): boolean => WIDE_KEYWORDS.has(keyword)
// 'payroll' in a title IS the role; in a description every employer speaks of it.
const TITLE_DECIDES: ReadonlySet<string> = new Set(['payroll', 'billing', 'invoicing', 'pricing analyst', 'management reporting', 'cost controller', 'risk analyst', 'compliance officer', 'compliance analyst', 'compliance manager'])

const OF_A_FIRM = /\b(?:tax|audit|accounting|accountancy|payroll|bookkeeping)\b/
const NAMES_IT = /\b(?:finance|financial|accounting|accountancy|accounts|tax|taxation|audit|auditing|treasury|payroll|bookkeeping|actuarial)\b/

/** The rule's answer with its grounds: the distinct keywords of title and description, and which of the two decided. */
function weigh(title: string, description: string): RelevanceExplanation {
  const found = (text: string) => { const t = normaliseForMatching(text); return Array.from(new Set(KEYWORD_MATCHERS.filter(({ re }) => re.test(t)).map(({ keyword }) => keyword))) }
  const titleMatches = found(title), descriptionMatches = found(description), strong = (list: string[]) => list.filter(k => !isWide(k)).length
  const say = (relevant: boolean, decidedBy: RelevanceExplanation['decidedBy']) => ({ relevant, titleMatches, descriptionMatches, decidedBy })
  const plain = normaliseForMatching(title)
  // FN1: the role stands before a dash, a bracket or a bar (SM1: or before "at", "for" and "with"); what follows is the employer, the team or the place.
  const first = normaliseForMatching(title.split(/\s[-–—|]\s|[(|:,]|\s(?:at|for|with)\s/i)[0] ?? '').replace(/\b(?:legal|solicitor\W?s?\W?) cashier/g, 'accounts clerk').replace(/\bpurchasing ledger/g, 'purchase ledger').replace(/\bsolicitor\W?s?\W? accounts\b/g, 'accounts')
  if (OUR_ROLE.test(first) && !OTHER_TRADE.test(first) && !OTHER_TRADE_OUTRIGHT.test(first)) return say(true, 'title')
  // IM2: "Account Executive (Account Receivable)": in Singapore and Hong Kong an accounts clerk; the ledger in the title says which. Who sells or builds software for it is not ours.
  if (/\baccounts (?:payable|receivable)s?\b/.test(plain) && !/\b(?:sales|software|engineer|developer|recruit\w*|product)\b/.test(plain)) return say(true, 'title')
  if (OTHER_TRADE_OUTRIGHT.test(plain)) return say(false, 'none')
  if (titleMatches.some(k => !isWide(k) || TITLE_DECIDES.has(k))) return say(true, 'title')
  // A firm's "Tax Account Manager" looks after clients' tax; an "Account Manager" of any other firm sells. So with its technicians.
  if (OTHER_TRADE.test(OF_A_FIRM.test(plain) ? plain.replace(/\b(?:accounts? (?:manager|director|management)|technician)\b/g, ' ') : plain)) return NAMES_IT.test(plain) && strong(descriptionMatches) >= 1 ? say(true, 'description') : say(false, 'none')
  if (NAMES_IT.test(plain)) return say(true, 'title')
  return strong(descriptionMatches) >= (titleMatches.length > 0 ? 1 : 2) ? say(true, 'description') : say(false, 'none')
}

export function isRelevantByText(title: string, description: string): boolean {
  return weigh(title, description).relevant
}

export function isAccountingFinanceRelevant(job: NormalisedJob): boolean {
  return isRelevantByText(job.title, job.description)
}

// ── Relevance explanation ──────────────────────────────────────────────────

/** IM2: why a job was refused, in words for the source's own screen. */
export const REFUSED_BECAUSE: Readonly<Record<string, string>> = {
  MISSING_TITLE: 'it has no title', MISSING_COMPANY: 'it names no company', MISSING_APPLICATION_URL: 'it has no address to apply at', DESCRIPTION_TOO_SHORT: 'its description is shorter than 30 signs',
  not_relevant: 'neither its title nor its description shows accounting or finance work', invalid_source_value: 'its source is not one of ours',
}

export interface RelevanceExplanation {
  relevant: boolean
  titleMatches: string[]       // distinct keywords matched in the title
  descriptionMatches: string[] // distinct keywords matched in the description
  decidedBy: 'title' | 'description' | 'none'
}

// The same rule, with its grounds, for the team's screens.
export function explainRelevance(title: string, description: string): RelevanceExplanation {
  return weigh(title, description)
}

// ── Quality flags ──────────────────────────────────────────────────────────
function computeQualityFlags(job: NormalisedJob): string[] {
  const flags: string[] = []
  if (!job.salary_min && !job.salary_max)        flags.push('missing_salary')
  if (job.description.length < 100)              flags.push('short_description')
  if (job.description.length < 300)              flags.push('brief_description')
  if (job.title === job.title.toUpperCase()
      && job.title.length > 5)                   flags.push('all_caps_title')
  if (!job.location_text
      || job.location_text.length < 2)           flags.push('missing_location')
  if (!job.location_country)                     flags.push('missing_country')
  if (!job.employment_type)                      flags.push('missing_employment_type')
  if (!isAccountingFinanceRelevant(job))         flags.push('low_relevance')
  if (job.data_completeness < 0.5)               flags.push('low_completeness')
  return flags
}

// ── Constraint compliance (must match jobs table CHECK constraints) ────────
const VALID_EMPLOYMENT_TYPES = new Set([
  'permanent', 'contract', 'temporary', 'part_time', 'internship'
])
const VALID_SENIORITY_LEVELS = new Set([
  'junior', 'mid', 'senior', 'executive', 'director'
])
const VALID_SOURCES: ReadonlySet<string> = new Set(['employer', ...PROVIDER_SOURCES])

// ── Main validate function ─────────────────────────────────────────────────
export function validate(
  jobs: NormalisedJob[],
  enforceRelevance = false
): ValidationResult {
  const valid: NormalisedJob[] = []
  const rejected: NormalisedJob[] = []
  const rejectionReasons = new Map<string, string>()

  for (const job of jobs) {
    // ── Hard reject conditions ───────────────────────────────────────────
    if (!job.title || job.title.length < 2) {
      rejected.push(job)
      rejectionReasons.set(job.slug, 'MISSING_TITLE')
      continue
    }
    if (!job.company_name || job.company_name.length < 1) {
      rejected.push(job)
      rejectionReasons.set(job.slug, 'MISSING_COMPANY')
      continue
    }
    if (!job.application_url) {
      rejected.push(job)
      rejectionReasons.set(job.slug, 'MISSING_APPLICATION_URL')
      continue
    }
    if (job.description.length < 30) {
      rejected.push(job)
      rejectionReasons.set(job.slug, 'DESCRIPTION_TOO_SHORT')
      continue
    }

    // ── Quality flags (non-rejecting) ────────────────────────────────────
    const flags = computeQualityFlags(job)
    job.quality_flags = [...job.quality_flags, ...flags]

    if (
      enforceRelevance &&
      job.quality_flags.includes('low_relevance')
    ) {
      rejected.push(job)
      rejectionReasons.set(job.slug, 'not_relevant')
      continue
    }

    // ── Pre-insert constraint compliance ─────────────────────────────────
    if (job.employment_type !== null && job.employment_type !== undefined
        && !VALID_EMPLOYMENT_TYPES.has(job.employment_type)) {
      job.employment_type = null
      job.quality_flags.push('employment_type_normalised')
    }

    if (job.seniority_level !== null && job.seniority_level !== undefined
        && !VALID_SENIORITY_LEVELS.has(job.seniority_level)) {
      job.seniority_level = null
      job.quality_flags.push('seniority_normalised')
    }

    if (!VALID_SOURCES.has(job.source)) {
      console.error(`[validate] rejecting job "${job.slug}" — invalid source value: ${JSON.stringify(job.source)}`)
      rejected.push(job)
      rejectionReasons.set(job.slug, 'invalid_source_value')
      continue
    }

    valid.push(job)
  }

  return { valid, rejected, rejectionReasons }
}
