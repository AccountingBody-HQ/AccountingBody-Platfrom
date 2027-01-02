// RL1: which jobs the import takes for accounting and finance work.
import { existsSync, readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { ACCOUNTING_FINANCE_KEYWORDS, OTHER_TRADE, OTHER_TRADE_OUTRIGHT, WIDE_KEYWORDS } from './keywords'
import { explainRelevance, isRelevantByText } from './validate'

// What nearly every company writes about itself, and what the old rule took for finance: retail, SAP, compliance, expenses.
const ANY = 'We are a leading retail and insurance group. You will use SAP and Power BI, work with compliance, and your travel expenses are paid. Our industry is changing.'
const SELLS = 'You sell our platform to CFOs, finance directors, financial controllers and accounts payable teams. Experience with accounting software is a plus.'
const FIN = 'You report to the finance director, prepare the management accounts and work with the accounts payable team.'

describe('the title names accounting or finance: in, whatever the description says', () => {
  for (const t of ['Accountant', 'Tax Manager', 'Senior Auditor', 'Payroll Administrator', 'Accounts Payable Clerk', 'Finance Business Partner', 'FP&A Manager', 'Bookkeeper', 'Credit Controller', 'Fund Accountant', 'AML Analyst', 'Compliance Officer', 'Financial Analyst', 'Group Financial Controller', 'Billing Specialist', 'VAT Accountant', 'Actuary', 'Head of Treasury', 'Finance Systems Lead', 'Audit Trainee', 'Accounts Team Leader', 'Cost Controller', 'Tax Account Manager'])
    it(t, () => { expect(isRelevantByText(t, ANY)).toBe(true); expect(explainRelevance(t, '').decidedBy).toBe('title') })
})
describe('the title names another trade: out, also when the advert speaks of finance teams all over', () => {
  for (const t of ['Account Executive', 'Head of Sales', 'Demand Generation Manager', 'Video Content Producer', 'Head of Procurement', 'Software Engineer', 'Retail Store Manager', 'SAP Developer', 'Document Controller', 'Registered Nurse', 'Customer Success Manager', 'Talent Acquisition Partner', 'Insurance Sales Executive', 'Warehouse Operative - Industry', 'Product Designer', 'Legal Counsel', 'Motor Finance Sales Executive', 'Tax Software Account Manager'])
    it(t, () => { expect([isRelevantByText(t, ANY), isRelevantByText(t, SELLS)]).toEqual([false, false]) })
})
describe('RL2: a title that names our work and another trade', () => {
  for (const t of ['Tax Technician', 'Audit Technician, Public Sector']) it(`${t}: a firm's technician is ours`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Finance & HR Officer', 'Accounts and Sales Administrator', 'Finance/Procurement Lead', 'Finance, Facilities and Office Manager', 'Tax & Legal Manager'])
    it(`${t}: its description decides`, () => { expect([isRelevantByText(t, FIN), isRelevantByText(t, ANY)]).toEqual([true, false]) })
  for (const t of ['HR & Finance Officer', 'Pensions Administrator', 'Reconciliations Associate', 'Sales Ledger Clerk', 'Purchase Ledger and Sales Ledger Controller', 'FP&A Analyst, Supply Chain', 'Accountant / Office Manager', 'Payroll and HR Manager', 'Marketing Finance Business Partner', 'Finance Manager - Northern Recruitment Ltd'])
    it(`${t}: in by its title`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Payroll Software Engineer', 'Billing Systems Developer', 'Treasury Sales Manager', 'Insolvency Solicitor', 'CPA Marketing Manager', 'AML Product Manager', 'Food Safety Auditor', 'Quality Assurance Auditor', 'Trade Compliance Officer', 'Finance Recruiter', 'Recruitment Consultant - Accountancy & Finance'])
    it(`${t}: another trade, however much finance the advert names`, () => { expect([isRelevantByText(t, FIN), isRelevantByText(t, SELLS)]).toEqual([false, false]) })
  for (const t of ['Management Accountant - Property Developer', 'Financial Controller (Housing Developer)', 'Finance Manager - Clinical Services', 'Environmental Tax Manager', "Solicitor's Accounts Clerk", 'Legal Cashier', 'Senior Legal Cashier / Bookkeeper', 'Accounts Assistant | Software Engineer Firm', 'Payroll Manager, Driver Agency', 'Auditor: Nurse Agency', 'Finance Director, Recruitment Consultant Group', 'Credit Controller (Food Safety)', 'FP&A Manager - Product Marketing', 'Financial Planning Compliance Specialist'])
    it(`FN1, ${t}: our role stands first; the trade after it is the employer's`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Software Engineer - Finance', 'Solicitor (Tax)', 'Sales Manager - Accountancy Software', 'Night Auditor', 'Fleet Compliance Manager', 'Building Compliance Manager', 'Clinical Auditor', 'Environmental Auditor', 'ISO Auditor', 'Teacher of Accounting', 'Account Manager - Accountants', 'HR Manager - Accountancy Practice'])
    it(`FN1, ${t}: another trade's role stands first`, () => { expect(isRelevantByText(t, ANY)).toBe(false) })
  for (const t of ['Solicitors Cashier', "Solicitor's Cashier", 'Purchasing Ledger Clerk', 'Accountant at Property Developer', 'Payroll Manager for Nurse Agency', 'Account Assistant', 'Accounts Supervisor', 'Internal Auditor - Clinical Services', 'Clinical Services Internal Auditor', 'Energy External Auditor', 'Audit Manager, Environmental Group'])
    it(`SM1, ${t}: ours`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Account Lead', 'Key Account Specialist', 'Account Supervisor', 'Account Coordinator', 'Clinical Coding Auditor', 'Environmental Health Auditor', 'Health and Safety Lead Auditor', 'ISO 9001 Auditor', 'ISO 27001 Lead Auditor', 'Sales Manager for Accountants', 'Recruiter for Finance Managers'])
    it(`SM1, ${t}: another trade`, () => { expect([isRelevantByText(t, ANY), isRelevantByText(t, SELLS)]).toEqual([false, false]) })
  for (const t of ['Energy Sector Senior Auditor', 'Energy - Senior Auditor', 'Food Group Auditor', 'Clinical Services Graduate Auditor', 'Account Payable Clerk', 'Account Receivable Specialist', 'Senior Account Payable Officer'])
    it(`WR1, ${t}: ours`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Quality Management Systems Auditor', 'Food Hygiene Auditor', 'Clinical Trials Auditor', 'ISO 9001:2015 Lead Auditor', 'Energy Efficiency Auditor', 'Food Standards Auditor', 'Clinical Documentation Auditor', 'Night Stock Auditor']) it(`WR1, ${t}: another trade`, () => { expect(isRelevantByText(t, ANY)).toBe(false) })
  // IM2: read from the refusals of the live sources on 2 January 2027.
  for (const t of ['Manager, SEC Reporting', 'Sr Manager, Credit and Collections', 'Account Executive (Account Receivable)', 'Accounts Receivables Specialist', 'Accounts Payable / Customer Service Officer', 'Finance and Administration Manager', 'Senior Manager, Global Revenue and Partner Finance', 'Credit Officer', 'Accounts - Temp Pool'])
    it(`IM2, ${t}: ours`, () => { expect(isRelevantByText(t, ANY)).toBe(true) })
  for (const t of ['Fleet Manager', 'Merchandise Planner', 'Technical Account Manager (Outsourced)', 'Head of Sales (Remote)', 'Senior Building Surveyor', 'Accounts Receivable Software Engineer', 'Accounts Payable Product Manager', 'Inside Sales, Accounts Payable Automation'])
    it(`IM2, ${t}: another trade`, () => { expect([isRelevantByText(t, ANY), isRelevantByText(t, SELLS)]).toEqual([false, false]) })
  for (const t of ['Cash Manager', 'Collections Officer', 'Head of Credit', 'HR & Accounts Executive']) it(`IM2, ${t}: its description decides`, () => { expect([isRelevantByText(t, ANY), isRelevantByText(t, FIN)]).toEqual([false, true]) })
  it('SM1: "Account Specialist" says nothing of our work by itself: its description decides', () => { expect([isRelevantByText('Account Specialist', ANY), isRelevantByText('Account Specialist', FIN)]).toEqual([false, true]) })
  it('no word of the taxonomy that names accounting or finance is called another trade outright', () => { expect(ACCOUNTING_FINANCE_KEYWORDS.filter(k => !WIDE_KEYWORDS.has(k) && OTHER_TRADE_OUTRIGHT.test(k))).toEqual([]) })
  it('the team\'s second look never reaches an employer\'s own listing', () => {
    const team = readdirSync(join(process.cwd(), 'app/api')).find(d => existsSync(join(process.cwd(), 'app/api', d, 'jobs/reevaluate-relevance/route.ts')))!
    expect(readFileSync(join(process.cwd(), 'app/api', team, 'jobs/reevaluate-relevance/route.ts'), 'utf8')).toMatch(/\.eq\('status', 'active'\)\s*(?:\/\/[^\n]*\n\s*)*\.neq\('source', 'employer'\)/)
  })
})
describe('the title leaves it open: the description decides, by words that name accounting or finance', () => {
  it('a wide word in the title needs one such word; a title that says nothing needs two', () => {
    expect([isRelevantByText('Business Analyst', ANY), isRelevantByText('Business Analyst', 'You support the accounts payable team.'), isRelevantByText('Assistant Manager', ANY), isRelevantByText('Assistant Manager', 'You support the accounts payable team.'), isRelevantByText('Assistant Manager', FIN), isRelevantByText('Operations Controller', FIN), isRelevantByText('Operations Controller', ANY)]).toEqual([false, true, false, false, true, true, false])
  })
  it('nothing at all is no job of ours; the grounds are told word by word', () => {
    expect(isRelevantByText('', '')).toBe(false); expect(explainRelevance('Business Analyst', 'You support the accounts payable team in retail.')).toEqual({ relevant: true, titleMatches: ['analyst', 'business analyst'], descriptionMatches: ['accounts payable', 'retail'], decidedBy: 'description' })
  })
})
describe('the lists', () => {
  it('every wide word is a word of the taxonomy, and none of them names an accountant, an auditor or tax', () => { expect([...WIDE_KEYWORDS].filter(k => !ACCOUNTING_FINANCE_KEYWORDS.includes(k))).toEqual([]); expect([...WIDE_KEYWORDS].filter(k => /accountan|audit|\btax/i.test(k))).toEqual([]) })
  it('no keyword that names accounting or finance is itself called another trade', () => { const names = ACCOUNTING_FINANCE_KEYWORDS.filter(k => !WIDE_KEYWORDS.has(k)); expect(names.filter(k => OTHER_TRADE.test(k) && !isRelevantByText(k, ''))).toEqual([]) })
})

describe('a lesson\'s code', () => {
  it('bold words in it keep the colour of the code, on both sites', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8'); expect(css).toContain('.html-content code :is(strong, b) { color: inherit; }')
  })
})
