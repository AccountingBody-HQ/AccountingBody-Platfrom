// lib/countries.ts — the country pages' evergreen facts (Wave 4, D336, D639–D641).
// Evergreen facts only (no rates, thresholds or deadlines), written once from
// official or well-corroborated sources, each with its source link and the
// date it was read (D336; no content-checking programme, D335). Pure data and
// helpers: no database, safe in the browser. Research notes:
// ab-control prework/s87/w4/FACTS.md.

export type CountryOwner = 'accountingbody' | 'ethiotax'

export interface CountrySource { label: string; url: string }

export interface CountryFact {
  /** The fact's label, e.g. "Regulator". */
  label: string
  /** One or two plain sentences. */
  text: string
  /** A short form for the hub card's preview (the hub shows it when set). */
  summary?: string
  /** Where the fact was read (at least one). */
  sources: CountrySource[]
}

export interface Country {
  slug: string
  name: string
  /** ISO 3166-1 alpha-2. */
  code: string
  /** ethiotax: shown on EthioTax only (D394); accountingbody: both brands, canonical accountingbody.com. */
  owner: CountryOwner
  /** One-line purpose under the page title. */
  intro: string
  /** The name inside a sentence ("the United Kingdom"); the name itself when omitted. */
  nameInSentence?: string
  /** The jobs filter's country name (/jobs/listings?location_country=…). */
  jobsCountry: string
  /** The qualification market of lib/subjects-rules.ts, or '' (ETICPA is linked directly). */
  market: 'uk-international' | ''
  facts: CountryFact[]
  /** The date every fact was read (D336: written once). */
  readOn: string
}

const UK: Country = {
  slug: 'united-kingdom',
  name: 'United Kingdom',
  nameInSentence: 'the United Kingdom',
  code: 'GB',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in the UK: local professional help, the key facts and free study, in one place.',
  jobsCountry: 'United Kingdom',
  market: 'uk-international',
  readOn: '19 December 2026',
  facts: [
    {
      label: 'Regulator',
      summary: 'Financial Reporting Council (FRC)',
      text: 'The Financial Reporting Council (FRC) is the UK\'s audit regulator and competent authority. It oversees statutory audit and sets the UK\'s accounting and auditing standards.',
      sources: [
        { label: 'UK regulated professions register: statutory audit', url: 'https://www.regulated-professions.service.gov.uk/professions/statutory-audit' },
        { label: 'Financial Reporting Council', url: 'https://www.frc.org.uk' },
      ],
    },
    {
      label: 'Currency',
      summary: 'Pound sterling (GBP)',
      text: 'Pound sterling (GBP).',
      sources: [{ label: 'Bank of England', url: 'https://www.bankofengland.co.uk/banknotes' }],
    },
    {
      label: 'Accounting standards',
      text: 'Groups listed on a UK regulated market use UK-adopted international accounting standards (IFRS as issued by the IASB, with limited changes). Other companies may use UK GAAP, mainly FRS 102, with FRS 101 and FRS 105 for particular cases.',
      sources: [
        { label: 'IFRS Foundation: use of IFRS in the United Kingdom', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/united-kingdom/' },
        { label: 'FRC: UK accounting standards', url: 'https://www.frc.org.uk/accountants' },
      ],
    },
    {
      label: 'Auditing standards',
      text: 'International Standards on Auditing (UK), issued by the FRC.',
      sources: [{ label: 'IFAC member profile: United Kingdom', url: 'https://www.ifac.org/about-ifac/membership/profile/united-kingdom' }],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Only auditors registered with one of the four Recognised Supervisory Bodies under the Companies Act 2006: ACCA, Chartered Accountants Ireland, ICAEW and ICAS.',
      sources: [
        { label: 'FRC: supervision of audit', url: 'https://www.frc.org.uk/library/supervision/professional-bodies-supervision/supervision-of-audit/' },
        { label: 'Companies Act 2006, Schedule 10', url: 'https://www.legislation.gov.uk/ukpga/2006/46/schedule/10' },
      ],
    },
  ],
}

const ETHIOPIA: Country = {
  slug: 'ethiopia',
  name: 'Ethiopia',
  code: 'ET',
  // D653: the Country Guide is global and Accounting Body's (EthioTax has none, D652).
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Ethiopia: local professional help, the key facts and free study, in one place.',
  jobsCountry: 'Ethiopia',
  market: '',
  readOn: '19 December 2026',
  facts: [
    {
      label: 'Regulator',
      summary: 'Accounting and Auditing Board of Ethiopia (AABE)',
      text: 'The Accounting and Auditing Board of Ethiopia (AABE), set up under the Financial Reporting Proclamation No. 847/2014.',
      sources: [{ label: 'IFRS Foundation: use of IFRS in Ethiopia', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/ethiopia/' }],
    },
    {
      label: 'Currency',
      summary: 'Ethiopian birr (ETB)',
      text: 'Ethiopian birr (ETB).',
      sources: [{ label: 'National Bank of Ethiopia', url: 'https://nbe.gov.et' }],
    },
    {
      label: 'Accounting standards',
      text: 'Public interest entities (such as banks, insurers and government-owned enterprises, and others above the AABE threshold) use IFRS Accounting Standards; other reporting companies use the IFRS for SMEs Accounting Standard, under Proclamation No. 847/2014.',
      sources: [
        { label: 'IFRS Foundation: use of IFRS in Ethiopia', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/ethiopia/' },
        { label: 'IFRS Foundation: Ethiopia profile (PDF)', url: 'https://cdn.ifrs.org/content/dam/ifrs/publications/jurisdictions/pdf-profiles/ethiopia-ifrs-profile.pdf' },
      ],
    },
    {
      label: 'Professional body',
      text: 'The Ethiopian Institute of Certified Public Accountants (ETICPA), established by Proclamation No. 1372/2025. Its first qualification is the Accounting Technician Qualification Ethiopia (ATQE); a CPA qualification is to follow.',
      sources: [
        { label: 'Capital Ethiopia (14 December 2025)', url: 'https://capitalethiopia.com/2025/12/14/soes-struggle-to-file-audited-accounts-amid-severe-shortage-of-certified-accountants/' },
        { label: 'Ethiopian Business Review', url: 'https://ethiopianbusinessreview.net/?p=17715' },
      ],
    },
  ],
}

/** Every country researched, in hub order. */
export const COUNTRIES: readonly Country[] = [UK, ETHIOPIA]

/** The countries the Country Guide shows: those Accounting Body owns. The Country Guide is global and Accounting Body's
 * (D653); EthioTax, already the Ethiopia platform, has none (D652). */
export function shownCountries(): Country[] {
  return COUNTRIES.filter(c => c.owner === 'accountingbody')
}

/** A shown country with this slug, or null. */
export function findShownCountry(slug: string): Country | null {
  return shownCountries().find(c => c.slug === slug) ?? null
}

/** The country with this slug, or null. */
export function findCountry(slug: string): Country | null {
  return COUNTRIES.find(c => c.slug === slug) ?? null
}

/** Every source of a country once, in the order its facts name them. */
export function countrySources(c: Country): CountrySource[] {
  const seen = new Set<string>()
  const out: CountrySource[] = []
  for (const f of c.facts) for (const s of f.sources) if (!seen.has(s.url)) { seen.add(s.url); out.push(s) }
  return out
}

/** The jobs list address for a country. */
export function countryJobsHref(c: Country): string {
  return `/jobs/listings?location_country=${encodeURIComponent(c.jobsCountry)}`
}

/** The country's name as a sentence writes it ("the United Kingdom", "Ethiopia"). */
export function countryInSentence(c: Country): string {
  return c.nameInSentence ?? c.name
}

/** The facts a hub card previews: those with a short form (today the regulator and the currency). */
export function countryPreviewFacts(c: Country): CountryFact[] {
  return c.facts.filter(f => f.summary)
}

/** How many of the newest jobs a country page shows before "See all". */
export const COUNTRY_JOBS_SHOWN = 6
