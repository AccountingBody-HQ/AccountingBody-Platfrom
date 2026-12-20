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

/** One local qualification route (STEP 1, D678, D683): a body's qualification or licence, evergreen only (no fees, dates or exam counts). */
export interface LocalRoute {
  /** The body's short name, shown as a badge ("ICAEW"). */
  body: string
  /** The qualification or licence ("ACA: ICAEW Chartered Accountant"). */
  title: string
  /** One plain sentence: what it is and who it is for. */
  text: string
  /** Labelled detail lines in a fixed order (Entry, Exams, Experience, Membership, Next step). */
  details: { label: string; text: string }[]
  /** The route's official page. */
  officialUrl: string
  /** Its study home on this site (/study/<slug>) when it has one. While the admin list shows it, the card links there and the
   * qualification leaves the International section: one place per page (D685). */
  studySlug?: string
  /** Where every line was read (official sources only). */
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
  /** The local qualification route (D678): an intro line and one card per route. */
  localRoute: { intro: string; routes: LocalRoute[] }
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
  localRoute: {
    intro: 'The UK\'s own accountancy bodies. Which one fits depends on the career you want: practice and audit, business, public services or technician roles.',
    routes: [
      {
        body: 'ICAEW',
        title: 'ACA: ICAEW Chartered Accountant',
        text: 'The chartered accountancy qualification of the Institute of Chartered Accountants in England and Wales, for careers in practice, audit and business.',
        details: [
          { label: 'Entry', text: 'A training agreement with an ICAEW authorised training employer.' },
          { label: 'Exams', text: 'Three levels: Certificate, Professional and Advanced, ending with case studies. Earlier study can give credit for some exams.' },
          { label: 'Experience', text: 'At least 450 days of practical work experience, usually over three to five years.' },
          { label: 'Membership', text: 'ICAEW Chartered Accountant (ACA).' },
        ],
        officialUrl: 'https://www.icaew.com/start-your-career/how-to-become-a-chartered-accountant/discover-aca',
        studySlug: 'icaew',
        sources: [
          { label: 'ICAEW: Discover the ACA', url: 'https://www.icaew.com/start-your-career/how-to-become-a-chartered-accountant/discover-aca' },
          { label: 'ICAEW: practical work experience', url: 'https://careers.icaew.com/how-to-become-a-chartered-accountant/practical-work-experience' },
        ],
      },
      {
        body: 'ACCA',
        title: 'ACCA Qualification',
        text: 'The qualification of the Association of Chartered Certified Accountants, studied in the UK and around the world.',
        details: [
          { label: 'Exams', text: 'Applied Knowledge, Applied Skills and Strategic Professional. Relevant degrees and qualifications can give exemptions.' },
          { label: 'Ethics', text: 'The Ethics and Professional Skills module.' },
          { label: 'Experience', text: 'Three years of relevant practical experience (the Practical Experience Requirement).' },
          { label: 'Membership', text: 'Membership of ACCA.' },
        ],
        officialUrl: 'https://www.accaglobal.com/gb/en/student/getting-started/acca-qualification-structure.html',
        studySlug: 'acca',
        sources: [
          { label: 'ACCA: qualification structure and requirements', url: 'https://www.accaglobal.com/gb/en/student/getting-started/acca-qualification-structure.html' },
          { label: 'ACCA: qualifications at a glance', url: 'https://www.accaglobal.com/gb/en/qualifications/glance.html' },
        ],
      },
      {
        body: 'CIMA',
        title: 'CGMA Professional Qualification',
        text: 'The management accounting qualification of the Chartered Institute of Management Accountants, for finance careers in business.',
        details: [
          { label: 'Exams', text: 'Three levels: Operational, Management and Strategic, each with objective tests and a case study exam.' },
          { label: 'Experience', text: 'At least three years of relevant work experience.' },
          { label: 'Membership', text: 'CIMA membership and the CGMA designation.' },
        ],
        officialUrl: 'https://www.aicpa-cima.com/resources/landing/cimas-cgma-professional-qualification',
        studySlug: 'cima',
        sources: [
          { label: 'AICPA & CIMA: the CGMA Professional Qualification', url: 'https://www.aicpa-cima.com/resources/landing/cimas-cgma-professional-qualification' },
          { label: 'AICPA & CIMA: your journey to the CGMA qualification', url: 'https://www.aicpa-cima.com/resources/landing/cgma-designation' },
        ],
      },
      {
        body: 'AAT',
        title: 'AAT accounting qualifications',
        text: 'Technician qualifications from the Association of Accounting Technicians, for bookkeeping and accounting roles.',
        details: [
          { label: 'Levels', text: 'Level 2, Level 3 and Level 4. You can start at the level that fits your skills and experience.' },
          { label: 'Membership', text: 'Level 3 is a route to AAT bookkeeping membership (AATQB); Level 4 to AAT full membership (MAAT).' },
        ],
        officialUrl: 'https://www.aat.org.uk/aat-qualifications-and-courses/aat-qualifications/aat-accounting-qualifications',
        studySlug: 'aat',
        sources: [
          { label: 'AAT: accounting qualifications', url: 'https://www.aat.org.uk/aat-qualifications-and-courses/aat-qualifications/aat-accounting-qualifications' },
          { label: 'AAT: become a full member (MAAT)', url: 'https://www.aat.org.uk/aat-qualifications-and-courses/achieve-professional-status/full-member-maat' },
        ],
      },
      {
        body: 'ICAS',
        title: 'CA: ICAS Chartered Accountant',
        text: 'The chartered accountancy qualification of the Institute of Chartered Accountants of Scotland.',
        details: [
          { label: 'Entry', text: 'A training agreement with an ICAS-authorised employer, from school or university.' },
          { label: 'Exams', text: 'Three levels: Knowledge, Skills and Integration.' },
          { label: 'Experience', text: 'A training contract of at least three years, with at least 450 days of relevant practical experience.' },
          { label: 'Membership', text: 'ICAS Chartered Accountant (CA).' },
        ],
        officialUrl: 'https://www.icas.com/become-a-chartered-accountant',
        sources: [
          { label: 'ICAS: become a Chartered Accountant', url: 'https://www.icas.com/become-a-chartered-accountant' },
          { label: 'ICAS: graduate entry route', url: 'https://www.icas.com/become-a-chartered-accountant/how-to-become-a-chartered-accountant-ca/icas-ca-qualification-for-graduates' },
          { label: 'ICAS: school leaver route', url: 'https://www.icas.com/train-a-chartered-accountant/how-to-train-a-ca-with-icas/ways-to-train-a-ca/school-leaver-route' },
          { label: 'ICAS: the CA syllabus', url: 'https://www.icas.com/train-a-chartered-accountant/why-train-a-ca/our-future-fit-syllabus' },
        ],
      },
      {
        body: 'CIPFA',
        title: 'Professional Accountancy Qualification (PAQ)',
        text: 'The accountancy qualification of the Chartered Institute of Public Finance and Accountancy, designed for finance careers in public services.',
        details: [
          { label: 'Stages', text: 'Four stages: a certificate and three diplomas, assessed by exams and a portfolio.' },
          { label: 'Membership', text: 'Chartered Public Finance Accountant (CPFA).' },
        ],
        officialUrl: 'https://www.cipfa.org/qualifications/professional-accountancy-qualification',
        sources: [
          { label: 'CIPFA: Professional Accountancy Qualification', url: 'https://www.cipfa.org/qualifications/professional-accountancy-qualification' },
          { label: 'CIPFA: qualification structure', url: 'https://www.cipfa.org/qualifications/cipfa-futures/qualification-structure' },
        ],
      },
    ],
  },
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
  localRoute: {
    intro: 'Ethiopia\'s national route. ETICPA sets the qualifications and runs the examinations; the Accounting and Auditing Board of Ethiopia (AABE) licenses those who offer accounting and audit services to the public.',
    routes: [
      {
        body: 'ETICPA',
        title: 'Accounting Technician Qualification Ethiopia (ATQE)',
        text: 'ETICPA\'s first qualification, for accounting support roles in the public and private sectors.',
        details: [
          { label: 'Levels', text: 'Level 1 Foundation Technician and Level 2 Advanced Technician.' },
          { label: 'Exams', text: 'Set and run by ETICPA.' },
          { label: 'Next step', text: 'Holders of the full ATQE go straight to the Professional level of the ETICPA CPA.' },
        ],
        officialUrl: 'https://www.eticpa.et/our-qualifications/',
        sources: [
          { label: 'ETICPA: our qualifications', url: 'https://www.eticpa.et/our-qualifications/' },
          { label: 'ETICPA: exams and certification', url: 'https://www.eticpa.et/exams-certification/' },
        ],
      },
      {
        body: 'ETICPA',
        title: 'Certified Public Accountant (CPA)',
        text: 'ETICPA\'s professional accountancy qualification, covering accounting, audit, tax and ethics.',
        details: [
          { label: 'Entry', text: 'Any one of: Grade 12 at the national cut-off with passes in English and Mathematics; a TVET Level IV diploma in accounting, finance or a related field; a bachelor\'s degree in any subject; or the full ATQE.' },
          { label: 'Exams', text: 'Three levels: Foundation, Professional and Advanced, in English, with the Ethics and Professional Skills Module before the Advanced level.' },
          { label: 'Experience', text: '36 months of supervised practical experience.' },
          { label: 'Membership', text: 'Registration with ETICPA as a Certified Public Accountant.' },
        ],
        officialUrl: 'https://www.eticpa.et/call-for-applications-certified-public-accountant-cpa-qualification/',
        sources: [
          { label: 'ETICPA: Certified Public Accountant (CPA) qualification', url: 'https://www.eticpa.et/call-for-applications-certified-public-accountant-cpa-qualification/' },
          { label: 'ETICPA: about us', url: 'https://www.eticpa.et/about-us/' },
        ],
      },
      {
        body: 'AABE',
        title: 'Licence to practise',
        text: 'To offer accounting or audit services to the public, professionals and firms need a licence from the Accounting and Auditing Board of Ethiopia.',
        details: [
          { label: 'Rules', text: 'Set out in the Board\'s directive on licensing accounting and auditing professionals.' },
        ],
        officialUrl: 'https://aabe.gov.et/professional-accountancy-registration/',
        sources: [
          { label: 'AABE: professional accountancy registration', url: 'https://aabe.gov.et/professional-accountancy-registration/' },
          { label: 'AABE: directives and resources', url: 'https://aabe.gov.et/general-resource/' },
        ],
      },
    ],
  },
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
      // D683: the CPA is now open (ETICPA, 30 Nov 2026); official sources replace the press articles.
      text: 'The Ethiopian Institute of Certified Public Accountants (ETICPA), established by Proclamation No. 1372/2025. Its first qualification is the Accounting Technician Qualification Ethiopia (ATQE); it also offers a Certified Public Accountant (CPA) qualification.',
      sources: [
        { label: 'ETICPA: about us', url: 'https://www.eticpa.et/about-us/' },
        { label: 'ETICPA: Certified Public Accountant (CPA) qualification', url: 'https://www.eticpa.et/call-for-applications-certified-public-accountant-cpa-qualification/' },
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

/** Every source of a country once, in the order the page names them: the key facts, then the local routes. */
export function countrySources(c: Country): CountrySource[] {
  const seen = new Set<string>()
  const out: CountrySource[] = []
  const all = [...c.facts.flatMap(f => f.sources), ...c.localRoute.routes.flatMap(r => r.sources)]
  for (const s of all) if (!seen.has(s.url)) { seen.add(s.url); out.push(s) }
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
