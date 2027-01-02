// RL1: which jobs the import takes for accounting and finance work.
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { ACCOUNTING_FINANCE_KEYWORDS, OTHER_TRADE, WIDE_KEYWORDS } from './keywords'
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
