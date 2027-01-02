// lib/calculators.ts — the calculators of /calculators (release CA1): each with its fields, its formula and its words, in one list, so
// that every formula is held by a test and the page counts what it really has. Nothing that is typed leaves the browser.
// A figure that cannot be worked out gives null (nothing is shown yet) or a plain word, never "Infinity", "NaN" or a frozen page.

export interface CalcField { id: string; label: string; placeholder: string }
export interface CalcResult { label: string; value: string }
export type CalcValues = Record<string, string>
export interface Calculator { title: string; tag: string; description: string; fields: readonly CalcField[]; calculate: (values: CalcValues) => CalcResult[] | null }
export interface CalcSection { title: string; color: string; calculators: readonly Calculator[] }

const NONE = 'N/A'
const two = (n: number) => Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** A sum of money; the sign stands before the pound sign, and a sum that rounds to nothing has none. */
export const money = (n: number): string => (Number.isFinite(n) ? `${n <= -0.005 ? '-' : ''}£${two(n)}` : NONE)
const percent = (n: number): string => (Number.isFinite(n * 100) ? `${(n * 100).toFixed(2)}%` : NONE)
const ratio = (n: number): string => (Number.isFinite(n) ? `${n.toFixed(2)}:1` : NONE)
const days = (n: number): string => (Number.isFinite(n) ? `${n.toFixed(1)} days` : NONE)
const times = (n: number): string => (Number.isFinite(n) ? `${n.toFixed(2)}x` : NONE)
/** A computer writes 600 / 0.2 as 3000.0000000000005: what is whole but for that is taken as whole. */
const settled = (n: number): number => (Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : n)
/** Units that must be reached: a part of one needs the whole one. */
const reached = (n: number): number => Math.ceil(settled(n))
const units = (n: number): string => (Number.isFinite(n) ? `${n.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ${n === 1 ? 'unit' : 'units'}` : NONE)
/** 2.985 years are 3 years, never "2 years 12 months". */
export function yearsAndMonths(years: number): string {
  if (!Number.isFinite(years)) return NONE
  const all = Math.round(years * 12), y = Math.floor(all / 12), m = all % 12
  return `${y} ${y === 1 ? 'year' : 'years'} ${m} ${m === 1 ? 'month' : 'months'}`
}
/** The longest life a calculation goes on for: beyond it nothing changes, and a browser must not be kept busy. */
export const MOST_YEARS = 100
const WHOLE_YEARS = { label: 'Please check', value: `Whole years, from 1 to ${MOST_YEARS}` }
const wholeYears = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= MOST_YEARS

/** The numbers typed, by name; null while one that is needed is missing. An optional one that is empty is 0. */
function read<K extends string, O extends string = never>(v: CalcValues, needed: readonly K[], optional: readonly O[] = []): Record<K | O, number> | null {
  const out = {} as Record<K | O, number>
  for (const k of needed) { const n = parseFloat(v[k] ?? ''); if (!Number.isFinite(n)) return null; out[k] = n }
  for (const k of optional) { const n = parseFloat(v[k] ?? ''); out[k] = Number.isFinite(n) ? n : 0 }
  return out
}
const f = (id: string, label: string, placeholder: string): CalcField => ({ id, label, placeholder })
/** One line of an answer. Figures too great for a computer have no answer, and never read "Infinity" or "NaN". */
const r = (label: string, value: string): CalcResult => ({ label, value: /Infinity|NaN|∞/.test(value) ? NONE : value })
const NO_CONTRIBUTION = [r('Please check', 'The price must be above the variable cost')]

export const CALC_SECTIONS: readonly CalcSection[] = [
  { title: 'Financial Accounting', color: '#004B8D', calculators: [
    { title: 'Straight-Line Depreciation', tag: 'Assets', description: 'Annual depreciation using the straight-line method.',
      fields: [f('cost', 'Asset Cost (£)', '50000'), f('res', 'Residual Value (£)', '5000'), f('life', 'Useful Life (years)', '5')],
      calculate: v => { const n = read(v, ['cost', 'res', 'life']); if (!n || n.life <= 0) return null; if (n.res > n.cost) return [r('Please check', 'The residual value is above the cost')]; const a = (n.cost - n.res) / n.life; return [r('Annual Depreciation', money(a)), r('Depreciation Rate', percent(1 / n.life)), r('NBV after Year 1', money(n.cost - Math.min(a, n.cost - n.res))), r('Total Depreciation', money(n.cost - n.res))] } },
    { title: 'Reducing Balance Depreciation', tag: 'Assets', description: 'Depreciation using the reducing balance method.',
      fields: [f('cost', 'Asset Cost (£)', '50000'), f('rate', 'Depreciation Rate (%)', '25'), f('year', 'Year Number', '3')],
      calculate: v => { const n = read(v, ['cost', 'rate', 'year']); if (!n) return null; if (!wholeYears(n.year)) return [WHOLE_YEARS]; if (n.rate < 0 || n.rate > 100) return [r('Please check', 'The rate is between 0 and 100')]; const k = n.rate / 100, nbv = n.cost * (1 - k) ** n.year; return [r('Depreciation Charge', money(n.cost * (1 - k) ** (n.year - 1) * k)), r('Net Book Value', money(nbv)), r('Total Written Off', money(n.cost - nbv))] } },
    { title: 'Gross Profit Margin', tag: 'P&L', description: 'Gross profit margin and markup on cost.',
      fields: [f('rev', 'Revenue (£)', '100000'), f('cogs', 'Cost of Sales (£)', '60000')],
      calculate: v => { const n = read(v, ['rev', 'cogs']); if (!n || n.rev === 0) return null; const gp = n.rev - n.cogs; return [r('Gross Profit', money(gp)), r('GP Margin', percent(gp / n.rev)), r('Markup on Cost', n.cogs > 0 ? percent(gp / n.cogs) : NONE), r('Cost as % of Revenue', percent(n.cogs / n.rev))] } },
    { title: 'Net Profit Margin', tag: 'P&L', description: 'Operating and net profit margins.',
      fields: [f('rev', 'Revenue (£)', '100000'), f('ebit', 'Operating Profit (£)', '20000'), f('int', 'Interest (£)', '2000'), f('tax', 'Tax (£)', '4000')],
      calculate: v => { const n = read(v, ['rev', 'ebit'], ['int', 'tax']); if (!n || n.rev === 0) return null; const net = n.ebit - n.int - n.tax; return [r('Operating Margin', percent(n.ebit / n.rev)), r('Net Profit', money(net)), r('Net Profit Margin', percent(net / n.rev))] } },
    { title: 'Markup vs Margin', tag: 'P&L', description: 'Convert between markup on cost and margin on sales.',
      fields: [f('cost', 'Cost Price (£)', '80'), f('price', 'Selling Price (£)', '100')],
      calculate: v => { const n = read(v, ['cost', 'price']); if (!n || n.cost === 0 || n.price === 0) return null; const gp = n.price - n.cost; return [r('Gross Profit', money(gp)), r('Margin (on sales)', percent(gp / n.price)), r('Markup (on cost)', percent(gp / n.cost)), r('Cost as % of Price', percent(n.cost / n.price))] } },
    { title: 'Accounting Equation', tag: 'Fundamentals', description: 'Check that Assets = Liabilities + Equity.',
      fields: [f('assets', 'Total Assets (£)', '150000'), f('liab', 'Total Liabilities (£)', '60000'), f('equity', 'Total Equity (£)', '90000')],
      calculate: v => { const n = read(v, ['assets', 'liab', 'equity']); if (!n) return null; const diff = n.assets - (n.liab + n.equity); return [r('Assets', money(n.assets)), r('Liabilities + Equity', money(n.liab + n.equity)), r('Difference', money(diff)), r('Balanced?', Math.abs(diff) < 0.005 ? 'Yes' : 'No: check the figures')] } },
  ] },
  { title: 'Liquidity and Efficiency', color: '#0081C6', calculators: [
    { title: 'Current and Quick Ratio', tag: 'Liquidity', description: 'Short-term liquidity ratios.',
      fields: [f('assets', 'Current Assets (£)', '80000'), f('inv', 'Inventory (£)', '20000'), f('liab', 'Current Liabilities (£)', '40000')],
      calculate: v => { const n = read(v, ['assets', 'liab'], ['inv']); if (!n || n.liab === 0) return null; return [r('Current Ratio', ratio(n.assets / n.liab)), r('Quick Ratio', ratio((n.assets - n.inv) / n.liab)), r('Working Capital', money(n.assets - n.liab))] } },
    { title: 'Receivables Days', tag: 'Efficiency', description: 'Average days to collect from customers.',
      fields: [f('rec', 'Trade Receivables (£)', '30000'), f('rev', 'Revenue (£)', '180000')],
      calculate: v => { const n = read(v, ['rec', 'rev']); if (!n || n.rev === 0) return null; return [r('Receivables Days', days(n.rec / n.rev * 365)), r('Receivables Turnover', times(n.rev / n.rec))] } },
    { title: 'Payables Days', tag: 'Efficiency', description: 'Average days taken to pay suppliers.',
      fields: [f('pay', 'Trade Payables (£)', '20000'), f('cogs', 'Cost of Sales (£)', '120000')],
      calculate: v => { const n = read(v, ['pay', 'cogs']); if (!n || n.cogs === 0) return null; return [r('Payables Days', days(n.pay / n.cogs * 365))] } },
    { title: 'Inventory Turnover', tag: 'Efficiency', description: 'How many times inventory is sold and replaced.',
      fields: [f('cogs', 'Cost of Sales (£)', '120000'), f('inv', 'Average Inventory (£)', '15000')],
      calculate: v => { const n = read(v, ['cogs', 'inv']); if (!n || n.inv === 0) return null; return [r('Inventory Turnover', times(n.cogs / n.inv)), r('Inventory Days', days(n.inv / n.cogs * 365))] } },
  ] },
  { title: 'Investment and Gearing', color: '#8B0000', calculators: [
    { title: 'ROCE', tag: 'Investment', description: 'Return on Capital Employed.',
      fields: [f('ebit', 'Operating Profit (£)', '30000'), f('assets', 'Total Assets (£)', '200000'), f('liab', 'Current Liabilities (£)', '50000')],
      calculate: v => { const n = read(v, ['ebit', 'assets', 'liab']); if (!n) return null; const ce = n.assets - n.liab; if (ce === 0) return null; return [r('Capital Employed', money(ce)), r('ROCE', percent(n.ebit / ce))] } },
    { title: 'Gearing Ratio', tag: 'Gearing', description: 'Proportion of debt to equity.',
      fields: [f('debt', 'Non-Current Liabilities (£)', '80000'), f('eq', 'Total Equity (£)', '120000')],
      calculate: v => { const n = read(v, ['debt', 'eq']); if (!n || n.debt + n.eq === 0) return null; return [r('Gearing: D / E', percent(n.debt / n.eq)), r('Gearing: D / (D + E)', percent(n.debt / (n.debt + n.eq))), r('Equity Ratio', percent(n.eq / (n.debt + n.eq)))] } },
    { title: 'Interest Cover', tag: 'Gearing', description: 'How many times operating profit covers interest.',
      fields: [f('ebit', 'Operating Profit (£)', '40000'), f('int', 'Interest Expense (£)', '8000')],
      calculate: v => { const n = read(v, ['ebit', 'int']); if (!n || n.int === 0) return null; const cover = n.ebit / n.int; return [r('Interest Cover', times(cover)), r('Rule of thumb', cover >= 2 ? '2x or more: often seen as adequate' : 'Below 2x: often seen as low')] } },
    { title: 'Earnings Per Share', tag: 'Investment', description: 'EPS and Price to Earnings ratio.',
      fields: [f('profit', 'Profit After Tax and Preference Dividends (£)', '50000'), f('shares', 'Number of Shares', '100000'), f('price', 'Share Price (£)', '5')],
      calculate: v => { const n = read(v, ['profit', 'shares'], ['price']); if (!n || n.shares <= 0) return null; const eps = n.profit / n.shares; return [r('EPS', `${eps < 0 ? '-' : ''}£${Math.abs(eps).toFixed(4)}`), r('P/E Ratio', n.price > 0 && eps > 0 ? times(n.price / eps) : NONE)] } },
  ] },
  { title: 'Management Accounting', color: '#00857A', calculators: [
    { title: 'Break-Even Analysis', tag: 'CVP', description: 'Break-even point in units and revenue.',
      fields: [f('fixed', 'Fixed Costs (£)', '20000'), f('price', 'Selling Price per Unit (£)', '50'), f('vc', 'Variable Cost per Unit (£)', '30')],
      calculate: v => { const n = read(v, ['fixed', 'price', 'vc']); if (!n) return null; const c = n.price - n.vc; if (c <= 0) return NO_CONTRIBUTION; return [r('Contribution per Unit', money(c)), r('C/S Ratio', percent(c / n.price)), r('Break-Even Units', units(reached(n.fixed / c))), r('Break-Even Revenue', money(n.fixed / c * n.price))] } },
    { title: 'Target Profit Output', tag: 'CVP', description: 'Units needed to achieve a target profit.',
      fields: [f('fixed', 'Fixed Costs (£)', '20000'), f('target', 'Target Profit (£)', '10000'), f('price', 'Selling Price per Unit (£)', '50'), f('vc', 'Variable Cost per Unit (£)', '30')],
      calculate: v => { const n = read(v, ['fixed', 'target', 'price', 'vc']); if (!n) return null; const c = n.price - n.vc; if (c <= 0) return NO_CONTRIBUTION; const need = reached((n.fixed + n.target) / c); return [r('Units Required', units(need)), r('Revenue from these Units', money(need * n.price))] } },
    { title: 'Margin of Safety', tag: 'CVP', description: 'How far sales can fall before a loss is made.',
      fields: [f('actual', 'Actual Sales (units)', '5000'), f('be', 'Break-Even Sales (units)', '3000')],
      calculate: v => { const n = read(v, ['actual', 'be']); if (!n || n.actual <= 0) return null; const mos = settled(n.actual - n.be); return [r('Margin of Safety (units)', units(mos)), r('Margin of Safety (%)', percent(mos / n.actual))] } },
    { title: 'Overhead Absorption Rate', tag: 'Costing', description: 'OAR based on budgeted overhead and activity.',
      fields: [f('oh', 'Budgeted Overhead (£)', '60000'), f('act', 'Budgeted Activity (hrs)', '12000')],
      calculate: v => { const n = read(v, ['oh', 'act']); if (!n || n.act <= 0) return null; return [r('OAR', `${money(n.oh / n.act)} per hour`)] } },
    { title: 'Economic Order Quantity', tag: 'Inventory', description: 'The order size at which ordering and holding cost the least together.',
      fields: [f('demand', 'Annual Demand (units)', '10000'), f('order', 'Cost per Order (£)', '45'), f('hold', 'Holding Cost per Unit a Year (£)', '4')],
      calculate: v => { const n = read(v, ['demand', 'order', 'hold']); if (!n || n.demand <= 0 || n.order <= 0 || n.hold <= 0) return null; const q = Math.sqrt(2 * n.order * n.demand / n.hold); return [r('EOQ', units(q < 1 ? q : Math.round(q))), r('Orders a Year', (n.demand / q).toFixed(1)), r('Ordering + Holding Cost a Year', money(Math.sqrt(2 * n.order * n.demand * n.hold)))] } },
  ] },
  { title: 'Investment Appraisal', color: '#C9982A', calculators: [
    { title: 'Payback Period', tag: 'Appraisal', description: 'How long to recover the initial investment.',
      fields: [f('invest', 'Initial Investment (£)', '100000'), f('cashflow', 'Annual Cash Inflow (£)', '25000')],
      calculate: v => { const n = read(v, ['invest', 'cashflow']); if (!n || n.invest <= 0) return null; if (n.cashflow <= 0) return [r('Payback Period', 'Never: nothing comes in')]; return [r('Payback Period', yearsAndMonths(n.invest / n.cashflow)), r('Cash Inflow as % of Investment', percent(n.cashflow / n.invest))] } },
    { title: 'Accounting Rate of Return', tag: 'Appraisal', description: 'ARR based on average annual profit and initial investment.',
      fields: [f('profit', 'Average Annual Profit (£)', '20000'), f('invest', 'Initial Investment (£)', '100000'), f('residual', 'Residual Value (£)', '10000')],
      calculate: v => { const n = read(v, ['profit', 'invest'], ['residual']); if (!n || n.invest <= 0) return null; const average = (n.invest + n.residual) / 2; return [r('ARR (on initial)', percent(n.profit / n.invest)), r('ARR (on average)', percent(n.profit / average)), r('Average Investment', money(average))] } },
    { title: 'NPV Calculator', tag: 'Appraisal', description: 'Net Present Value of the same cash flow each year at one discount rate.',
      fields: [f('invest', 'Initial Investment (£)', '100000'), f('cf', 'Annual Cash Flow (£)', '30000'), f('rate', 'Discount Rate (%)', '10'), f('years', 'Number of Years', '5')],
      calculate: v => { const n = read(v, ['invest', 'cf', 'rate', 'years']); if (!n) return null; if (!wholeYears(n.years)) return [WHOLE_YEARS]; if (n.rate <= -100) return [r('Please check', 'The rate is above -100')]; let pv = 0; for (let i = 1; i <= n.years; i++) pv += n.cf / (1 + n.rate / 100) ** i; const npv = pv - n.invest; return [r('PV of Cash Flows', money(pv)), r('Initial Investment', money(n.invest)), r('NPV', money(npv)), r('Decision', Math.abs(npv) < 0.005 ? 'NPV is nil: no gain and no loss' : npv > 0 ? 'Accept (NPV positive)' : 'Reject (NPV negative)')] } },
    { title: 'Compound Interest', tag: 'Time Value', description: 'What a sum grows to when the interest is added each year.',
      fields: [f('sum', 'Sum Today (£)', '1000'), f('rate', 'Interest Rate a Year (%)', '5'), f('years', 'Number of Years', '10')],
      calculate: v => { const n = read(v, ['sum', 'rate', 'years']); if (!n) return null; if (!wholeYears(n.years)) return [WHOLE_YEARS]; if (n.rate <= -100) return [r('Please check', 'The rate is above -100')]; const end = n.sum * (1 + n.rate / 100) ** n.years; return [r('Value at the End', money(end)), r('Interest Earned', money(end - n.sum)), r('Growth Factor', ((1 + n.rate / 100) ** n.years).toFixed(4))] } },
    { title: 'VAT Calculator', tag: 'Indirect Tax', description: 'Add VAT to an amount, or find the VAT inside one. Choose your own rate.',
      fields: [f('amount', 'Amount (£)', '1000'), f('rate', 'VAT Rate (%)', '20')],
      calculate: v => { const n = read(v, ['amount', 'rate']); if (!n || n.rate < 0) return null; const k = n.rate / 100, net = n.amount / (1 + k); return [r('Amount without VAT: VAT to add', money(n.amount * k)), r('Amount without VAT: total with VAT', money(n.amount * (1 + k))), r('Amount with VAT: VAT inside it', money(n.amount - net)), r('Amount with VAT: net of VAT', money(net))] } },
  ] },
]
export const CALC_COUNT = CALC_SECTIONS.reduce((n, s) => n + s.calculators.length, 0)
/** The page's own intro sentence and its description for search engines. */
export const CALC_INTRO = `${CALC_COUNT} free instant calculators for accounting and finance students. Results update as you type. No sign-up required.`

/** The calculators as EthioTax shows them: sums in birr, and Ethiopia's own VAT rate (15%) as the example. The rules are the same. */
const birr = (text: string): string => text.replace(/\(£\)/g, '(ETB)').replace(/£/g, 'ETB ')
export const calculatorsFor = (isEthioTax: boolean): typeof CALC_SECTIONS => !isEthioTax ? CALC_SECTIONS : CALC_SECTIONS.map(s => ({ ...s, calculators: s.calculators.map(c => ({
  ...c,
  fields: c.fields.map(f => ({ ...f, label: birr(f.label), placeholder: c.title === 'VAT Calculator' && f.id === 'rate' ? '15' : f.placeholder })),
  calculate: (v: Record<string, string>) => c.calculate(v)?.map(a => ({ ...a, value: birr(a.value) })) ?? null,
})) }))
