// CA1: every calculator of /calculators, held to figures worked out by hand; and what it says to figures that make no sense.
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { CALC_COUNT, CALC_INTRO, CALC_SECTIONS, calculatorsFor, MOST_YEARS, money, yearsAndMonths } from './calculators'

const ALL = CALC_SECTIONS.flatMap(s => s.calculators), by = (title: string) => ALL.find(c => c.title === title)!
/** The answers by their labels; the typed values in the order of the fields. */
const run = (title: string, ...typed: (number | string)[]) => { const c = by(title), got = c.calculate(Object.fromEntries(c.fields.map((f, i) => [f.id, typed[i] === undefined ? '' : String(typed[i])]))); return got && Object.fromEntries(got.map(x => [x.label, x.value])) }

describe('the figures, worked out by hand', () => {
  const CASES: [string, (number | string)[], Record<string, string>][] = [
    ['Straight-Line Depreciation', [50000, 5000, 5], { 'Annual Depreciation': '£9,000.00', 'Depreciation Rate': '20.00%', 'NBV after Year 1': '£41,000.00', 'Total Depreciation': '£45,000.00' }],
    ['Reducing Balance Depreciation', [50000, 25, 3], { 'Depreciation Charge': '£7,031.25', 'Net Book Value': '£21,093.75', 'Total Written Off': '£28,906.25' }],
    ['Gross Profit Margin', [100000, 60000], { 'Gross Profit': '£40,000.00', 'GP Margin': '40.00%', 'Markup on Cost': '66.67%', 'Cost as % of Revenue': '60.00%' }],
    ['Net Profit Margin', [100000, 20000, 2000, 4000], { 'Operating Margin': '20.00%', 'Net Profit': '£14,000.00', 'Net Profit Margin': '14.00%' }],
    ['Markup vs Margin', [80, 100], { 'Gross Profit': '£20.00', 'Margin (on sales)': '20.00%', 'Markup (on cost)': '25.00%', 'Cost as % of Price': '80.00%' }],
    ['Accounting Equation', [150000, 60000, 90000], { 'Assets': '£150,000.00', 'Liabilities + Equity': '£150,000.00', 'Difference': '£0.00', 'Balanced?': 'Yes' }],
    ['Current and Quick Ratio', [80000, 20000, 40000], { 'Current Ratio': '2.00:1', 'Quick Ratio': '1.50:1', 'Working Capital': '£40,000.00' }],
    ['Receivables Days', [30000, 180000], { 'Receivables Days': '60.8 days', 'Receivables Turnover': '6.00x' }],
    ['Payables Days', [20000, 120000], { 'Payables Days': '60.8 days' }],
    ['Inventory Turnover', [120000, 15000], { 'Inventory Turnover': '8.00x', 'Inventory Days': '45.6 days' }],
    ['ROCE', [30000, 200000, 50000], { 'Capital Employed': '£150,000.00', 'ROCE': '20.00%' }],
    ['Gearing Ratio', [80000, 120000], { 'Gearing: D / E': '66.67%', 'Gearing: D / (D + E)': '40.00%', 'Equity Ratio': '60.00%' }],
    ['Interest Cover', [40000, 8000], { 'Interest Cover': '5.00x', 'Rule of thumb': '2x or more: often seen as adequate' }],
    ['Earnings Per Share', [50000, 100000, 5], { 'EPS': '£0.5000', 'P/E Ratio': '10.00x' }],
    ['Break-Even Analysis', [20000, 50, 30], { 'Contribution per Unit': '£20.00', 'C/S Ratio': '40.00%', 'Break-Even Units': '1,000 units', 'Break-Even Revenue': '£50,000.00' }],
    ['Target Profit Output', [20000, 10000, 50, 30], { 'Units Required': '1,500 units', 'Revenue from these Units': '£75,000.00' }],
    ['Margin of Safety', [5000, 3000], { 'Margin of Safety (units)': '2,000 units', 'Margin of Safety (%)': '40.00%' }],
    ['Overhead Absorption Rate', [60000, 12000], { 'OAR': '£5.00 per hour' }],
    // √(2 × 45 × 10,000 ÷ 4) = √225,000 = 474.34; 10,000 ÷ 474.34 = 21.08; √(2 × 45 × 10,000 × 4) = 1,897.37
    ['Economic Order Quantity', [10000, 45, 4], { 'EOQ': '474 units', 'Orders a Year': '21.1', 'Ordering + Holding Cost a Year': '£1,897.37' }],
    ['Payback Period', [100000, 25000], { 'Payback Period': '4 years 0 months', 'Cash Inflow as % of Investment': '25.00%' }],
    ['Accounting Rate of Return', [20000, 100000, 10000], { 'ARR (on initial)': '20.00%', 'ARR (on average)': '36.36%', 'Average Investment': '£55,000.00' }],
    // The 10% annuity factor of five years is 3.790787: × 30,000 = 113,723.60
    ['NPV Calculator', [100000, 30000, 10, 5], { 'PV of Cash Flows': '£113,723.60', 'Initial Investment': '£100,000.00', 'NPV': '£13,723.60', 'Decision': 'Accept (NPV positive)' }],
    ['Compound Interest', [1000, 5, 10], { 'Value at the End': '£1,628.89', 'Interest Earned': '£628.89', 'Growth Factor': '1.6289' }],
    ['VAT Calculator', [1000, 20], { 'Amount without VAT: VAT to add': '£200.00', 'Amount without VAT: total with VAT': '£1,200.00', 'Amount with VAT: VAT inside it': '£166.67', 'Amount with VAT: net of VAT': '£833.33' }],
  ]
  it.each(CASES)('%s', (title, typed, answers) => { expect(run(title, ...typed)).toEqual(answers) })
  it('every calculator has its figures here, a name of its own, and its own example as the figures', () => {
    expect(CASES.map(c => c[0])).toEqual(ALL.map(c => c.title)); expect(new Set(ALL.map(c => c.title)).size).toBe(ALL.length)
    for (const [title, typed] of CASES) expect([title, by(title).fields.map(f => f.placeholder)]).toEqual([title, typed.map(String)])
  })
  it('the page names the number of calculators it really has', () => { expect([CALC_COUNT, ALL.length]).toEqual([24, 24]); expect(CALC_INTRO).toMatch(/^24 free instant calculators/); expect(readFileSync(join(process.cwd(), 'app/calculators/page.tsx'), 'utf8')).not.toMatch(/\d+ free/) })
})
describe('EthioTax', () => {
  it('counts in birr, by the same rules, with no pound sign left anywhere', () => {
    const et = calculatorsFor(true).flatMap(s => s.calculators), ab = calculatorsFor(false).flatMap(s => s.calculators)
    expect(ab).toEqual(ALL); expect(et.map(c => c.title)).toEqual(ALL.map(c => c.title))
    for (const c of et) { const typed = Object.fromEntries(c.fields.map(f => [f.id, f.placeholder])); const all = JSON.stringify([c, c.calculate(typed)]); expect([c.title, all.includes('£'), c.calculate(typed) !== null]).toEqual([c.title, false, true]) }
    const vat = et.find(c => c.title === 'VAT Calculator')!; expect(vat.fields.map(f => [f.label, f.placeholder])).toEqual([['Amount (ETB)', '1000'], ['VAT Rate (%)', '15']]); expect(vat.calculate({ amount: '1000', rate: '15' })?.[0].value).toBe('ETB 150.00')
    expect(et.find(c => c.title === 'Earnings Per Share')!.calculate({ profit: '-500', shares: '1000' })?.[0].value).toBe('-ETB 0.5000'); expect(et[0].calculate({})).toBeNull()
  })
})
describe('what goes wrong quietly', () => {
  it('twelve months are a year, and one is not many', () => { expect([2.985, 1, 1 / 12, 0.5, 3.9999, Infinity].map(yearsAndMonths)).toEqual(['3 years 0 months', '1 year 0 months', '0 years 1 month', '0 years 6 months', '4 years 0 months', 'N/A']) })
  it('a computer\'s own rounding adds no unit; a real part of a unit does', () => {
    expect(run('Break-Even Analysis', 600, 0.3, 0.1)?.['Break-Even Units']).toBe('3,000 units'); expect(run('Break-Even Analysis', 1001, 50, 30)?.['Break-Even Units']).toBe('51 units'); expect(run('Target Profit Output', 1001, 0, 50, 30)).toEqual({ 'Units Required': '51 units', 'Revenue from these Units': '£2,550.00' }); expect(run('Break-Even Analysis', 20, 50, 30)?.['Break-Even Units']).toBe('1 unit')
    expect(run('Margin of Safety', 100.5, 100)?.['Margin of Safety (units)']).toBe('0.5 units'); expect(run('Margin of Safety', 3000, 5000)?.['Margin of Safety (units)']).toBe('-2,000 units')
  })
  it('the sign stands before the pound sign, and nothing is not "minus nothing"', () => { expect([money(-5), money(-0.001), money(0), money(1234.5), money(NaN), money(Infinity)]).toEqual(['-£5.00', '£0.00', '£0.00', '£1,234.50', 'N/A', 'N/A']); expect(run('Earnings Per Share', -500, 1000, 5)).toEqual({ 'EPS': '-£0.5000', 'P/E Ratio': 'N/A' }) })
  it('years without end do not keep the browser busy, and half a year is not taken for a whole one', () => {
    for (const title of ['NPV Calculator', 'Compound Interest', 'Reducing Balance Depreciation']) for (const years of [1e12, MOST_YEARS + 1, 2.5, 0, -1]) { const typed = title === 'NPV Calculator' ? [1, 1, 1, years] : [1, 1, years], t = Date.now(); expect([title, years, run(title, ...typed)]).toEqual([title, years, { 'Please check': `Whole years, from 1 to ${MOST_YEARS}` }]); expect(Date.now() - t).toBeLessThan(200) }
  })
  it('an order smaller than one unit is not called none', () => { expect(run('Economic Order Quantity', 1, 1, 100)).toEqual({ 'EOQ': '0.14 units', 'Orders a Year': '7.1', 'Ordering + Holding Cost a Year': '£14.14' }) })
  it('the decision on a present value: gain, loss, neither', () => { expect([run('NPV Calculator', 100, 110, 10, 1), run('NPV Calculator', 101, 110, 10, 1), run('NPV Calculator', 99, 110, 10, 1)].map(x => x?.Decision)).toEqual(['NPV is nil: no gain and no loss', 'Reject (NPV negative)', 'Accept (NPV positive)']) })
  it('no answer says Infinity or NaN, whatever is typed; nothing typed gives nothing', () => {
    const odd = ['', '0', '-1', '1', '0.1', '1e308', '-1e308', '99', 'x']
    for (const c of ALL) { expect([c.title, c.calculate({})]).toEqual([c.title, null]); for (let i = 0; i < odd.length ** 2; i++) { const got = c.calculate(Object.fromEntries(c.fields.map((f, k) => [f.id, odd[Math.floor(i / odd.length ** (k % 2)) % odd.length]]))); expect([c.title, i, /Infinity|NaN|∞|undefined/.test(JSON.stringify(got))]).toEqual([c.title, i, false]) } }
  })
  it('figures that cannot be are answered in words', () => {
    expect(run('Break-Even Analysis', 1, 30, 50)).toEqual({ 'Please check': 'The price must be above the variable cost' }); expect(run('Straight-Line Depreciation', 100, 200, 5)).toEqual({ 'Please check': 'The residual value is above the cost' }); expect(run('Payback Period', 100, -5)).toEqual({ 'Payback Period': 'Never: nothing comes in' }); expect(run('Reducing Balance Depreciation', 100, 120, 2)).toEqual({ 'Please check': 'The rate is between 0 and 100' }); expect(run('Gearing Ratio', 100, 0)?.['Gearing: D / E']).toBe('N/A')
  })
})
