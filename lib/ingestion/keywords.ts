// ─────────────────────────────────────────────────────────────────────────────
// ACCOUNTING & FINANCE KEYWORD TAXONOMY
// Single source of truth for all keyword logic across the platform.
//
// Structure:
//   KEYWORD_TAXONOMY        — organised by category, for future AI/search use
//   ACCOUNTING_FINANCE_KEYWORDS — flat array for relevance filtering
//   PROVIDER_QUERY_KEYWORDS — curated subset for API provider query terms
//
// To add a term: add it to the correct category in KEYWORD_TAXONOMY.
// It will automatically flow into both derived exports.
// Never hardcode keywords anywhere else.
// ─────────────────────────────────────────────────────────────────────────────

export const KEYWORD_TAXONOMY = {

  // ── Qualifications — global ───────────────────────────────────────────────
  qualifications_global: [
    'ACA', 'ACCA', 'CIMA', 'CPA', 'CFA', 'ICAEW', 'ICAS',
    'AAT', 'ATT', 'CTA', 'CIOT', 'CIA', 'CMA', 'CGMA',
    'CIPFA', 'CFE', 'CGA', 'ACAG',
    'chartered accountant', 'chartered certified accountant',
    'qualified accountant', 'part qualified', 'newly qualified',
    'finalist', 'ACA qualified', 'ACCA qualified', 'CIMA qualified',
    'ACA studier', 'ACCA studier', 'CIMA studier',
    'AAT qualified', 'ATT qualified', 'CTA qualified',
    'ICAEW member', 'ACCA affiliate',
  ],

  // ── Qualifications — African & regional ───────────────────────────────────
  qualifications_regional: [
    'ICPAK', 'ICAN', 'ETICPA', 'SAICA', 'ICAZ', 'NBAA',
    'ICPAU', 'ICPA', 'ICPAM', 'ISCA', 'ICAI',
  ],

  // ── Core role titles ──────────────────────────────────────────────────────
  roles_core: [
    'accountant', 'auditor', 'bookkeeper', 'comptroller', 'controller',
    'treasurer', 'actuary', 'underwriter', 'analyst',
    'financial accountant', 'group accountant', 'senior accountant',
    'junior accountant', 'staff accountant', 'assistant accountant',
    'accounts assistant', 'finance assistant', 'accounting assistant',
    'finance officer', 'finance executive', 'finance coordinator',
    'finance administrator', 'finance clerk', 'accounts clerk',
    'billing clerk', 'ledger clerk', 'purchase ledger clerk',
    'sales ledger clerk',
    'accounts senior', 'accounts supervisor',
    'accounts coordinator', 'accounts administrator',
    'accounts operations', 'accounts technician', 'bursar',
    'school bursar', 'accounts lead',
    'accounting technician', 'accounting clerk',
    'accounting associate', 'accounting coordinator',
    'accounting specialist', 'accounting analyst',
    'accounting supervisor', 'accounting manager',
    'accounting and operations', 'accounting and tax',
    'accounting and reporting', 'accounting operations',
  ],

  // ── Seniority & leadership ────────────────────────────────────────────────
  roles_senior: [
    'CFO', 'chief financial officer', 'finance director', 'FD',
    'financial controller', 'group financial controller',
    'chief accountant', 'head of finance', 'director of finance',
    'director of accounting', 'head of accounting',
    'VP finance', 'VP FP&A', 'group finance director',
    'deputy CFO', 'associate director finance', 'finance lead',
    'controllership', 'head of controllership', 'group controller',
    'regional controller', 'divisional accountant', 'regional accountant',
    'head of tax', 'head of treasury', 'head of audit',
    'head of reporting', 'head of FP&A', 'head of commercial finance',
    'finance manager', 'accounts manager', 'finance business partner',
    'finance partner', 'business partnering',
    'financial director', 'financial control',
    'head of financial control', 'finance and operations director',
    'finance operations director', 'director of financial control',
    'manager, accounting', 'director, accounting',
    'manager, tax', 'director, tax', 'manager, finance',
    'director, finance', 'vice president, tax',
    'vice president, audit', 'vice president, finance',
    'financial manager', 'corporate finance',
    'vice president - audit', 'vice president - tax',
    'vice president - finance', 'manager of accounting',
    'manager of finance', 'director of corporate',
    'manager of tax', 'director of tax',
  ],

  // ── Audit & assurance ─────────────────────────────────────────────────────
  roles_audit: [
    'external auditor', 'internal auditor', 'audit manager',
    'audit senior', 'audit assistant', 'audit associate',
    'audit director', 'senior auditor', 'audit partner',
    'statutory audit', 'assurance', 'forensic accountant',
    'forensic accounting', 'forensic audit', 'fraud examiner',
    'internal audit', 'external audit',
    'audit supervisor', 'audit coordinator', 'audit intern',
    'audit professional', 'audit services', 'IT audit',
    'audit specialist',
  ],

  // ── Tax ───────────────────────────────────────────────────────────────────
  roles_tax: [
    'tax accountant', 'tax manager', 'tax director', 'tax analyst',
    'tax adviser', 'tax advisor', 'tax consultant', 'tax specialist',
    'tax associate', 'tax partner', 'tax compliance', 'tax planning',
    'tax reporting', 'VAT', 'VAT manager', 'VAT accountant',
    'VAT analyst', 'transfer pricing', 'corporate tax', 'personal tax',
    'indirect tax', 'direct tax', 'international tax',
    'private client tax', 'tax and consulting', 'audit and tax',
    'tax consulting', 'tax technology', 'tax advisory',
    'trust and tax', 'tax accounts', 'trust tax',
    'trust accountant', 'trust manager', 'private client',
    'tax and accounting', 'corporate tax manager', 'tax senior',
    'tax intern',
  ],

  // ── Financial reporting & technical ───────────────────────────────────────
  roles_reporting: [
    'financial reporting', 'financial reporting manager',
    'group reporting', 'statutory reporting', 'management reporting',
    'consolidation', 'statutory accounts', 'annual report',
    'technical accountant', 'consolidation accountant',
    'group financial accountant', 'reporting accountant',
    'financial reporting analyst', 'financial reporting manager',
    'IFRS', 'UK GAAP', 'US GAAP', 'GAAP', 'FRS102',
    'revenue recognition', 'lease accounting',
    'reporting manager', 'reporting analyst',
    'external reporting', 'internal reporting',
    'client reporting', 'capital reporting',
    'regulatory reporting manager', 'reporting specialist',
    'finance reporting',
    'capital management', 'international reporting',
    'group financial reporting',
  ],

  // ── FP&A & commercial ─────────────────────────────────────────────────────
  roles_fpa: [
    'FP&A', 'financial planning', 'financial planning and analysis',
    'FP&A analyst', 'FP&A manager', 'FP&A director',
    'budgeting', 'forecasting', 'planning and analysis',
    'commercial finance', 'commercial analyst', 'commercial accountant',
    'commercial finance manager', 'finance analyst', 'financial analyst',
    'business analyst', 'finance business partner',
    'P&L', 'profit and loss', 'variance analysis',
    'finance process', 'finance ops',
    'financial operations analyst',
  ],

  // ── Treasury & cash ───────────────────────────────────────────────────────
  roles_treasury: [
    'treasury', 'treasurer', 'treasury analyst', 'treasury manager',
    'treasury accountant', 'treasury director', 'head of treasury',
    'cash management', 'cash flow', 'liquidity', 'foreign exchange',
    'FX', 'hedging', 'working capital',
  ],

  // ── Transactional finance ─────────────────────────────────────────────────
  roles_transactional: [
    'accounts payable', 'accounts receivable', 'AP', 'AR',
    'credit control', 'credit controller', 'credit manager',
    'billing', 'invoicing', 'purchase ledger', 'sales ledger',
    'general ledger', 'GL accountant', 'AR analyst', 'AP analyst',
    'AR manager', 'AP manager', 'payroll', 'payroll manager',
    'payroll accountant', 'payroll specialist', 'payroll administrator',
    'payroll officer', 'payroll analyst', 'expenses',
    'collections analyst', 'collections manager', 'debtor management',
    'fixed assets', 'fixed asset accountant', 'capex', 'opex',
    'capex accountant', 'WIP accountant', 'reconciliation',
    'billings manager', 'billings analyst', 'billings specialist',
    'invoicing manager', 'revenue operations analyst',
  ],

  // ── Cost & management accounting ──────────────────────────────────────────
  roles_cost: [
    'cost accountant', 'cost accounting', 'cost analyst',
    'cost controller', 'cost manager', 'management accountant',
    'management accounts', 'management accounting',
    'management reporting', 'costing', 'standard costing',
    'product costing', 'project accounting', 'project accountant',
    'project finance',
  ],

  // ── Fund & investment accounting ──────────────────────────────────────────
  roles_fund: [
    'fund accountant', 'fund accounting', 'fund administrator',
    'investment accountant', 'portfolio accountant',
    'NAV', 'net asset value', 'hedge fund', 'private equity',
    'venture capital', 'asset management', 'wealth management',
    'portfolio analyst', 'portfolio manager', 'investment analyst',
    'equity analyst', 'financial modelling', 'financial modeling',
    'valuation analyst', 'valuation manager',
    'mergers and acquisitions', 'M&A analyst', 'deal analyst',
    'transaction services', 'due diligence', 'corporate finance analyst',
    'fund administration', 'fund administration specialist',
    'fund operations', 'fund reporting', 'valuations director',
    'valuations manager', 'forex trader', 'FX trader',
    'structured finance', 'pension risk transfer',
    'pricing manager', 'pricing analyst',
  ],

  // ── Risk & compliance ─────────────────────────────────────────────────────
  roles_risk: [
    'financial risk', 'risk analyst', 'risk manager',
    'compliance', 'compliance officer', 'compliance manager',
    'compliance analyst', 'regulatory reporting',
    'financial crime', 'AML', 'AML analyst', 'anti-money laundering',
    'KYC', 'KYC analyst', 'SOX', 'Sarbanes-Oxley',
    'internal controls', 'COSO', 'credit risk', 'market risk',
    'operational risk', 'enterprise risk',
    'credit portfolio', 'portfolio management', 'credit analyst',
  ],

  // ── Systems & ERP ─────────────────────────────────────────────────────────
  software: [
    'SAP', 'SAP finance', 'SAP FICO', 'Oracle', 'Oracle finance',
    'Oracle financials', 'Xero', 'Xero accountant',
    'QuickBooks', 'QuickBooks accountant', 'Sage', 'Sage accountant',
    'Sage Intacct', 'NetSuite', 'NetSuite accountant', 'Workday',
    'Dynamics', 'D365', 'Dynamics 365 finance', 'Dynamics finance',
    'Power BI', 'Hyperion', 'OneStream', 'Anaplan', 'Cognos', 'TM1',
    'BlackLine', 'Concur', 'Coupa', 'ERP', 'ERP finance',
    'ERP consultant', 'ERP analyst', 'systems accountant',
    'finance systems', 'accounting software', 'cloud accounting',
  ],

  // ── Sector & employer type ────────────────────────────────────────────────
  sectors: [
    'Big Four', 'Big 4', 'mid-tier', 'practice', 'industry',
    'financial services', 'banking', 'retail banking',
    'investment banking', 'commercial banking', 'insurance', 'fintech',
    'real estate', 'property', 'retail', 'manufacturing',
    'public sector', 'charity', 'not for profit', 'NFP',
    'professional services', 'energy finance', 'oil and gas finance',
    'shipping finance', 'aviation finance', 'media finance',
    'film finance', 'tech finance', 'healthcare finance',
    'pharma finance', 'construction finance', 'retail finance',
    'hospitality finance', 'real estate finance', 'property accountant',
    'property finance', 'charity accountant', 'charity finance',
    'NGO finance', 'third sector finance', 'public finance',
    'local government finance', 'NHS finance',
    'actuarial analyst', 'actuarial consultant',
    'pension accountant', 'pension administrator', 'pensions finance',
    'shared services', 'finance shared services', 'GBS finance',
    'Grant Thornton', 'BDO', 'RSM', 'Mazars',
  ],

  // ── Practice & outsourced ─────────────────────────────────────────────────
  practice: [
    'practice accountant', 'public practice', 'accounting practice',
    'accounts preparation', 'bookkeeping service', 'outsourced accounting',
    'outsourced CFO', 'fractional CFO', 'virtual CFO',
    'interim finance director', 'interim financial controller',
    'interim CFO', 'interim accountant', 'finance contract',
    'accounting contract', 'interim finance', 'locum accountant',
    'audit partner', 'tax partner', 'practice manager',
  ],

  // ── Emerging & specialist ─────────────────────────────────────────────────
  emerging: [
    'ESG reporting', 'sustainability reporting', 'carbon accounting',
    'crypto accounting', 'digital assets finance', 'revenue operations',
    'finance transformation', 'financial operations',
    'finance operations', 'insolvency', 'restructuring',
    'forensic account', 'pension accountant', 'pensions administrator', 'reconciliations',
    // IM2: titles that the sources sent and the list did not know (the refusals of 2 January 2027)
    'SEC reporting', 'credit and collections', 'collections officer', 'collections specialist', 'technical accounting', 'financial close', 'forensic auditing',
  ],

  // ── Study & graduate ──────────────────────────────────────────────────────
  graduate: [
    'finance graduate', 'accounting graduate', 'finance trainee',
    'accounting trainee', 'finance apprentice', 'accounting apprentice',
    'graduate scheme', 'school leaver', 'finance internship',
    'accounting internship',
  ],

} as const

// ─────────────────────────────────────────────────────────────────────────────
// DERIVED EXPORTS — do not edit these directly, edit KEYWORD_TAXONOMY above
// ─────────────────────────────────────────────────────────────────────────────

// Flat array of every keyword — used for relevance filtering.
// Deduplicated: a term can legitimately sit in two taxonomy categories
// (e.g. "treasurer" in roles_core and roles_treasury), but the derived
// list must hold each distinct keyword once — otherwise validate.ts's
// two-hit description rule can be satisfied by a single mention of one
// duplicated term. Array.from(new Set(...)) not [...set] — the latter
// raises TS2802 under this repo's compile target.
export const ACCOUNTING_FINANCE_KEYWORDS: string[] = Array.from(
  new Set(Object.values(KEYWORD_TAXONOMY).flat())
)

// RL1: words of the taxonomy that stand in the adverts of every trade ("retail", "SAP", "compliance", "analyst"). Alone they
// say nothing of the role, so they count only beside a word of accounting or finance (lib/ingestion/validate.ts).
// The whole software and sector lists are of this kind, but for the terms that name accounting or finance themselves.
const NAMES_FINANCE = /account|financ|audit|tax|actuar|pension|investment banking|bdo|rsm|mazars|grant thornton|big (?:four|4)/i
export const WIDE_KEYWORDS: ReadonlySet<string> = new Set<string>([
  ...[...KEYWORD_TAXONOMY.software, ...KEYWORD_TAXONOMY.sectors].filter(k => !NAMES_FINANCE.test(k)),
  'financial services',
  // short forms that mean other things elsewhere
  'ATT', 'CIA', 'CFE', 'CGA', 'ACAG', 'CMA', 'FD', 'AP', 'AR', 'NAV', 'FX', 'ICPA', 'ISCA', 'ICAN', 'finalist', 'part qualified',
  // titles of every department
  'analyst', 'controller', 'business analyst', 'business partnering', 'director of corporate', 'practice manager', 'reporting manager',
  'reporting analyst', 'reporting specialist', 'internal reporting', 'external reporting', 'client reporting', 'capital reporting',
  'international reporting', 'management reporting', 'regional controller', 'pricing manager', 'pricing analyst', 'cost manager', 'cost controller',
  'commercial analyst', 'revenue operations', 'revenue operations analyst', 'trust manager', 'private client', 'collections manager', 'collections officer', 'collections specialist',
  'planning and analysis', 'billings manager', 'billings specialist', 'graduate scheme', 'school leaver',
  // things that every business does
  'compliance', 'compliance officer', 'compliance manager', 'compliance analyst', 'risk manager', 'risk analyst', 'operational risk', 'enterprise risk',
  'annual report', 'consolidation', 'assurance', 'budgeting', 'forecasting', 'P&L', 'profit and loss', 'costing', 'expenses', 'billing', 'invoicing',
  'cash flow', 'due diligence', 'asset management', 'portfolio management', 'portfolio manager', 'capital management', 'restructuring', 'private equity',
  'venture capital', 'valuation manager', 'payroll',
])

// RL1: a title of another trade. Asked only when the title names nothing of accounting or finance: then the description, in
// which a seller of accounting software names every finance team he calls on, must not bring it in.
export const OTHER_TRADE = new RegExp('\\b(?:' + [
  'sales', 'account (?:executive|manager|director|management|lead|supervisor|handler|co-?ordinator|representative|partner)', 'key accounts?', 'business development', 'demand generation', 'marketing', 'marketer', 'brand', 'content', 'copywriter', 'video', 'social media', 'seo', 'growth',
  'customer (?:success|service|support|experience)', 'call centre', 'call center', 'receptionist', 'public relations', 'communications', 'events?',
  'engineer(?:ing)?', 'developer', 'software', 'devops', 'architect', 'programmer', 'data scientist', 'machine learning', 'designer', 'ux', 'product (?:manager|owner|designer|marketing)', 'scrum', 'it support', 'helpdesk', 'cyber ?security', 'network',
  'recruiter', 'recruitment', 'talent', 'human resources', 'hr', 'people (?:partner|operations|manager)', 'learning and development', 'trainer',
  'procurement', 'buyer', 'purchasing', 'supply chain', 'logistics', 'warehouse', 'driver', 'transport', 'fleet', 'mechanic', 'technician', 'electrician', 'plumber', 'welder', 'joiner', 'carpenter', 'installer', 'maintenance', 'facilities', 'cleaner', 'housekeep\\w*', 'caretaker', 'security (?:guard|officer)',
  'nurse', 'nursing', 'doctor', 'dentist', 'dental', 'pharmac\\w+', 'physio\\w*', 'therapist', 'clinical', 'medical', 'care (?:assistant|worker|home)', 'carer', 'support worker', 'social worker', 'midwife', 'radiograph\\w*', 'veterinary',
  'teacher', 'teaching', 'tutor', 'lecturer', 'nursery', 'childcare', 'chef', 'cook', 'kitchen', 'waiter', 'waitress', 'barista', 'bar staff', 'hotel', 'restaurant',
  'store (?:manager|assistant)', 'shop', 'merchandis\\w+', 'cashier', 'retail assistant', 'estate agent', 'lettings?', 'surveyor', 'solicitor', 'lawyer', 'paralegal', 'legal counsel', 'attorney', 'legal',
  'construction', 'site manager', 'quantity surveyor', 'document controller', 'production', 'quality (?:assurance|control)', 'laborator\\w+', 'scientist', 'chemist', 'health and safety', 'environmental', 'farm', 'gardener', 'personal trainer', 'stylist', 'hairdresser', 'beautician',
].join('|') + ')\\b', 'i')

// RL2: titles that are another trade even when they name ours ("Payroll Software Engineer", "Finance Recruiter", "Insolvency
// Solicitor"): asked first. Every other title that names both ("Finance & HR Officer", "Accounts and Sales Administrator")
// is decided by its description.
export const OTHER_TRADE_OUTRIGHT = new RegExp('\\b(?:' + [
  'sales (?:manager|executive|representative|rep|advis[eo]r|director|lead|consultant|specialist|associate|agent|development)', '(?:head|director|vp) of sales', 'telesales', 'inside sales', 'account executive', 'business development', '(?:head|director|vp) of marketing', 'digital marketing', 'marketing (?:manager|executive|director|officer|assistant|specialist|lead|coordinator|analyst)', 'product (?:manager|owner|designer|marketing)',
  'software (?:account|sales|test\\w*|architect|support|implementation)', 'engineer', 'developer', 'devops', 'programmer', 'architect', 'data scientist', 'machine learning', 'scrum',
  'recruiter', 'recruitment (?:consultant|manager|partner|coordinator|resourcer|specialist|advis[eo]r|lead)', 'talent acquisition', 'solicitor', 'lawyer', 'paralegal', 'attorney', 'legal counsel', 'nurse', 'teacher', 'driver',
  // FN1: auditors and compliance officers of other things than money
  // (SM1, WR1: also with words of that trade between: "Clinical Coding Auditor", "Health and Safety Lead Auditor", "ISO 27001 Lead Auditor". A senior, internal or group auditor in such a trade is ours.)
  '(?:night|food|safety|environmental|clinical|energy|quality|iso)(?: (?:lead|coding|health|hygiene|safety|environmental|quality|compliance|management|systems?|assurance|control|trials?|efficiency|standards|documentation|stock|records|[\\d:-]+)){0,3} audit(?:or|ors|ing)?', 'quality (?:assurance|control|management)', 'food safety',
  '(?:trade|fleet|building|fire|gas|electrical|housing|vehicle|transport|technical|environmental|site|health and safety) compliance',
].join('|') + ')\\b', 'i')

// FN1: our own role, as the first words of a title. "Management Accountant - Property Developer" names the employer's trade after
// the role; "Recruitment Consultant - Accountancy & Finance" names another trade's role first.
export const OUR_ROLE = new RegExp('\\b(?:' + [
  'accountants?', 'book ?keepers?', 'auditors?', 'financial controller', 'credit controller', 'treasurer', 'actuar(?:y|ies)',
  // SM1: in the singular, "account" is mostly a seller's customer ("Account Lead", "Key Account Specialist").
  'account (?:clerk|assistant|officer)',
  '(?:finance|financial|accounts|accounting|accountancy|tax|vat|audit|payroll|treasury|credit|ledger|fp and a)\\b(?: \\S+){0,2} (?:manager|director|officer|assistant|analyst|clerk|administrator|business partner|partner|lead|specialist|supervisor|advis[eo]r|trainee|associate|controller)',
].join('|') + ')\\b', 'i')

// Curated subset for API provider query terms — roles and qualifications only.
// These are the terms sent as search queries to external APIs (Adzuna etc).
// Kept focused so API calls return precise, relevant results.
export const PROVIDER_QUERY_KEYWORDS: string[] = [
  ...KEYWORD_TAXONOMY.qualifications_global,
  ...KEYWORD_TAXONOMY.qualifications_regional,
  ...KEYWORD_TAXONOMY.roles_core,
  ...KEYWORD_TAXONOMY.roles_senior,
  ...KEYWORD_TAXONOMY.roles_audit,
  ...KEYWORD_TAXONOMY.roles_tax,
  ...KEYWORD_TAXONOMY.roles_reporting,
  ...KEYWORD_TAXONOMY.roles_fpa,
  ...KEYWORD_TAXONOMY.roles_treasury,
  ...KEYWORD_TAXONOMY.roles_transactional,
  ...KEYWORD_TAXONOMY.roles_cost,
  ...KEYWORD_TAXONOMY.roles_fund,
  ...KEYWORD_TAXONOMY.roles_risk,
]

// Curated keyword set for Adzuna API queries.
// These are sent as individual search terms to the Adzuna API.
// Adzuna fans out one API call per keyword, so this set must be
// broad enough for full coverage but focused enough to avoid
// rate limit exhaustion.
// Target: 50-80 high-signal, distinct terms that Adzuna returns
// different results for. Avoid near-duplicates that would return
// the same jobs.
export const ADZUNA_QUERY_KEYWORDS: string[] = [
  // Core roles
  'accountant', 'auditor', 'bookkeeper', 'treasurer', 'actuary',

  // Seniority
  'CFO', 'finance director', 'financial controller',
  'management accountant', 'assistant accountant',
  'finance manager', 'finance business partner',
  'head of finance', 'group accountant',

  // Audit
  'audit manager', 'internal auditor', 'external auditor',
  'forensic accountant',

  // Tax
  'tax accountant', 'tax manager', 'tax consultant',
  'VAT accountant', 'transfer pricing', 'corporate tax',

  // Reporting
  'financial reporting', 'consolidation accountant',
  'statutory accountant', 'management reporting',

  // FP&A
  'FP&A', 'financial planning', 'commercial finance',
  'financial analyst', 'finance analyst',

  // Treasury
  'treasury analyst', 'treasury manager', 'cash manager',

  // Transactional
  'accounts payable', 'accounts receivable', 'credit controller',
  'payroll manager', 'purchase ledger', 'sales ledger',
  'billing manager', 'cost accountant',

  // Fund & investment
  'fund accountant', 'investment accountant',
  'portfolio accountant',

  // Risk & compliance
  'compliance officer', 'risk analyst', 'AML analyst',
  'financial crime',

  // Qualifications — global
  'ACA', 'ACCA', 'CIMA', 'CPA', 'CFA', 'AAT', 'CIPFA',

  // Qualifications — African & regional
  'ICPAK', 'ICAN', 'SAICA', 'ICAZ',

  // Software (high signal for specialist roles)
  'SAP finance', 'Oracle finance', 'NetSuite accountant',

  // Sector
  'practice accountant', 'interim accountant',
  'outsourced accountant', 'fractional CFO',
]
