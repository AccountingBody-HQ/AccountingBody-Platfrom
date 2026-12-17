// lib/eticpa-modules.ts — the nine ETICPA ATQ modules (W3-6). One list, read by
// components/eticpa/ModulePage.tsx; each module page under app/study/eticpa/atq
// is a thin wrapper. The texts are the pages' own texts, moved here unchanged.
// kind: 'l1' and 'l2' have a course and a mock exam (the two existing page
// designs of Level 1 and Level 2); 'empty' has its topics and no notes yet.

export type EticpaModuleKind = 'l1' | 'l2' | 'empty'
export type EticpaLink = { label: string; href: string }
export type EticpaTopic = { name: string; slug: string }

export interface EticpaModule {
  level: 'level-1' | 'level-2'
  slug: string
  /** the short name (screen-reader text on the course button) */
  name: string
  /** the full name shown on the page */
  title: string
  kind: EticpaModuleKind
  description: string
  outcomes: readonly string[]
  /** the overview sentence: lead + "ATQ Level N" + rest */
  overviewLead: string
  overviewRest: string
  courseSlug?: string
  /** l1 only: the end of the course-structure line */
  pathTail?: string
  /** l1 only: the line under the mock exam button */
  mockFootnote?: string
  /** empty only */
  topics?: readonly EticpaTopic[]
  prev: EticpaLink
  next: EticpaLink
}

export const ETICPA_MODULES: readonly EticpaModule[] = [
  {
    level: 'level-1',
    slug: 'introduction-to-accounting',
    name: 'Introduction to Accounting',
    title: 'Introduction to Accounting',
    kind: 'l1',
    description: 'Master the core principles that underpin all of accounting. This module builds your understanding of the accounting equation, double-entry bookkeeping, and the preparation of basic financial statements — the essential foundation for every ETICPA qualification.',
    outcomes: [
      'Explain the accounting equation and its application to business transactions',
      'Record transactions using the double-entry bookkeeping system',
      'Prepare a trial balance from a set of ledger accounts',
      'Produce basic financial statements including the income statement and balance sheet',
      'Apply key accounting concepts and standards to practical scenarios',
    ],
    overviewLead: 'Introduction to Accounting is the foundation module of ',
    overviewRest: '. It establishes the core principles that every accounting professional must master before progressing to more advanced study.',
    courseSlug: 'eticpa-atq-l1-introduction-to-accounting',
    pathTail: 'structured as a progressive course from foundations to financial statements.',
    mockFootnote: 'More questions are added automatically as new practice sets are published.',
    prev: { label: 'Back to Level 1', href: '/study/eticpa/atq/level-1' },
    next: { label: 'Next: Cost Accounting', href: '/study/eticpa/atq/level-1/cost-accounting' },
  },
  {
    level: 'level-1',
    slug: 'cost-accounting',
    name: 'Cost Accounting',
    title: 'Cost Accounting',
    kind: 'l1',
    description: 'Understand how businesses classify, measure and manage costs. This module develops your ability to apply costing methods, analyse cost behaviour and use cost information to support business decision-making — essential skills for any finance professional.',
    outcomes: [
      'Classify costs by nature, function and behaviour',
      'Apply job costing, batch costing and process costing to practical scenarios',
      'Distinguish between marginal and absorption costing approaches',
      'Perform cost-volume-profit analysis to support business decisions',
      'Prepare functional budgets and analyse variances against standard costs',
    ],
    overviewLead: 'Cost Accounting is the second module of ',
    overviewRest: '. It equips you with the tools to understand how costs behave, how they are recorded, and how cost data drives strategic decisions in any business environment.',
    courseSlug: 'eticpa-atq-l1-cost-accounting',
    pathTail: 'structured as a progressive course from cost foundations to variance analysis.',
    mockFootnote: 'Questions are added automatically as new practice sets are published.',
    prev: { label: 'Back to Level 1', href: '/study/eticpa/atq/level-1' },
    next: { label: 'Next: Business Skills', href: '/study/eticpa/atq/level-1/business-skills' },
  },
  {
    level: 'level-1',
    slug: 'business-skills',
    name: 'Business Skills',
    title: 'Business Skills',
    kind: 'empty',
    description: 'Develop the professional competencies that every finance professional needs to succeed in the modern workplace. This module covers communication, workplace effectiveness, IT in finance, ethics and personal development — the skills that turn technical knowledge into professional excellence.',
    outcomes: [
      'Communicate effectively in a professional finance environment',
      'Demonstrate workplace competencies expected of a finance technician',
      'Use IT tools effectively to support finance functions',
      'Apply ethical principles and professional behaviour in the workplace',
      'Manage personal effectiveness and continuous professional development',
    ],
    overviewLead: 'Business Skills is the third module of ',
    overviewRest: '. It focuses on the professional and interpersonal competencies that complement technical accounting knowledge — the skills employers consistently rate as critical for finance professionals.',
    topics: [
      { name: 'Professional Communication', slug: 'professional-communication' },
      { name: 'Workplace Competencies', slug: 'workplace-competencies' },
      { name: 'IT in Finance', slug: 'it-in-finance' },
      { name: 'Ethics & Professional Behaviour', slug: 'ethics-and-professional-behaviour' },
      { name: 'Personal Effectiveness', slug: 'personal-effectiveness' },
    ],
    prev: { label: 'Cost Accounting', href: '/study/eticpa/atq/level-1/cost-accounting' },
    next: { label: 'Next: Business Law', href: '/study/eticpa/atq/level-1/ethiopian-business-law' },
  },
  {
    level: 'level-1',
    slug: 'ethiopian-business-law',
    name: 'Ethiopian Business Law',
    title: 'Ethiopian Business Law',
    kind: 'empty',
    description: 'Understand the legal framework that governs business and finance in Ethiopia. This module covers Ethiopian commercial law, contract law, business organisations, employment law and the regulatory environment — essential knowledge for any finance professional operating in or with Ethiopia.',
    outcomes: [
      'Explain the key principles of Ethiopian commercial law and their application to business',
      'Identify the essential elements of a valid contract under Ethiopian law',
      'Distinguish between different forms of business organisation in Ethiopia',
      'Apply Ethiopian employment law principles to workplace scenarios',
      'Navigate the regulatory framework governing financial practice in Ethiopia',
    ],
    overviewLead: 'Ethiopian Business Law is the fourth and final module of ',
    overviewRest: '. It provides the legal grounding that every finance professional needs to operate confidently and compliantly within the Ethiopian business environment.',
    topics: [
      { name: 'Ethiopian Commercial Law', slug: 'ethiopian-commercial-law' },
      { name: 'Contract Law', slug: 'contract-law' },
      { name: 'Business Organisations', slug: 'business-organisations' },
      { name: 'Employment Law', slug: 'employment-law' },
      { name: 'Regulatory Framework', slug: 'regulatory-framework' },
    ],
    prev: { label: 'Business Skills', href: '/study/eticpa/atq/level-1/business-skills' },
    next: { label: 'Next: ATQ Level 2', href: '/study/eticpa/atq/level-2' },
  },
  {
    level: 'level-2',
    slug: 'financial-accounting',
    name: 'Financial Accounting',
    title: 'Financial Accounting',
    kind: 'l2',
    description: 'Develop advanced financial reporting skills under IFRS. Prepare and interpret complete financial statements, apply accounting standards, and produce consolidated group accounts — preparing you for senior technician roles in any Ethiopian organisation.',
    outcomes: [
      'Prepare financial statements under IFRS and applicable accounting standards',
      'Account for company transactions including share capital, dividends and reserves',
      'Produce consolidated financial statements for group entities',
      'Apply financial reporting and disclosure requirements to practical scenarios',
      'Interpret financial statements to assess the performance and position of an organisation',
    ],
    overviewLead: 'Financial Accounting is the first module of ',
    overviewRest: '. It advances your technical reporting skills beyond the foundations of Level 1 — covering the full preparation of financial statements, accounting standards and consolidated group accounts under IFRS.',
    courseSlug: 'eticpa-atq-level-2-financial-accounting',
    prev: { label: 'ATQ Level 2', href: '/study/eticpa/atq/level-2' },
    next: { label: 'Management Accounting', href: '/study/eticpa/atq/level-2/management-accounting' },
  },
  {
    level: 'level-2',
    slug: 'management-accounting',
    name: 'Management Accounting',
    title: 'Management Accounting',
    kind: 'l2',
    description: 'Master the tools that drive business performance. Prepare budgets, analyse variances, measure performance and produce management reports that support strategic decision-making in Ethiopian organisations.',
    outcomes: [
      'Prepare budgets and forecasts for planning and control purposes',
      'Calculate and interpret variances to support performance management',
      'Apply performance measurement frameworks to assess organisational effectiveness',
      'Use management accounting information to support business decision-making',
      'Prepare management reports that communicate financial information clearly',
    ],
    overviewLead: 'Management Accounting is the second module of ',
    overviewRest: '. It focuses on the internal use of financial information — giving you the tools to plan, control and improve organisational performance through budgeting, analysis and reporting.',
    courseSlug: 'eticpa-atq-level-2-management-accounting',
    prev: { label: 'Financial Accounting', href: '/study/eticpa/atq/level-2/financial-accounting' },
    next: { label: 'Assurance & Controls', href: '/study/eticpa/atq/level-2/assurance-controls-ethics' },
  },
  {
    level: 'level-2',
    slug: 'assurance-controls-ethics',
    name: 'Assurance, Controls & Ethics',
    title: 'Assurance, Controls & Ethics',
    kind: 'l2',
    description: 'Understand the external audit process from acceptance to reporting. Evaluate internal control systems, apply professional ethics, and develop the audit judgement required for the ETICPA ATQ Level 2 qualification.',
    outcomes: [
      'Explain the purpose of external audit and the regulatory framework governing auditors',
      'Apply professional ethics and independence requirements in practice',
      'Identify and assess audit risk and plan an audit engagement',
      'Evaluate internal control systems and identify weaknesses',
      'Gather and evaluate audit evidence using tests of controls and substantive procedures',
      'Complete the audit and communicate findings through the auditor\'s report',
    ],
    overviewLead: 'Assurance, Controls & Ethics is the third module of ',
    overviewRest: '. It introduces the external audit process, internal control evaluation, and the professional ethics framework that underpins all assurance work.',
    courseSlug: 'eticpa-atq-level-2-assurance-controls-ethics',
    prev: { label: 'Management Accounting', href: '/study/eticpa/atq/level-2/management-accounting' },
    next: { label: 'Ethiopian Taxation', href: '/study/eticpa/atq/level-2/ethiopian-taxation' },
  },
  {
    level: 'level-2',
    slug: 'ethiopian-taxation',
    name: 'Ethiopian Taxation',
    title: 'Ethiopian Taxation',
    kind: 'empty',
    description: 'Master the Ethiopian tax system from the ground up. This module covers tax administration by the Ministry of Revenues, income tax for individuals and businesses, VAT, customs duty and other taxes — giving you the technical expertise to handle tax compliance for any Ethiopian entity with confidence.',
    outcomes: [
      'Explain the structure of Ethiopian tax administration under the Ministry of Revenues and the Ethiopian Customs Commission',
      'Calculate income tax liabilities for individuals under Ethiopian law',
      'Compute business income tax and apply relevant reliefs and exemptions',
      'Apply VAT rules to transactions involving Ethiopian businesses',
      'Identify customs duties and other taxes applicable to Ethiopian operations',
    ],
    overviewLead: 'Ethiopian Taxation is the fourth module of ',
    overviewRest: '. It provides comprehensive coverage of the Ethiopian tax system — equipping you to handle all aspects of tax compliance for individuals, businesses and organisations operating in Ethiopia.',
    topics: [
      { name: 'Tax Administration (Ministry of Revenues)', slug: 'erca-and-tax-administration' },
      { name: 'Income Tax — Individuals', slug: 'income-tax-individuals' },
      { name: 'Income Tax — Business', slug: 'income-tax-business' },
      { name: 'Value Added Tax', slug: 'value-added-tax' },
      { name: 'Customs & Other Taxes', slug: 'customs-and-other-taxes' },
    ],
    prev: { label: 'Assurance, Controls & Ethics', href: '/study/eticpa/atq/level-2/assurance-controls-ethics' },
    next: { label: 'Next: Public Sector Accounting', href: '/study/eticpa/atq/level-2/ethiopian-public-sector-accounting' },
  },
  {
    level: 'level-2',
    slug: 'ethiopian-public-sector-accounting',
    name: 'Public Sector Accounting',
    title: 'Ethiopian Public Sector Accounting',
    kind: 'empty',
    description: 'Develop specialist expertise in Ethiopian government finance. This module covers public financial management, government accounting standards, budget execution, public sector audit and accountability — essential knowledge for finance professionals working in or with Ethiopian public institutions.',
    outcomes: [
      'Explain the framework of public financial management in Ethiopia',
      'Apply government accounting standards to public sector financial reporting',
      'Account for budget execution and produce public sector financial reports',
      'Describe the role and scope of public sector audit in Ethiopia',
      'Apply accountability and transparency principles to public sector finance',
    ],
    overviewLead: 'Ethiopian Public Sector Accounting is the fifth and final module of ',
    overviewRest: '. It provides specialist knowledge of government finance — covering the unique standards, frameworks and accountability requirements that govern public sector financial management in Ethiopia.',
    topics: [
      { name: 'Public Financial Management', slug: 'public-financial-management' },
      { name: 'Government Accounting Standards', slug: 'government-accounting-standards' },
      { name: 'Budget Execution & Reporting', slug: 'budget-execution-and-reporting' },
      { name: 'Public Sector Audit', slug: 'public-sector-audit' },
      { name: 'Accountability & Transparency', slug: 'accountability-and-transparency' },
    ],
    prev: { label: 'Ethiopian Taxation', href: '/study/eticpa/atq/level-2/ethiopian-taxation' },
    next: { label: 'Back to ETICPA Hub', href: '/study/eticpa' },
  },
]

export function findEticpaModule(slug: string): EticpaModule {
  const m = ETICPA_MODULES.find(x => x.slug === slug)
  if (!m) throw new Error(`unknown ETICPA module: ${slug}`)
  return m
}

export function levelNumber(m: EticpaModule): '1' | '2' {
  return m.level === 'level-1' ? '1' : '2'
}

/** 'Level 1 — Foundation Technician' / 'Level 2 — Advanced Technician' */
export function levelTitle(m: EticpaModule): string {
  return m.level === 'level-1' ? 'Level 1 — Foundation Technician' : 'Level 2 — Advanced Technician'
}

/** The modules of the same level that have a course and a mock exam, as one phrase ("A and B", "A, B and C"). */
export function readyModulesPhrase(level: EticpaModule['level']): string {
  const names = ETICPA_MODULES.filter(m => m.level === level && m.kind !== 'empty').map(m => m.title)
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
