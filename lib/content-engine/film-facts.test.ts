// The reader of figures and dates behind the check of a film (VF2).
import { describe, expect, it } from 'vitest'
import { comparedAnew, datesInDigits, directionAt, fitOf, miscounted, momentOf, monthsOf, nearAbout, numbersIn, outOfOrder, periodFits, saidBy, spokenAsShown, spokenAgainst, spokenNumbers, strangeDates, toldOf, turnedRound, wrongSide } from './film-facts'

const read = (text: string) => numbersIn(text).numbers.map(n => [n.value, n.unit])
describe('the numbers of a text', () => {
  it.each<[string, [number, string][]]>([
    ['£4.2 million', [[4_200_000, '£']]], ['£4.2mn and $3bn', [[4_200_000, '£'], [3e9, '$']]], ['12.5 per cent', [[12.5, '%']]], ['17% [s1][s2]', [[17, '%']]], ['2.5x', [[2.5, 'x']]], ['£1.2 trillion', [[1.2e12, '£']]],
    ['89 days, after 61 days in 2024.', [[89, 'things'], [61, 'things'], [2024, '']]], ['9 million pounds', [[9e6, '£']]], ['ETB 45,000', [[45000, 'ETB']]], ['On 4 March 2026, 1,250 shops', [[4, ''], [2026, ''], [1250, 'things']]], ['the 1990s and the 4th', [[1990, ''], [4, '']]], ['from 61 to 89 when it closed', [[61, ''], [89, '']]], ['none', []],
  ])('reads %s', (text, want) => { expect(read(text)).toEqual(want) })
  it('keeps names and what it cannot read apart', () => {
    expect(numbersIn('IFRS 16 and Section 172')).toMatchObject({ numbers: [], names: ['IFRS 16', 'Section 172'] })
    expect(numbersIn('It rose. [s1][s12]')).toEqual({ periods: [], numbers: [], names: [], odd: [] })
    expect(numbersIn('X24, 640zz, COVID-19').odd).toEqual(['X24', '640zz', 'COVID-19'])
  })
  it('says how one fits another: the same thing, a bare number, or another figure', () => {
    const fit = (a: string, b: string) => fitOf(numbersIn(a).numbers[0], numbersIn(b).numbers)
    expect([fit('£17', '17%'), fit('17%', 'a 17 per cent rise'), fit('£8.1 million', '8.1 million'), fit('8.1 million', '£8.1 million'), fit('17', '17%'), fit('89 days', '89'), fit('5 customers', '£5'), fit('£5', '$5')]).toEqual([null, 'same', 'bare', 'same', null, 'bare', null, null])
  })
})
describe('the numbers a narrator speaks', () => {
  const said = (line: string) => spokenNumbers(line).map(s => s.value)
  it.each<[string, number[]]>([
    ['just over four million pounds', [4e6]], ['four point two five million', [4.25e6]], ['forty-eight and a half', [48.5]], ['two and a half million', [2.5e6]], ['half a million', [5e5]], ['a hundred', [100]], ['nine hundred and twenty thousand', [920_000]], ['twenty twenty-six', [2026]], ['nineteen ninety', [1990]], ['twenty oh nine', [2009]],
    ['two thousand and nine', [2009]], ['on the twenty-fourth of March', []], ['thirty-nine million, then sixty-one', [39e6, 61]], ['one, two, three', [1, 2, 3]], ['nobody noticed', []],
  ])('hears %s', (line, want) => { expect(said(line)).toEqual(want) })
  it('is near a figure of the texts, or not; a year is exact', () => {
    const told = toldOf('sales of £39.2 million in 2023; £14.9 million was owed'), near = (line: string) => spokenNumbers(line).map(s => spokenAgainst(s, told) === null)
    expect([near('thirty-nine million'), near('almost fifteen'), near('fifty million'), near('twenty twenty-three'), near('twenty twenty-two'), near('three')]).toEqual([[true], [true], [false], [true], [false], [true]])
  })
})
describe('dates and sources', () => {
  it('reads months with their year, and finds a day or a month the text does not give', () => {
    expect(monthsOf('In March and April 2026, on 2025-07-01 and 03/12/2024.').sort()).toEqual(['2024-12', '2025-07', '2026-03', '2026-04'])
    expect(strangeDates('On 3 May 2025', 'It opened on 3 March 2025.')).toEqual({ days: ['3 May', 'May 2025'], months: [], wrong: [] })
    expect(strangeDates('In March 2024', 'It opened on 3 March 2025.')).toEqual({ days: [], months: [], wrong: ['March 2024'] }); expect(strangeDates('On 3 March 2025', 'on 3 and 4 March 2025')).toEqual({ days: [], months: [], wrong: [] })
    // A month that also stands without a year may belong to any.
    expect(strangeDates('In March 2024', 'It opened on 3 March 2025. The café pays in March.')).toEqual({ days: [], months: ['March 2024'], wrong: [] })
  })
  it('puts labels in their order as far as they say when', () => {
    expect([momentOf('14 April 2026'), momentOf('Q3 2025'), momentOf('2024'), momentOf('later')]).toEqual([[2026, 4, 14], [2025, 7], [2024], []])
    expect([outOfOrder(['2009', '2022', '4 March 2026', '14 April 2026']), outOfOrder(['14 April 2026', '4 March 2026']), outOfOrder(['2026', 'March 2026']), outOfOrder(['Q2 2025', 'Q1 2025']), outOfOrder(['5 March 2026', '4 March 2026'])]).toEqual([-1, 1, -1, 1, 1])
  })
  it('gives a source its own sentences, and those that cite none', () => { expect(saidBy('It rose by 4%. [s1] It borrowed £10 million. [s2] That is much.', 's2')).toBe('It borrowed £10 million[s2].\nThat is much.') })
})

// ── VF3 ──
describe('what a number counts, and which way it went', () => {
  const one = (t: string) => numbersIn(t).numbers[0], fit = (a: string, b: string) => fitOf(one(a), toldOf(b).numbers)
  it('days are not weeks and no shops; people may be employees; a point is a percentage point', () => {
    expect([fit('89 days', 'after 89 calendar days'), fit('89 weeks', '89 days'), fit('89 shops', '89 days'), fit('640 people', '640 employees'), fit('23%', '23 percentage points'), fit('23 percentage points', '23%'), fit('23 percentage points', '23 points'), fit('23 points', '23 percentage points'), fit('17%', '17 shops'), fit('23', '23 percentage points')])
      .toEqual(['same', null, null, 'bare', null, null, 'same', 'same', null, null])
  })
  it('the dollars of one land are not those of another', () => {
    expect([one('A$5 million').unit, one('5 million Canadian dollars').unit, one('US$5').unit, one('HK$5').unit, fit('$5 million', 'A$5 million'), fit('A$5 million', '5 million Australian dollars'), fit('$5 million', 'five million US dollars')]).toEqual(['A$', 'C$', '$', 'HK$', null, 'same', 'same'])
  })
  it('a figure that a text gives in words may be shown in digits', () => {
    expect([fit('£10 million', 'It lost ten million pounds.'), fit('£9 million', 'It lost ten million pounds.'), fit('17%', 'a rise of seventeen per cent'), fit('64', 'sixty-four shops'), fit('$10 million', 'It lost ten million pounds.')]).toEqual(['same', null, 'same', 'same', null])
    // The "million" behind digits is no number of its own.
    expect(toldOf('£4.2 million').numbers.map(n => n.value)).toEqual([4_200_000])
  })
  it('a range counts one thing', () => {
    expect(numbersIn('10 to 15%').numbers.map(n => [n.value, n.unit])).toEqual([[10, '%'], [15, '%']]); expect(numbersIn('£4 to £5 million').numbers.map(n => n.value)).toEqual([4e6, 5e6]); expect(numbersIn('between 10 and 15%').numbers.map(n => n.unit)).toEqual(['%', '%'])
    expect(numbersIn('10 to 15 days').numbers.map(n => n.things[0])).toEqual(['day', 'day']); expect(numbersIn('in 2024 and 15%').numbers.map(n => n.unit)).toEqual(['', '%']); expect(numbersIn('from 2024 to 15%').numbers.map(n => n.unit)).toEqual(['', '%']); expect(numbersIn('10 shops and 15%').numbers.map(n => n.unit)).toEqual(['things', '%'])
  })
  it.each<[string, number]>([['Profit up 17%', 1], ['a fall of 17%', -1], ['+17%', 1], ['-17%', -1], ['up to 17%', 0], ['cash used up: 17%', 0], ['a down payment of 17%', 0], ['sales rose, profit was 17%', 0], ['it fell and 17% was lost', 0], ['10-17%', 0], ['it rose or fell 17%', 0], ['17% higher', 1], ['written down by 17%', 0]])('%s goes %d', (text, want) => { const m = /17/.exec(text) as RegExpExecArray; expect(directionAt(text, m.index, m.index + 3)).toBe(want) })
  it('a rise shown for a fall is found, and only where the texts all tell the fall', () => {
    const t = (a: string, b: string) => turnedRound(one(a), toldOf(b).numbers)
    expect([t('up 17%', 'Profit fell by 17%.'), t('up 17%', 'Profit fell by 17%. Sales rose by 17%.'), t('up 17%', 'It was 17%.'), t('17%', 'Profit fell by 17%.'), t('down 17%', 'It rose by 17%.')]).toEqual([true, false, false, false, true])
  })
  it('a small number is held to the number the texts give for the same thing', () => {
    const m = (a: string, b: string) => miscounted(one(a), toldOf(b).numbers)?.shown ?? null
    expect([m('9 banks', 'Two banks said no.'), m('2 banks', 'Two banks said no.'), m('3 levers', 'Two banks said no.'), m('3 days', 'after 60 days')]).toEqual(['two', null, null, null])
  })
  it('a spoken number is held to what it counts; one told the wrong way round is found', () => {
    const say = (line: string, told: string) => spokenNumbers(line).map(s => spokenAgainst(s, toldOf(told)))[0]
    expect([say('seventeen per cent', '17 shops'), say('seventeen per cent', 'a rise of 17%'), say('profit rose by seventeen per cent', 'Profit fell by 17%.'), say('nearly ten million', '£9.6 million'), say('eighty-nine weeks', '89 days'), say('nine banks said no', 'Two banks said no.')]).toEqual(['far', null, 'turned', null, 'far', 'far'])
  })
})
describe('times written short', () => {
  it('fit the years and the quarters a text gives', () => {
    const f = (a: string, b: string) => numbersIn(a).periods.map(p => periodFits(p, toldOf(b)))
    expect([f('FY2025', 'in 2025'), f('FY24', 'in 2025'), f('Q3 2025', 'the third quarter of 2025'), f('Q2 2025', 'the third quarter of 2025'), f('2024/25', 'from 2024 to 2025'), f('2024/25', 'in 2024'), f('H1 2026', 'the first half of 2026'), f('Q3', 'the third quarter'), f('Q3 FY25', 'Q3 2025')]).toEqual([[true], [false], [true], [false], [true], [false], [true], [true], [true]])
    expect([numbersIn('2025-07-01').periods, numbersIn('2024/25').numbers, numbersIn('2024/27').periods]).toEqual([[], [], []]); expect([momentOf('FY2025'), fitOf(numbersIn('2025').numbers[0], numbersIn('2025').numbers)]).toEqual([[2025], 'same'])
  })
  it('spoken days and years are read as dates', () => {
    expect(datesInDigits('On the ninth of May, and in March twenty twenty-six, and April the twenty-first.')).toBe('On 9 May, and in March 2026, and 21 April.'); expect(datesInDigits('In March of twenty twenty-six it may be the first.')).toBe('In March 2026 it may be the first.'); expect(datesInDigits('May two thousand and nine')).toBe('May 2009')
  })
})
describe('comparisons in words', () => {
  it.each<[string, string, string | null]>([
    ['In two years the bill had tripled.', 'It was £3 million, after £2 million.', 'tripled'], ['the bill had doubled', 'It rose from £3.0 million to £5.8 million.', null], ['the bill had doubled', 'It was £3.0 million. A year later it was £6.1 million.', null], ['Profits halved', 'It was £3 million.', 'halved'], ['Profits tripled', 'It owed £8.1 million; its profit was £2.7 million.', 'tripled'], ['Profits halved', 'It halved.', null], ['lost a third of its customers', '33% of its customers left.', null], ['lost a third of its customers', 'It lost customers.', 'a third'],
    ['the third act', '', null], ['its largest loss in its history', 'It lost £3 million.', 'its largest loss in its history'], ['the biggest loss ever', 'It was the largest loss ever.', null], ['a record loss', 'It lost £3 million.', 'record loss'], ['Sales had grown by a quarter', '£61.0 million for 2025, after £48.5 million in 2024.', null], ['a quarter of a century', '', null],
  ])('%s', (text, told, want) => { expect(comparedAnew(text, toldOf(told))).toBe(want) })
})

// ── P1Z: what the reading of VF3 found ──
describe('two figures of one size that are not one figure (P1Z)', () => {
  const one = (t: string) => numbersIn(t).numbers[0], fit = (a: string, b: string) => fitOf(one(a), toldOf(b).numbers)
  it('days are not weeks though both are late, and a word such as "new" counts nothing', () => {
    expect([fit('90 weeks late', 'paid 90 days late'), fit('18 months later', '18 days later'), fit('30 working weeks', '30 working days'), fit('90 days late', 'paid 90 days late')]).toEqual([null, null, null, 'same'])
    expect([fit('40 new jobs', '40 new claims'), fit('40 loan offers', '40 loan refusals'), fit('40 new claims', '40 new claims'), fit('640 closures', 'It rose to 640.')]).toEqual(['bare', 'bare', 'same', 'bare'])
  })
  it('a loss is no profit, and only where every text tells the other', () => {
    const w = (a: string, b: string) => wrongSide(one(a), toldOf(b).numbers)
    expect([w('A £4 million profit', 'a loss of £4 million'), w('A £4 million loss', 'a profit of four million pounds'), w('A £4 million profit', 'a loss of £4 million; a profit of £4 million'), w('£4 million', 'a loss of £4 million'), w('A £4 million profit', 'It owed £4 million'), w('A profit of £4 million, not a loss', 'a loss of £4 million')]).toEqual([true, true, false, false, false, true])
  })
  it('a loss that rose is no contradiction of a result that dropped to it', () => { expect(turnedRound(one('The loss rose to £9 million'), toldOf('The result dropped to a loss of £9 million.').numbers)).toBe(false) })
  it('a rounded number that says so may be near; a share in words is one in digits; 24/7 is no figure', () => {
    const near = (a: string) => nearAbout(one(a), toldOf('£4.2 million').numbers); expect([near('About £4 million'), near('£4 million'), near('about £5 million'), near('about $4 million')]).toEqual([true, false, false, false])
    expect([fit('50% of its sales', 'half of its sales'), fit('25% of its sales', 'a quarter of its sales'), fit('75% of its sales', 'three quarters of its sales'), fit('25%', 'a quarter of a century')]).toEqual(['same', 'same', 'same', null]); expect(numbersIn('Open 24/7').numbers).toEqual([])
  })
  it.each<[string, string, string | null]>([
    ['Profits grew fivefold', 'Profits rose.', 'fivefold'], ['Profits grew tenfold', 'from £1 million to £10 million', null], ['a six-fold rise', 'Profits rose.', 'six-fold'],
    ['its largest loss ever', 'It lost its largest customer.', 'its largest loss ever'], ['its largest loss ever', 'It was the largest annual loss since it began.', null], ['the largest in its history', 'It was the largest sale.', null],
  ])('comparisons: %s', (text, told, want) => { expect(comparedAnew(text, toldOf(told))).toBe(want) })
})

// ── YL1: what the reading of P1Z found ──
describe('profit, loss and what "about" may round (YL1)', () => {
  const one = (t: string) => numbersIn(t).numbers[0], near = (a: string, b: string) => nearAbout(one(a), toldOf(b).numbers)
  it('"before tax" and "after tax" belong to the profit or the loss', () => {
    expect([one('a loss before tax of £9 million').side, one('Profit after tax was £9 million').side, one('It fell to £9 million before the loss').side]).toEqual(['loss', 'profit', ''])
    expect(wrongSide(one('A £9 million profit'), toldOf('a loss before tax of £9 million').numbers)).toBe(true)
  })
  it('a spoken profit is held to a written loss', () => {
    const say = (line: string, told: string) => spokenNumbers(line).map(s => spokenAgainst(s, toldOf(told)))[0]
    expect([say('It made a profit of seven million pounds.', 'It made a loss of £7 million.'), say('It made a loss of seven million pounds.', 'It made a loss of £7 million.'), say('It made a profit of seven million pounds.', 'a loss of £7 million; a profit of £7 million'), say('It made seven million pounds.', 'It made a loss of £7 million.')]).toEqual(['side', null, null, null])
  })
  it('"about" looks at what is counted, which way it leans, and at the side', () => {
    expect([near('About 40 shops', '42 days'), near('About 40 shops', '42 shops'), near('More than £4 million', '£3.7 million'), near('More than £4 million', '£4.2 million'), near('Up to £4 million', '£4.2 million'), near('Nearly £4 million', '£3.9 million'), near('A profit of about £4 million', 'a loss of £4.2 million'), near('A loss of about £4 million', 'a loss of £4.2 million')]).toEqual([false, true, false, true, false, true, false, true])
  })
  it('a stretch of time is no share, a part of a figure is one (E1G)', () => {
    const has = (t: string) => toldOf(t).numbers.some(n => n.unit === '%'), anew = (t: string) => comparedAnew(t, toldOf('Sales were £3 million.')) !== null
    const shares = ['The loss was half of the year before.', 'Half of the 2023 profit was gone.', 'It sold a quarter of the 2024 sales.', 'That was three quarters of 2022 revenue.', 'The other half of its profit came from one customer.'.replace('its profit', 'the profit'), 'It paid the second half of the debt.', 'A quarter of the year before.']
    const own = ['In the first half of the financial year, sales rose.', 'The second half of the tax year is quiet.', 'In the first half of the accounting year', 'The first half of January was cold.', 'In the first half of next year', 'The first half of each year', 'In the first half of the 1990s', 'The second half of the twentieth century', 'The second half of the chapter shows it.', 'Three quarters of the year were gone.', 'Half of the year ended.', 'Half of the financial year was gone.', 'A quarter of the tax year had passed.', 'Half of January was gone.', 'Half of the 1990s was gone.', 'She spent half of the day on the bank reconciliation.', 'The first half of the income tax year ends.', 'The first half of the tax return asks who you are.', 'The second half of the cash flow statement shows it.', 'The first half of the profit and loss account ends there.', 'He worked half of the week from home.', 'Half of the working week was gone.', 'We are a quarter of the way through the year.', 'Half of the notice period was over.', 'The second half of the payment run goes out.', 'The second half of the balance sheet lists it.', 'The first half of the sales season', 'In the second half of our story', 'In the first half of 2026 sales rose.', 'In the second half of the year costs fell.', 'In the first half of January cash was short.']
    const sums = ['The second half of the grant was paid in July.', 'The other half of the refund came later.', 'The first half of the deposit is due.', 'The second half of the VAT was late.', 'The last half of the pension contributions came.', 'The second half of the fine was paid.', 'The other half of the balance is owed.', 'The first half of the invoice was paid.', 'It paid the second half of the loan.', 'The other half of the unpaid tax came later.', 'The first half of the money went to wages.', 'Half of the January sales came late.', 'Half of the financial year\u2019s profit was gone.']
    expect(own.filter(has)).toEqual([]); expect(own.filter(anew)).toEqual([]); expect(sums.filter(t => !has(t))).toEqual([]); expect(sums.filter(t => !anew(t))).toEqual([])
    const times = ['Half of the year was gone.', 'By then half of the year had gone.', 'Half of 2025, and no bill.', 'A quarter of the year passed.', 'In the second half of the year, sales rose.', 'In the first half of the year before, sales rose.', 'The second half of the film shows it.', 'Half of last year went by.', 'After three quarters of the year.', 'Half of the decade is left.']
    expect(shares.filter(t => !has(t))).toEqual([]); expect(shares.filter(t => !anew(t))).toEqual([])
    expect(times.filter(has)).toEqual([]); expect(times.filter(anew)).toEqual([])
  })
  it('half a year is no share', () => {
    const has = (t: string) => toldOf(t).numbers.some(n => n.unit === '%'); expect(['in the first half of 2026', 'the second half of the year', 'the first three quarters of 2026', 'half of 2026', 'the second half of its history', 'the first three quarters of the plan', 'half of its sales', 'three quarters of its shops'].map(has)).toEqual([false, false, false, false, false, false, true, true])
  })
})

describe('what the reading of YL1 found (E1A)', () => {
  const one = (t: string) => numbersIn(t).numbers[0], near = (a: string, b: string) => nearAbout(one(a), toldOf(b).numbers)
  it('"no more than" is at most so much, "no less than" at least', () => {
    expect([near('No more than £4 million', '£4.3 million'), near('No more than £4 million', '£3.9 million'), near('Not less than £4 million', '£3.7 million'), near('Not less than £4 million', '£4.2 million'), near('At most £4 million', '£3.8 million'), near('At most £4 million', '£4.2 million')]).toEqual([false, true, false, true, true, false])
  })
  it('a figure in words keeps its direction', () => {
    const said = spokenAsShown(spokenNumbers('More than four million pounds')[0]); expect([said.lean, nearAbout(said, toldOf('£3.7 million').numbers), nearAbout(said, toldOf('£4.2 million').numbers), spokenAsShown(spokenNumbers('no more than four million pounds')[0]).lean]).toEqual([1, false, true, -1])
  })
  it('a share of the year\'s profit is a share; a share of the year is time; a profit warning tells no profit; interest rates end a clause', () => {
    const has = (t: string) => toldOf(t).numbers.some(n => n.unit === '%'); expect(['half of the year\u2019s profit', "half of 2025's revenue", 'a quarter of 2025\u2019s sales', 'a quarter of the year', 'a quarter of 2026', 'three quarters of the year\u2019s sales', 'a quarter of its sales'].map(has)).toEqual([true, true, true, false, false, true, true])
    // E1D: the same in the rule for comparisons, which read "half of" and "a quarter of" the year as a ratio.
    const anew = (t: string) => comparedAnew(t, toldOf('Sales were £3 million.')); expect(['In the first half of the year sales rose.', 'By the second half of 2026 it was gone.', 'A quarter of the year had gone.', 'The first three quarters of the year were calm.', 'They paid half of the bill.', "It lost half of the year's profit.", 'It kept a quarter of its staff.', 'It kept half its staff.'].map(t => anew(t) !== null)).toEqual([false, false, false, false, true, true, true, true])
    const near = (a: string, b: string) => nearAbout(one(a), toldOf(b).numbers); expect([near('Fewer than 4,000 shops', '3,900 shops'), near('Fewer than 4,000 shops', '4,100 shops'), near('No fewer than 4,000 shops', '4,100 shops')]).toEqual([true, false, true])
    expect([spokenAsShown(spokenNumbers('no fewer than forty shops')[0]).lean, spokenAsShown(spokenNumbers('fewer than forty shops')[0]).lean]).toEqual([1, -1])
    expect([one('the profit warning gave £4 million').side, one('a profit of £4 million').side]).toEqual(['', 'profit']); expect(one('Profit rose to £5 million after interest rates fell').dir).toBe(1)
  })
})
