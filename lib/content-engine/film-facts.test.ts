// The reader of figures and dates behind the check of a film (VF2).
import { describe, expect, it } from 'vitest'
import { fitOf, momentOf, monthsOf, numbersIn, outOfOrder, saidBy, spokenFits, spokenNumbers, strangeDates } from './film-facts'

const read = (text: string) => numbersIn(text).numbers.map(n => [n.value, n.unit])
describe('the numbers of a text', () => {
  it.each<[string, [number, string][]]>([
    ['£4.2 million', [[4_200_000, '£']]], ['£4.2mn and $3bn', [[4_200_000, '£'], [3e9, '$']]], ['12.5 per cent', [[12.5, '%']]], ['17% [s1][s2]', [[17, '%']]], ['2.5x', [[2.5, 'x']]], ['£1.2 trillion', [[1.2e12, '£']]],
    ['89 days, after 61 days in 2024.', [[89, 'things'], [61, 'things'], [2024, '']]], ['9 million pounds', [[9e6, '£']]], ['ETB 45,000', [[45000, 'ETB']]], ['On 4 March 2026, 1,250 shops', [[4, ''], [2026, ''], [1250, 'things']]], ['the 1990s and the 4th', [[1990, ''], [4, '']]], ['from 61 to 89 when it closed', [[61, ''], [89, '']]], ['none', []],
  ])('reads %s', (text, want) => { expect(read(text)).toEqual(want) })
  it('keeps names and what it cannot read apart', () => {
    expect(numbersIn('IFRS 16 and Section 172')).toMatchObject({ numbers: [], names: ['IFRS 16', 'Section 172'] })
    expect(numbersIn('It rose. [s1][s12]')).toEqual({ numbers: [], names: [], odd: [] })
    expect(numbersIn('FY24, 640zz, COVID-19').odd).toEqual(['FY24', '640zz', 'COVID-19'])
  })
  it('says how one fits another: the same thing, a bare number, or another figure', () => {
    const fit = (a: string, b: string) => fitOf(numbersIn(a).numbers[0], numbersIn(b).numbers)
    expect([fit('£17', '17%'), fit('17%', 'a 17 per cent rise'), fit('£8.1 million', '8.1 million'), fit('8.1 million', '£8.1 million'), fit('17', '17%'), fit('89 days', '89'), fit('5 customers', '£5'), fit('£5', '$5')]).toEqual([null, 'same', 'bare', 'same', null, 'same', null, null])
  })
})
describe('the numbers a narrator speaks', () => {
  const said = (line: string) => spokenNumbers(line).map(s => s.value)
  it.each<[string, number[]]>([
    ['just over four million pounds', [4e6]], ['four point two five million', [4.25e6]], ['forty-eight and a half', [48.5]], ['two and a half million', [2.5e6]], ['half a million', [5e5]], ['a hundred', [100]], ['nine hundred and twenty thousand', [920_000]], ['twenty twenty-six', [2026]], ['nineteen ninety', [1990]], ['twenty oh nine', [2009]],
    ['two thousand and nine', [2009]], ['on the twenty-fourth of March', []], ['thirty-nine million, then sixty-one', [39e6, 61]], ['one, two, three', [1, 2, 3]], ['nobody noticed', []],
  ])('hears %s', (line, want) => { expect(said(line)).toEqual(want) })
  it('is near a figure of the texts, or not; a year is exact', () => {
    const told = numbersIn('sales of £39.2 million in 2023; £14.9 million was owed').numbers, near = (line: string) => spokenNumbers(line).map(s => spokenFits(s, told))
    expect([near('thirty-nine million'), near('almost fifteen'), near('fifty million'), near('twenty twenty-three'), near('twenty twenty-two'), near('three')]).toEqual([[true], [true], [false], [true], [false], [true]])
  })
})
describe('dates and sources', () => {
  it('reads months with their year, and finds a day or a month the text does not give', () => {
    expect(monthsOf('In March and April 2026, on 2025-07-01 and 03/12/2024.').sort()).toEqual(['2024-12', '2025-07', '2026-03', '2026-04'])
    expect(strangeDates('On 3 May 2025', 'It opened on 3 March 2025.')).toEqual({ days: ['3 May', 'May 2025'], months: [] })
    expect(strangeDates('In March 2024', 'It opened on 3 March 2025.')).toEqual({ days: [], months: ['March 2024'] }); expect(strangeDates('On 3 March 2025', 'on 3 and 4 March 2025')).toEqual({ days: [], months: [] })
  })
  it('puts labels in their order as far as they say when', () => {
    expect([momentOf('14 April 2026'), momentOf('Q3 2025'), momentOf('2024'), momentOf('later')]).toEqual([[2026, 4, 14], [2025, 7], [2024], []])
    expect([outOfOrder(['2009', '2022', '4 March 2026', '14 April 2026']), outOfOrder(['14 April 2026', '4 March 2026']), outOfOrder(['2026', 'March 2026']), outOfOrder(['Q2 2025', 'Q1 2025']), outOfOrder(['5 March 2026', '4 March 2026'])]).toEqual([-1, 1, -1, 1, 1])
  })
  it('gives a source its own sentences, and those that cite none', () => { expect(saidBy('It rose by 4%. [s1] It borrowed £10 million. [s2] That is much.', 's2')).toBe('It borrowed £10 million[s2].\nThat is much.') })
})
