// lib/countries.ts — the country pages' evergreen facts (Wave 4, D336, D639–D641).
// Evergreen facts only (no rates, thresholds or deadlines), written once from
// official or well-corroborated sources, each with its source link and the
// date it was read (D336; no content-checking programme, D335). Pure data and
// helpers: no database, safe in the browser. Research notes:
// ab-control prework/s87/w4/FACTS.md.

import type { Market } from './subjects-rules'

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
  market: Market | ''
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
  intro: 'Jobs, payroll, tax, accounting and business in the UK: professional help, the key facts and free study, in one place.',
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
  intro: 'Jobs, payroll, tax, accounting and business in Ethiopia: professional help, the key facts and free study, in one place.',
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

// Batch 2 (D777, D779): the United States, Canada, Australia and Ireland. Research notes:
// ab-control prework/s87/w4/FACTS-BATCH2.md.
const IFAC_US = { label: 'IFAC member profile: United States', url: 'https://www.ifac.org/about-ifac/membership/profile/united-states-america' }
const PCAOB_ABOUT = { label: 'PCAOB: about', url: 'https://pcaobus.org/about' }

const UNITED_STATES: Country = {
  slug: 'united-states',
  name: 'United States',
  nameInSentence: 'the United States',
  code: 'US',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in the United States: professional help, the key facts and free study, in one place.',
  jobsCountry: 'United States',
  market: 'us',
  readOn: '22 December 2026',
  localRoute: {
    intro: 'The United States\' own routes. The CPA licence is granted state by state; the CMA and the Enrolled Agent credential are national.',
    routes: [
      {
        body: 'US CPA',
        title: 'CPA: Certified Public Accountant',
        text: 'The US licence to practise as a public accountant, granted by a state board of accountancy.',
        details: [
          { label: 'Entry', text: 'Education requirements set by the state where you want to practise.' },
          { label: 'Exams', text: 'The Uniform CPA Examination: three Core sections (Auditing and Attestation, Financial Accounting and Reporting, Taxation and Regulation) and one Discipline section of your choice.' },
          { label: 'Experience', text: 'Accounting experience, as your state board requires.' },
          { label: 'Licence', text: 'Certified Public Accountant (CPA), from your state board.' },
        ],
        officialUrl: 'https://nasba.org/licensure/gettingacpalicense/',
        studySlug: 'us-cpa',
        sources: [
          { label: 'NASBA: getting a CPA licence', url: 'https://nasba.org/licensure/gettingacpalicense/' },
          { label: 'AICPA & CIMA: the CPA Exam', url: 'https://www.aicpa-cima.com/resources/toolkit/cpa-exam' },
        ],
      },
      {
        body: 'IMA',
        title: 'CMA: Certified Management Accountant',
        text: 'The management accounting certification of the Institute of Management Accountants (IMA), for finance careers in business.',
        details: [
          { label: 'Entry', text: 'Active IMA membership, and a bachelor\'s degree or a related professional certification.' },
          { label: 'Exams', text: 'Two parts, taken in any order.' },
          { label: 'Experience', text: 'Two continuous years of professional experience in management accounting or financial management.' },
          { label: 'Certification', text: 'Certified Management Accountant (CMA).' },
        ],
        officialUrl: 'https://www.imaglobal.org/certifications/cma/how-to',
        sources: [{ label: 'IMA: how to earn the CMA', url: 'https://www.imaglobal.org/certifications/cma/how-to' }],
      },
      {
        body: 'IRS',
        title: 'Enrolled Agent',
        text: 'A federal tax credential from the Internal Revenue Service (IRS). Enrolled agents may represent any taxpayer before the IRS.',
        details: [
          { label: 'Route', text: 'Pass the IRS\'s three-part test on individual and business tax returns, or qualify through experience as a former IRS employee.' },
          { label: 'Ongoing', text: 'Ethical standards and continuing education.' },
        ],
        officialUrl: 'https://www.irs.gov/tax-professionals/enrolled-agents/enrolled-agent-information',
        sources: [{ label: 'IRS: enrolled agent information', url: 'https://www.irs.gov/tax-professionals/enrolled-agents/enrolled-agent-information' }],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'SEC, PCAOB and state boards of accountancy',
      text: 'The Securities and Exchange Commission (SEC) oversees the reporting of public companies. The Public Company Accounting Oversight Board (PCAOB) oversees the audits of public companies, under the SEC. State boards of accountancy license and regulate certified public accountants (CPAs).',
      sources: [IFAC_US, PCAOB_ABOUT],
    },
    {
      label: 'Currency',
      summary: 'US dollar (USD)',
      text: 'US dollar (USD).',
      sources: [{ label: 'Federal Reserve Board: currency', url: 'https://www.federalreserve.gov/aboutthefed/currency.htm' }],
    },
    {
      label: 'Accounting standards',
      text: 'US public companies must use US GAAP, set by the Financial Accounting Standards Board (FASB) and recognised by the SEC. Foreign companies listed in the US may use IFRS Accounting Standards as issued by the IASB.',
      sources: [{ label: 'IFRS Foundation: use of IFRS in the United States', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/united-states/' }],
    },
    {
      label: 'Auditing standards',
      text: 'PCAOB Auditing Standards for audits of public companies; US Generally Accepted Auditing Standards (US GAAS), set by the AICPA\'s Auditing Standards Board, for other entities.',
      sources: [IFAC_US],
    },
    {
      label: 'Who may audit',
      text: 'CPAs and firms licensed by a state board of accountancy. A firm that audits public companies must also be registered with the PCAOB.',
      sources: [IFAC_US, PCAOB_ABOUT, { label: 'NASBA: getting a CPA licence', url: 'https://nasba.org/licensure/gettingacpalicense/' }],
    },
  ],
}

const IFAC_CA = { label: 'IFAC member profile: Canada', url: 'https://www.ifac.org/about-ifac/membership/profile/canada' }
const CPAB_HOME = { label: 'Canadian Public Accountability Board', url: 'https://www.cpab-ccrc.ca/' }

const CANADA: Country = {
  slug: 'canada',
  name: 'Canada',
  code: 'CA',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Canada: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Canada',
  market: 'canada',
  readOn: '22 December 2026',
  localRoute: {
    intro: 'Canada has one accountancy designation, the CPA, granted by the CPA body of each province and territory.',
    routes: [
      {
        body: 'CPA',
        title: 'CPA: Chartered Professional Accountant',
        text: 'Canada\'s accountancy designation, granted by the provincial and territorial CPA bodies.',
        details: [
          { label: 'Entry', text: 'An undergraduate degree. The entry route depends on your education.' },
          { label: 'Education and exams', text: 'The profession\'s education programme and its final examination.' },
          { label: 'Experience', text: 'Practical experience, reported to your provincial or territorial body.' },
          { label: 'Membership', text: 'Chartered Professional Accountant (CPA), as a member of your provincial or territorial body.' },
        ],
        officialUrl: 'https://www.cpacanada.ca/become-a-cpa',
        sources: [
          { label: 'CPA Canada: become a CPA', url: 'https://www.cpacanada.ca/become-a-cpa' },
          IFAC_CA,
        ],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Provincial and territorial CPA bodies; CPAB for public company audits',
      text: 'The provincial and territorial CPA bodies regulate the profession, each under its own law. The Canadian Public Accountability Board (CPAB) is the independent regulator of public company audits.',
      sources: [IFAC_CA, CPAB_HOME],
    },
    {
      label: 'Currency',
      summary: 'Canadian dollar (CAD)',
      text: 'Canadian dollar (CAD).',
      sources: [{ label: 'Bank of Canada: bank notes', url: 'https://www.bankofcanada.ca/banknotes/' }],
    },
    {
      label: 'Accounting standards',
      text: 'Publicly accountable enterprises use IFRS Accounting Standards. Private enterprises may use IFRS or Canada\'s own accounting standards for private enterprises; not-for-profit organisations and pension plans have their own standards. The Accounting Standards Board (AcSB) sets them.',
      sources: [
        { label: 'IFRS Foundation: use of IFRS in Canada', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/canada/' },
        IFAC_CA,
      ],
    },
    {
      label: 'Auditing standards',
      text: 'Canadian Auditing Standards (CAS), set by the Auditing and Assurance Standards Board (AASB), which adopts the International Standards on Auditing.',
      sources: [IFAC_CA],
    },
    {
      label: 'Who may audit',
      text: 'Public accounting is licensed by the provincial and territorial CPA bodies. Firms that audit public companies must also take part in CPAB\'s oversight.',
      sources: [IFAC_CA, CPAB_HOME],
    },
  ],
}

const IFAC_AU = { label: 'IFAC member profile: Australia', url: 'https://www.ifac.org/about-ifac/membership/profile/australia' }
// External Reporting Australia: the Financial Reporting Council, the AASB and the AUASB in one body since 1 December 2026 (D795).
const ERA_HOME = { label: 'External Reporting Australia', url: 'https://www.era.gov.au/' }

const AUSTRALIA: Country = {
  slug: 'australia',
  name: 'Australia',
  code: 'AU',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Australia: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Australia',
  market: 'australia-nz',
  readOn: '22 December 2026',
  localRoute: {
    intro: 'Australia\'s three professional accountancy bodies. Membership is voluntary; each has its own programme and designation.',
    routes: [
      {
        body: 'CA ANZ',
        title: 'CA: Chartered Accountant',
        text: 'The chartered accountancy qualification of Chartered Accountants Australia and New Zealand.',
        details: [
          { label: 'Study', text: 'The Graduate Diploma of Chartered Accounting: seven core subjects and two electives.' },
          { label: 'Experience', text: 'Three years of Mentored Practical Experience.' },
          { label: 'Membership', text: 'Chartered Accountant (CA).' },
        ],
        officialUrl: 'https://www.charteredaccountantsanz.com/ca-program-pathways/ca-program',
        sources: [
          { label: 'CA ANZ: the CA Program', url: 'https://www.charteredaccountantsanz.com/ca-program-pathways/ca-program' },
          { label: 'CA ANZ: entry requirements', url: 'https://www.charteredaccountantsanz.com/become-a-member/entry-requirements/chartered-accountant' },
        ],
      },
      {
        body: 'CPA Australia',
        title: 'CPA Program',
        text: 'The professional programme of CPA Australia.',
        details: [
          { label: 'Entry', text: 'A recognised degree. Foundation exams give the background where the degree is not in accounting.' },
          { label: 'Subjects', text: 'Four compulsory subjects, ending with a capstone, and two electives.' },
          { label: 'Experience', text: '36 months of relevant experience, before, during or after the subjects.' },
          { label: 'Membership', text: 'CPA.' },
        ],
        officialUrl: 'https://www.cpaaustralia.com.au/become-a-cpa/about-the-cpa-program',
        sources: [{ label: 'CPA Australia: about the CPA Program', url: 'https://www.cpaaustralia.com.au/become-a-cpa/about-the-cpa-program' }],
      },
      {
        body: 'IPA',
        title: 'IPA membership (MIPA)',
        text: 'Membership of the Institute of Public Accountants.',
        details: [
          { label: 'Education', text: 'An accounting qualification, and the IPA Program or the Global Certificate of Public Accounting.' },
          { label: 'Experience', text: 'The Mentored Experience Program.' },
          { label: 'Membership', text: 'Member of the IPA (MIPA).' },
        ],
        officialUrl: 'https://www.publicaccountants.org.au/students-members/membership-pathways-types/',
        sources: [{ label: 'IPA: membership pathways and types', url: 'https://www.publicaccountants.org.au/students-members/membership-pathways-types/' }],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Australian Securities and Investments Commission (ASIC)',
      text: 'The Australian Securities and Investments Commission (ASIC) registers and oversees company auditors under the Corporations Act 2001. External Reporting Australia (ERA) sets Australia\'s accounting, auditing and assurance, and sustainability reporting standards.',
      sources: [IFAC_AU, ERA_HOME],
    },
    {
      label: 'Currency',
      summary: 'Australian dollar (AUD)',
      text: 'Australian dollar (AUD).',
      sources: [{ label: 'Reserve Bank of Australia: banknotes', url: 'https://www.rba.gov.au/banknotes/' }],
    },
    {
      label: 'Accounting standards',
      text: 'Australian Accounting Standards, made by the Australian Accounting Standards Board (AASB), the standard-setting board within External Reporting Australia. They incorporate IFRS Accounting Standards; entities without public accountability may report with reduced disclosures.',
      sources: [
        { label: 'External Reporting Australia: the AASB', url: 'https://www.era.gov.au/about-era/governance/boards/australian-accounting-standards-board' },
        { label: 'IFRS Foundation: use of IFRS in Australia', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/australia/' },
      ],
    },
    {
      label: 'Auditing standards',
      text: 'Australian auditing and assurance standards, set by the Australian Auditing and Assurance Standards Board (AAASB), part of External Reporting Australia.',
      sources: [{ label: 'External Reporting Australia: the AAASB', url: 'https://www.era.gov.au/about-era/governance/boards/australian-auditing-and-assurance-standards-board' }],
    },
    {
      label: 'Who may audit',
      text: 'Company audits are carried out by registered company auditors and authorised audit companies, registered with ASIC.',
      sources: [IFAC_AU],
    },
  ],
}

const IFAC_IE = { label: 'IFAC member profile: Ireland', url: 'https://www.ifac.org/about-ifac/membership/profile/ireland' }
const IFRS_IE = { label: 'IFRS Foundation: use of IFRS in Ireland', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/ireland/' }

const IRELAND: Country = {
  slug: 'ireland',
  name: 'Ireland',
  code: 'IE',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Ireland: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Ireland',
  market: 'uk-international',
  readOn: '22 December 2026',
  localRoute: {
    intro: 'Ireland\'s accountancy routes. Chartered Accountants Ireland is the Irish-based professional body; ACCA is also a recognised body here; Accounting Technicians Ireland offers the technician route.',
    routes: [
      {
        body: 'Chartered Accountants Ireland',
        title: 'ACA: Chartered Accountant',
        text: 'The chartered accountancy qualification of Chartered Accountants Ireland.',
        details: [
          { label: 'Entry', text: 'A Training Contract with a recognised training employer, or the Flexible Route.' },
          { label: 'Exams', text: 'Three levels: CAP1, CAP2 and FAE.' },
          { label: 'Experience', text: 'A training period of three to four years, depending on your education.' },
          { label: 'Membership', text: 'Chartered Accountant (ACA).' },
        ],
        officialUrl: 'https://www.charteredaccountants.ie/Prospective-Students',
        sources: [
          { label: 'Chartered Accountants Ireland: becoming a student', url: 'https://www.charteredaccountants.ie/Prospective-Students' },
          { label: 'Chartered Accountants Ireland: the Training Contract', url: 'https://www.charteredaccountants.ie/Prospective-Students/Entry-Routes/Training-Contract' },
          { label: 'Chartered Accountants Ireland: course description', url: 'https://www.charteredaccountants.ie/prospective-students/course-description' },
        ],
      },
      {
        body: 'ACCA',
        title: 'ACCA Qualification',
        text: 'The qualification of the Association of Chartered Certified Accountants, studied in Ireland and around the world.',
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
        body: 'ATI',
        title: 'Diploma for Accounting Technicians',
        text: 'The technician qualification of Accounting Technicians Ireland, the professional body for accounting technicians.',
        details: [
          { label: 'Study', text: 'Part-time with partner colleges, or through an apprenticeship.' },
          { label: 'Membership', text: 'Members use the designation MIATI.' },
        ],
        officialUrl: 'https://www.accountingtechniciansireland.ie/',
        sources: [{ label: 'Accounting Technicians Ireland', url: 'https://www.accountingtechniciansireland.ie/' }],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Irish Auditing and Accounting Supervisory Authority (IAASA)',
      text: 'The Irish Auditing and Accounting Supervisory Authority (IAASA) is the independent authority that oversees statutory auditors and audit firms, supervises the accountancy bodies and examines financial reporting, under the Companies Act 2014.',
      sources: [IFAC_IE, { label: 'IAASA', url: 'https://www.iaasa.ie/' }],
    },
    {
      label: 'Currency',
      summary: 'Euro (EUR)',
      text: 'Euro (EUR).',
      sources: [{ label: 'Central Bank of Ireland: banknotes and coins', url: 'https://www.centralbank.ie/consumer-hub/notes-and-coins' }],
    },
    {
      label: 'Accounting standards',
      text: 'Companies listed on a regulated market use IFRS as adopted by the EU for their group accounts. Other companies may use EU-adopted IFRS or FRS 102, with FRS 101 for qualifying subsidiaries; these standards are issued by the UK\'s Financial Reporting Council and prescribed in Ireland under the Companies Act 2014.',
      sources: [IFRS_IE, IFAC_IE],
    },
    {
      label: 'Auditing standards',
      text: 'International Standards on Auditing (Ireland), issued by IAASA.',
      sources: [IFAC_IE],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Statutory auditors and audit firms approved by a Recognised Accountancy Body, under IAASA\'s oversight. The Recognised Accountancy Bodies are ACCA and Chartered Accountants Ireland.',
      sources: [IFAC_IE],
    },
  ],
}

// ---- Batch 3 (CG3, 2 January 2027): South Africa, India, Kenya, Nigeria, Singapore, New Zealand. Every line was read on the
// page its source names on that day; research notes: ab-control prework/s87/w4/FACTS-BATCH3.md.
const IFAC_ZA = { label: 'IFAC member profile: South Africa', url: 'https://www.ifac.org/about-ifac/membership/profile/south-africa' }
const SAICA_CA = { label: 'SAICA: how to become a CA(SA)', url: 'https://www.saica.org.za/become-a-member/how-to-become-a-member/chartered-accountant-casa/how-to-become-a-chartered-accountant-casa' }
const SAIPA_ZA = { label: 'IFAC member: South African Institute of Professional Accountants', url: 'https://www.ifac.org/about-ifac/membership/members/south-african-institute-professional-accountants' }

const SOUTH_AFRICA: Country = {
  slug: 'south-africa',
  name: 'South Africa',
  code: 'ZA',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in South Africa: professional help, the key facts and free study, in one place.',
  jobsCountry: 'South Africa',
  market: 'uk-international',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'South Africa\'s two main routes: the CA(SA) of SAICA, which also leads to registration as an auditor, and the PA(SA) of SAIPA.',
    routes: [
      {
        body: 'SAICA',
        title: 'CA(SA): Chartered Accountant (South Africa)',
        text: 'The chartered accountancy qualification of the South African Institute of Chartered Accountants.',
        details: [
          { label: 'Entry', text: 'An undergraduate degree, then a postgraduate qualification endorsed by SAICA.' },
          { label: 'Exams', text: 'The Initial Assessment of Competence (IAC) and the Assessment of Professional Competence (APC).' },
          { label: 'Experience', text: 'A training programme with a training office accredited by SAICA, and a professional programme.' },
          { label: 'Membership', text: 'Members use the designation CA(SA).' },
        ],
        officialUrl: 'https://www.saica.org.za/become-a-member/how-to-become-a-member/chartered-accountant-casa/how-to-become-a-chartered-accountant-casa',
        sources: [SAICA_CA, IFAC_ZA],
      },
      {
        body: 'SAIPA',
        title: 'PA(SA): Professional Accountant (South Africa)',
        text: 'The qualification of the South African Institute of Professional Accountants, a voluntary body for professional accountants.',
        details: [
          { label: 'Entry', text: 'An accredited academic programme.' },
          { label: 'Experience', text: 'Structured practical experience.' },
          { label: 'Exams', text: 'SAIPA\'s professional examinations.' },
          { label: 'Membership', text: 'Only SAIPA members may use the designation PA(SA).' },
        ],
        officialUrl: 'https://www.saipa.co.za/',
        sources: [SAIPA_ZA, IFAC_ZA],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Independent Regulatory Board for Auditors (IRBA)',
      text: 'The Independent Regulatory Board for Auditors (IRBA), created by the Auditing Profession Act 2005, registers, inspects and disciplines auditors. Other accountants belong to professional bodies such as SAICA and SAIPA.',
      sources: [IFAC_ZA],
    },
    {
      label: 'Currency',
      summary: 'South African rand (ZAR)',
      text: 'South African rand (ZAR).',
      sources: [{ label: 'South African Reserve Bank: banknotes', url: 'https://www.resbank.co.za/en/home/what-we-do/banknotes-and-coin/Banknotes' }],
    },
    {
      label: 'Accounting standards',
      text: 'Companies whose securities trade in public markets use IFRS. Under the Companies Act 2008 other companies use IFRS or the IFRS for SMEs Standard, which South Africa adopted without changes, according to their public interest score.',
      sources: [{ label: 'IFRS Foundation: use of IFRS in South Africa', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/south-africa/' }, IFAC_ZA],
    },
    {
      label: 'Auditing standards',
      text: 'International Standards on Auditing (ISA), adopted by the IRBA.',
      sources: [IFAC_ZA],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Individuals registered with the IRBA as Registered Auditors, in firms that are registered too. Registration asks for the CA(SA) qualification and the IRBA\'s Audit Development Programme.',
      sources: [IFAC_ZA],
    },
  ],
}

const IFAC_IN = { label: 'IFAC member profile: India', url: 'https://www.ifac.org/about-ifac/membership/profile/india' }
const ICAI_FAQ = { label: 'ICAI: questions on the CA course', url: 'https://icai-call-sahayata.icai.org/assets/pdf/About-CA-Course-Oro-FAQ.pdf' }
const ICAI_IFAC = { label: 'IFAC member: Institute of Chartered Accountants of India', url: 'https://www.ifac.org/about-ifac/membership/members/institute-chartered-accountants-india' }
const ICMAI_IFAC = { label: 'IFAC member: Institute of Cost Accountants of India', url: 'https://www.ifac.org/about-ifac/membership/members/institute-cost-accountants-india' }

const INDIA: Country = {
  slug: 'india',
  name: 'India',
  code: 'IN',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in India: professional help, the key facts and free study, in one place.',
  jobsCountry: 'India',
  market: 'uk-international',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'India\'s two accountancy institutes, each under its own Act: ICAI for chartered accountants and ICMAI for cost and management accountants.',
    routes: [
      {
        body: 'ICAI',
        title: 'CA: Chartered Accountancy Course',
        text: 'The qualification of the Institute of Chartered Accountants of India, whose members, with a certificate of practice, carry out the audits of financial statements that the law asks for.',
        details: [
          { label: 'Entry', text: 'The Foundation course after school, or straight to Intermediate for graduates who meet the institute\'s marks.' },
          { label: 'Exams', text: 'Three levels: Foundation, Intermediate and Final, with self-paced online modules.' },
          { label: 'Experience', text: 'Two years of practical training.' },
          { label: 'Membership', text: 'Chartered Accountant (CA), a title protected by law.' },
        ],
        officialUrl: 'https://www.icai.org/post/scheme-of-education-and-training',
        sources: [{ label: 'ICAI: scheme of education and training', url: 'https://www.icai.org/post/scheme-of-education-and-training' }, ICAI_FAQ, ICAI_IFAC],
      },
      {
        body: 'ICMAI',
        title: 'CMA: Cost and Management Accountant',
        text: 'The qualification of the Institute of Cost Accountants of India, which regulates cost and management accountants under an Act of its own.',
        details: [
          { label: 'Work', text: 'Members may carry out cost audits; audits of financial statements that the law asks for are for members of ICAI.' },
        ],
        officialUrl: 'https://icmai.in/',
        sources: [ICMAI_IFAC],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Institute of Chartered Accountants of India (ICAI)',
      text: 'The Institute of Chartered Accountants of India (ICAI) regulates chartered accountants under the Chartered Accountants Act, 1949. The National Financial Reporting Authority (NFRA) oversees the auditors of certain classes of companies under the Companies Act, 2013.',
      sources: [IFAC_IN],
    },
    {
      label: 'Currency',
      summary: 'Indian rupee (INR)',
      text: 'Indian rupee (INR). One rupee is 100 paise.',
      sources: [{ label: 'Reserve Bank of India: questions on Indian currency', url: 'https://www.rbi.org.in/scripts/FAQView.aspx?Id=136' }],
    },
    {
      label: 'Accounting standards',
      text: 'Listed companies and certain other classes of companies apply Indian Accounting Standards (Ind AS), which are converged with IFRS with some changes of their own. Other companies apply the Accounting Standards (AS).',
      sources: [IFAC_IN, { label: 'IFRS Foundation: use of IFRS in India', url: 'https://www.ifrs.org/content/ifrs/home/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction.html/india' }],
    },
    {
      label: 'Auditing standards',
      text: 'Standards on Auditing (SAs), issued by ICAI and based on the International Standards on Auditing with changes of their own.',
      sources: [IFAC_IN],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Members of ICAI who hold a valid certificate of practice.',
      sources: [ICAI_IFAC],
    },
  ],
}

const IFAC_KE = { label: 'IFAC member profile: Kenya', url: 'https://www.ifac.org/about-ifac/membership/profile/kenya' }
const KASNEB_CPA = { label: 'KASNEB: the CPA course', url: 'https://www.kasneb.or.ke/cpa' }

const KENYA: Country = {
  slug: 'kenya',
  name: 'Kenya',
  code: 'KE',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Kenya: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Kenya',
  market: 'uk-international',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'Kenya\'s accountancy route has two bodies: KASNEB sets the examinations and ICPAK admits and regulates the members.',
    routes: [
      {
        body: 'KASNEB and ICPAK',
        title: 'CPA(K): Certified Public Accountant (Kenya)',
        text: 'The CPA course and examinations of KASNEB, and membership of the Institute of Certified Public Accountants of Kenya.',
        details: [
          { label: 'Entry', text: 'A degree, the school certificate (KCSE) with the grade KASNEB asks for, or a recognised diploma.' },
          { label: 'Exams', text: 'Three levels: Foundation, Intermediate and Advanced.' },
          { label: 'Experience', text: 'Practical experience, or KASNEB\'s work simulation workshops.' },
          { label: 'Membership', text: 'The designation CPA(K) is reserved for members of ICPAK.' },
        ],
        officialUrl: 'https://www.kasneb.or.ke/cpa',
        sources: [KASNEB_CPA, { label: 'KASNEB: qualifications booklet', url: 'https://www.kasneb.or.ke/sites/default/files/2026-04/QUALIFICATIONS%20BOOKLET.pdf' }, IFAC_KE],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Institute of Certified Public Accountants of Kenya (ICPAK)',
      text: 'The Institute of Certified Public Accountants of Kenya (ICPAK) regulates certified public accountants under the Accountants Act, 2008. The country profile of IFAC names no independent public authority that oversees auditors.',
      sources: [IFAC_KE, { label: 'IFAC member: Institute of Certified Public Accountants of Kenya', url: 'https://www.ifac.org/about-ifac/membership/members/institute-certified-public-accountants-kenya' }],
    },
    {
      label: 'Currency',
      summary: 'Kenya shilling (KES)',
      text: 'Kenya shilling (KES).',
      sources: [{ label: 'Central Bank of Kenya: currency history', url: 'https://www.centralbank.go.ke/currency-history/' }],
    },
    {
      label: 'Accounting standards',
      text: 'Listed companies, financial institutions and some companies owned by the government use IFRS. Entities that are not publicly accountable may use the IFRS for SMEs Accounting Standard.',
      sources: [{ label: 'IFRS Foundation: use of IFRS in Kenya', url: 'https://www.ifrs.org/use-around-the-world/use-of-ifrs-standards-by-jurisdiction/view-jurisdiction/kenya/' }, IFAC_KE],
    },
    {
      label: 'Auditing standards',
      text: 'International Standards on Auditing (ISA), adopted as they are issued.',
      sources: [IFAC_KE],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Accountants who hold a practising certificate and a licence granted by ICPAK. Banks, insurers and savings co-operatives need an auditor approved by their own regulator.',
      sources: [IFAC_KE],
    },
  ],
}

const IFAC_NG = { label: 'IFAC member profile: Nigeria', url: 'https://www.ifac.org/about-ifac/membership/profile/nigeria' }

const NIGERIA: Country = {
  slug: 'nigeria',
  name: 'Nigeria',
  code: 'NG',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Nigeria: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Nigeria',
  market: 'uk-international',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'Nigeria has two accountancy bodies, each set up by its own Act: ICAN and ANAN. An auditor must be a member of one of them and hold its practising licence or certificate.',
    routes: [
      {
        body: 'ICAN',
        title: 'ACA: Chartered Accountant',
        text: 'The chartered accountancy qualification of the Institute of Chartered Accountants of Nigeria.',
        details: [
          { label: 'Exams', text: 'Three levels: Foundation, Skills and Professional.' },
          { label: 'Experience', text: 'Practical work experience, for as long as ICAN asks.' },
          { label: 'Membership', text: 'Members are chartered accountants, enrolled as associates or fellows.' },
        ],
        officialUrl: 'https://icanig.org/ican/assets/docs/ICAN_SYLLABUS_2026_Final_Updated_NEW.pdf',
        sources: [{ label: 'ICAN: professional examination syllabus', url: 'https://icanig.org/ican/assets/docs/ICAN_SYLLABUS_2026_Final_Updated_NEW.pdf' }, IFAC_NG, { label: 'Institute of Chartered Accountants of Nigeria Act', url: 'https://icanig.org/documents/ICAN_Act.pdf' }],
      },
      {
        body: 'ANAN',
        title: 'CNA: Certified National Accountant',
        text: 'The qualification of the Association of National Accountants of Nigeria.',
        details: [
          { label: 'Entry', text: 'A university degree or a Higher National Diploma in accountancy.' },
          { label: 'Study', text: 'A professional programme at the Nigerian College of Accountancy, with the professional examinations.' },
          { label: 'Experience', text: 'Practical experience through ANAN\'s Accountant-in-Training programme.' },
          { label: 'Membership', text: 'Certified National Accountant (CNA).' },
        ],
        officialUrl: 'https://anan.org.ng/',
        sources: [{ label: 'IFAC member: Association of National Accountants of Nigeria', url: 'https://www.ifac.org/about-ifac/membership/members/association-national-accountants-nigeria-0' }, IFAC_NG],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Financial Reporting Council of Nigeria (FRC)',
      text: 'The Financial Reporting Council of Nigeria (FRC), under the Financial Reporting Council of Nigeria Act, adopts the accounting and auditing standards, and registers and inspects the auditors of public interest entities. ICAN and ANAN regulate their own members.',
      sources: [IFAC_NG],
    },
    {
      label: 'Currency',
      summary: 'Naira (NGN)',
      text: 'Naira (NGN). One naira is 100 kobo.',
      sources: [{ label: 'Central Bank of Nigeria: history of Nigerian currency', url: 'https://www.cbn.gov.ng/currency/historycur.html' }],
    },
    {
      label: 'Accounting standards',
      text: 'Listed companies and other public interest entities use IFRS. Small and medium-sized entities use the IFRS for SMEs Standard, and the smallest may use simpler rules.',
      sources: [{ label: 'IFRS Foundation: use of IFRS in Nigeria', url: 'https://www.ifrs.org/content/dam/ifrs/publications/jurisdictions/pdf-profiles/nigeria-ifrs-profile.pdf' }, IFAC_NG],
    },
    {
      label: 'Auditing standards',
      text: 'International Standards on Auditing (ISA), adopted by the FRC.',
      sources: [IFAC_NG],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Members of ICAN or ANAN who hold their body\'s practising licence or certificate. Audits of public interest entities also need registration with the FRC.',
      sources: [IFAC_NG],
    },
  ],
}

const IFAC_SG = { label: 'IFAC member profile: Singapore', url: 'https://www.ifac.org/about-ifac/membership/profile/singapore' }
const ACRA_SCAQ = { label: 'ACRA: Singapore Chartered Accountant Qualification', url: 'https://www.acra.gov.sg/advancing-accountancy/singapore-chartered-accountant-qualification/' }

const SINGAPORE: Country = {
  slug: 'singapore',
  name: 'Singapore',
  code: 'SG',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in Singapore: professional help, the key facts and free study, in one place.',
  jobsCountry: 'Singapore',
  market: 'uk-international',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'Singapore has its own chartered qualification, run by the Institute of Singapore Chartered Accountants (ISCA) for the regulator, ACRA.',
    routes: [
      {
        body: 'ISCA',
        title: 'CA (Singapore): Singapore Chartered Accountant Qualification',
        text: 'The national chartered accountancy qualification, open to people with many kinds of earlier study.',
        details: [
          { label: 'Entry', text: 'A diploma or a degree; graduates in accountancy of Singapore\'s autonomous universities may go straight to the Professional Programme.' },
          { label: 'Exams', text: 'The Foundation Programme, where it is needed, and the Professional Programme.' },
          { label: 'Experience', text: 'Three years of relevant practical experience with an Accredited Training Organisation.' },
          { label: 'Membership', text: 'The designation CA (Singapore).' },
        ],
        officialUrl: 'https://isca.org.sg/scaq',
        sources: [ACRA_SCAQ, { label: 'ISCA: Singapore CA Qualification', url: 'https://isca.org.sg/scaq' }],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Accounting and Corporate Regulatory Authority (ACRA)',
      text: 'The Accounting and Corporate Regulatory Authority (ACRA) registers, oversees and disciplines public accountants under the Accountants Act 2004, with its Public Accountants Oversight Committee.',
      sources: [IFAC_SG],
    },
    {
      label: 'Currency',
      summary: 'Singapore dollar (SGD)',
      text: 'Singapore dollar (SGD), issued by the Monetary Authority of Singapore.',
      sources: [{ label: 'Monetary Authority of Singapore: currency', url: 'https://www.mas.gov.sg/currency' }, IFAC_SG],
    },
    {
      label: 'Accounting standards',
      text: 'Singapore companies listed on the Singapore Exchange use the Singapore Financial Reporting Standards (International), which are equivalent to IFRS. Other companies may use them too, or the Financial Reporting Standards or the standard for small entities.',
      sources: [IFAC_SG],
    },
    {
      label: 'Auditing standards',
      text: 'Singapore Standards on Auditing (SSA), issued by ISCA and based on the International Standards on Auditing.',
      sources: [IFAC_SG],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Public accountants registered with ACRA and the firms it approves. A public accountant must be a member of ISCA.',
      sources: [IFAC_SG, { label: 'IFAC member: Institute of Singapore Chartered Accountants', url: 'https://www.ifac.org/about-ifac/membership/members/institute-singapore-chartered-accountants' }],
    },
  ],
}

const IFAC_NZ = { label: 'IFAC member profile: New Zealand', url: 'https://www.ifac.org/about-ifac/membership/profile/new-zealand' }
const FMA_BODIES = { label: 'Financial Markets Authority: accredited bodies', url: 'https://www.fma.govt.nz/business/services/accredited-bodies/' }

const NEW_ZEALAND: Country = {
  slug: 'new-zealand',
  name: 'New Zealand',
  code: 'NZ',
  owner: 'accountingbody',
  intro: 'Jobs, payroll, tax, accounting and business in New Zealand: professional help, the key facts and free study, in one place.',
  jobsCountry: 'New Zealand',
  market: 'australia-nz',
  readOn: '2 January 2027',
  localRoute: {
    intro: 'Two bodies are accredited to license auditors here: Chartered Accountants Australia and New Zealand (through NZICA) and CPA Australia. Other accountants may join a body if they wish.',
    routes: [
      {
        body: 'CA ANZ',
        title: 'CA: Chartered Accountant',
        text: 'The chartered qualification of Chartered Accountants Australia and New Zealand.',
        details: [
          { label: 'Entry', text: 'An accredited degree, or another degree with the further study the body asks for.' },
          { label: 'Study', text: 'The CA Program, with its Graduate Diploma of Chartered Accounting.' },
          { label: 'Experience', text: 'Three years of mentored practical experience.' },
          { label: 'Membership', text: 'Chartered Accountant (CA).' },
        ],
        officialUrl: 'https://www.charteredaccountantsanz.com/become-a-member/entry-requirements/chartered-accountant',
        sources: [{ label: 'CA ANZ: entry requirements for a Chartered Accountant', url: 'https://www.charteredaccountantsanz.com/become-a-member/entry-requirements/chartered-accountant' }, IFAC_NZ],
      },
      {
        body: 'CPA Australia',
        title: 'CPA: Certified Practising Accountant',
        text: 'The qualification of CPA Australia, which is also an accredited body in New Zealand.',
        details: [
          { label: 'Entry', text: 'An accredited degree.' },
          { label: 'Study', text: 'The CPA Program.' },
          { label: 'Experience', text: 'Three years of practical experience.' },
          { label: 'Membership', text: 'Certified Practising Accountant (CPA).' },
        ],
        officialUrl: 'https://www.cpaaustralia.com.au/become-a-cpa/about-the-cpa-program',
        sources: [FMA_BODIES, IFAC_NZ],
      },
    ],
  },
  facts: [
    {
      label: 'Regulator',
      summary: 'Financial Markets Authority (FMA)',
      text: 'The Financial Markets Authority (FMA) oversees auditors and the bodies that license them, under the Auditor Regulation Act 2011. Other accountants join a professional body of their own free will, and the body regulates its members.',
      sources: [FMA_BODIES, IFAC_NZ],
    },
    {
      label: 'Currency',
      summary: 'New Zealand dollar (NZD)',
      text: 'New Zealand dollar (NZD).',
      sources: [{ label: 'New Zealand Legislation: Decimal Currency Act 1964', url: 'https://legislation.govt.nz/act/public/1964/27/en/latest/' }],
    },
    {
      label: 'Accounting standards',
      text: 'The External Reporting Board (XRB) sets the standards. Listed companies, banks and large businesses use NZ IFRS, which is converged with IFRS; other businesses may use the same standards with fewer disclosures.',
      sources: [IFAC_NZ, { label: 'IFRS Foundation: use of IFRS in New Zealand', url: 'https://www.ifrs.org/content/dam/ifrs/publications/jurisdictions/pdf-profiles/new-zealand-ifrs-profile.pdf' }],
    },
    {
      label: 'Auditing standards',
      text: 'The New Zealand auditing and assurance standards of the XRB, converged with the International Standards on Auditing.',
      sources: [IFAC_NZ],
    },
    {
      label: 'Who may carry out a statutory audit',
      text: 'Licensed auditors in registered audit firms. The licences are given by the accredited bodies, Chartered Accountants Australia and New Zealand (through NZICA) and CPA Australia.',
      sources: [FMA_BODIES, IFAC_NZ],
    },
  ],
}

/** Every country researched, in hub order. */
export const COUNTRIES: readonly Country[] = [UK, ETHIOPIA, UNITED_STATES, CANADA, AUSTRALIA, IRELAND, NEW_ZEALAND, SINGAPORE, INDIA, SOUTH_AFRICA, KENYA, NIGERIA]

/** The countries the Country Guide shows: those Accounting Body owns. The Country Guide is global and Accounting Body's
 * (D653); EthioTax, already the Ethiopia platform, has none (D652). */
export function shownCountries(): Country[] {
  return COUNTRIES.filter(c => c.owner === 'accountingbody')
}

/** The shown countries in the menu's two columns; every one stands in exactly one. */
const AFRICA_AND_ASIA = ['ET', 'KE', 'NG', 'ZA', 'IN', 'SG']
export function countryGroups(): { title: string; countries: Country[] }[] {
  const there = (c: Country) => AFRICA_AND_ASIA.includes(c.code)
  return [
    { title: 'Europe, Americas, Oceania', countries: shownCountries().filter(c => !there(c)) },
    { title: 'Africa and Asia', countries: shownCountries().filter(there) },
  ]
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
