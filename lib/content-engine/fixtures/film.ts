// An INVENTED documentary and the invented texts it is made from (C6): no company, person or figure in it is real. The tests hold
// the gate to it, and the maker in our private repository was drawn with it.
import type { Brief, CompiledPrompt, FilmMaterial, FilmOutput, FilmScene } from '../types'
import { ENGINE_NAME } from '../version'

const FILLER = Array.from({ length: 45 }, () => 'Every business keeps one record of what it earns and another of the money that moves, and a careful reader looks at both before saying how it does.').join('\n')
export const FILM_MATERIALS: FilmMaterial[] = [
  { id: 'm1', kind: 'note', title: 'Profit and cash: why the two differ', sources: [], text: `Profit is what a business earned in a period less what that cost. Cash is the money that came in less the money that went out. A sale on credit is profit on the day of the sale and cash on the day the customer pays.
Worked example. Ada sells cakes for £900 in January and gives her customer 60 days to pay. The ingredients cost £500 and are paid at once. Her profit in January is £400. Her cash in January falls by £500. In March the £900 arrives.
Three things lie between profit and cash: receivables, what customers still owe; inventory, what was bought and is not sold yet; and payables, what the business itself still owes.\n${FILLER}` },
  { id: 'm2', kind: 'note', title: 'The cash conversion cycle', sources: [], text: 'The cash conversion cycle counts the days between paying a supplier and being paid by a customer. Days inventory are added to days receivables, and days payables are taken off. A cycle of 40 days means that the business finances 40 days of its own trade. Growth makes the sum larger: twice the sales need about twice the money in between.' },
  { id: 'm3', kind: 'news', title: 'Marlow Vale Bakeries reports a profit and a fall in cash', sources: [
    { id: 's1', line: 'Marlow Vale Bakeries plc, Annual report 2025 (invented for tests)' }, { id: 's2', line: 'Register of Company Notices, Notice of 14 April 2026 (invented for tests)' }],
  text: `On 4 March 2026 Marlow Vale Bakeries plc reported sales of £61.0 million for 2025, after £48.5 million in 2024 and £39.2 million in 2023. [s1] Its profit was £4.2 million. [s1] Cash used in operations was £6.8 million. [s1]
Receivables stood at £14.9 million at the end of 2025, after £8.1 million a year earlier; inventory rose from £3.0 million to £5.6 million. [s1] The average customer paid after 89 days, after 61 days in 2024. [s1]
The report says that "growth has been faster than the cash that pays for it". [s1] On 14 April 2026 the company announced a loan of £10 million and shorter terms for new customers. [s2] It has not said how many customers accept them. [s2]
Marlow Vale was founded in 2009 and opened its third bakery in 2022. [s1]` },
]
export const FILM_BRIEF: Brief = { contentType: 'documentary-script', topic: 'Why a company can make a profit and run out of cash', level: 'acca', subject: 'financial-accounting', jurisdiction: 'uk-ifrs', film: { format: 'documentary', materials: FILM_MATERIALS } }
export const NEWS_FILM_BRIEF: Brief = { ...FILM_BRIEF, contentType: 'news-film-script', topic: 'Marlow Vale Bakeries reports a profit and a fall in cash', film: { format: 'news-brief', materials: [{ ...FILM_MATERIALS[2], id: 'm1' }] } }

type Draft = Omit<FilmScene, 'id' | 'reading'> & { reading?: boolean }
const s = (layout: string, kicker: string, heading: string, subheading: string, sources: string[], elements: [number, string, string][], narration: string[], reading = false): Draft =>
  ({ layout, reading, kicker, heading, subheading, sources, elements: elements.map(([cue, title, text]) => ({ cue, title, text })), narration })

const SCENES: Draft[] = [
  s('title_card', 'Profit and cash', 'The bakery that earned and ran dry', '', ['s1'], [], [
    'In March of twenty twenty-six, a bakery company published its best year.',
    'Sales had grown by a quarter.',
    'There was a profit of more than four million pounds.',
    'And six weeks later, it went out to borrow ten million.',
    'Nothing was missing, and there was no mistake in the books.',
    'So how does a company earn money, and run out of it, in the same twelve months?']),
  s('key_figure', 'The puzzle', 'Two true figures for one year', 'Marlow Vale Bakeries, 2025', ['s1'], [[1, 'Profit for the year', '£4.2 million'], [3, 'Cash used in operations', '£6.8 million']], [
    'Two figures stand in the same annual report.',
    'The first is the profit: just over four million pounds.',
    'By that figure, the year was a good one.',
    'The second is the cash that the work itself used up: nearly seven million.',
    'By that figure, the company was going out of business, one good month at a time.',
    'Both are correct.',
    'To see why, we have to go back to a much smaller kitchen.']),
  s('act_card', 'Part one', 'What a sale really is', '', [], [], ['Every business is two stories at once.', 'One is about what was earned.', 'The other is about what was paid.']),
  s('worked_example', 'An example', 'Ada sells a cake on credit', 'An invented baker, for the arithmetic', ['m1'], [[1, 'Sale in January', '£900'], [3, 'Ingredients, paid at once', '£500'], [5, 'Profit in January', '£400'], [7, 'Cash in January', 'down by £500']], [
    'Take a baker called Ada, who exists only for this example.',
    'In January she sells cakes for nine hundred pounds.',
    'Her customer is a café, and the café has sixty days to pay.',
    'The flour, the butter and the eggs cost five hundred, and the shop wanted its money that morning.',
    'Now ask how January went.',
    'She earned four hundred pounds: nine hundred, less what it cost.',
    'That is her profit, and it is real.',
    'But her purse is five hundred pounds lighter than it was on New Year\'s Day.',
    'The café will pay in March.',
    'Until then, Ada has a profit and no money.']),
  s('two_column_compare', 'Two clocks', 'When is it earned, when is it paid?', '', ['m1'], [[1, 'Profit', 'counts the sale on the day of the sale'], [3, 'Cash', 'counts it on the day the customer pays']], [
    'Accountants keep two clocks.',
    'Profit counts a sale on the day it is made.',
    'The work is done, the cakes are gone, the money is owed.',
    'Cash counts it on the day the customer pays.',
    'Most of the time the two clocks run close together, and nobody notices.',
    'Trouble begins when they drift apart.']),
  s('definition_diagram', 'In between', 'What lies between profit and cash', '', ['m1'], [[1, 'Receivables', 'what customers still owe'], [3, 'Inventory', 'bought, and not sold yet'], [5, 'Payables', 'what the business still owes']], [
    'Three things can stand between the two clocks.',
    'The first is receivables, which is a long word for what customers still owe.',
    'Ada\'s nine hundred pounds spent two months there.',
    'The second is inventory: what was bought, and has not been sold yet.',
    'Flour in a storeroom is money that cannot pay a wage.',
    'The third works the other way: payables, what the business itself still owes.',
    'A supplier who waits is lending money, quietly and without a contract.',
    'And so a small baker already holds the whole answer.',
    'What we need now is a larger one.']),
  s('numbered_process', 'Two months', 'What Ada does in the meantime', 'The same invented baker', ['m1'], [[1, 'January', 'pays £500 for ingredients'], [4, 'February', 'bakes again, still unpaid'], [6, 'March', 'the £900 arrives']], [
    'Follow her a little further.',
    'In January she paid for the ingredients.',
    'In February the café was pleased, and ordered the same again.',
    'She could have said no, and nobody who runs a business ever does.',
    'So she bought flour once more, and still had not seen a penny for the first cakes.',
    'By now two orders were out of the door, and both had been paid for by her.',
    'In March the nine hundred pounds arrived.',
    'For a day or two she felt rich.',
    'Then she bought the ingredients for the third order.',
    'Notice what happened: the café grew, Ada grew, and her purse did not.',
    'The better it went, the longer she had to wait for the money it brought.']),
  s('act_card', 'Part two', 'The years of growth', '', [], [], ['Marlow Vale was not a careless company.', 'It was a popular one.']),
  s('timeline', 'The company', 'From one bakery to a public company', '', ['s1', 's2'], [[1, '2009', 'the company is founded'], [2, '2022', 'the third bakery opens'], [4, '4 March 2026', 'a profit of £4.2 million is reported'], [6, '14 April 2026', 'a loan of £10 million is announced']], [
    'Its history takes four dates.',
    'It was founded in two thousand and nine.',
    'It opened its third bakery in twenty twenty-two,',
    'and from there it grew faster than it ever had.',
    'On the fourth of March, twenty twenty-six, it reported its profit.',
    'Investors had a growing company in front of them, and a growing company looks healthy.',
    'And on the fourteenth of April it announced that it was borrowing.']),
  s('line_chart', 'Sales', 'Sales, year by year', 'In millions of pounds', ['s1'], [[1, '2023', '£39.2 million'], [2, '2024', '£48.5 million'], [4, '2025', '£61.0 million']], [
    'Look at the sales first, because everybody did.',
    'In twenty twenty-three they came to thirty-nine million pounds.',
    'A year later, forty-eight and a half.',
    'New shops wanted bread, and supermarkets wanted more of it than shops.',
    'And in twenty twenty-five, sixty-one million.',
    'Each year the curve grows steeper.',
    'It is the kind of line that is framed and hung in a corridor.',
    'But a sale to a supermarket is not a sale over a counter.',
    'The supermarket takes the bread today, and pays when its own rules say so.']),
  s('bar_chart', 'Receivables', 'What customers owed at the end of the year', 'In millions of pounds', ['s1'], [[1, '2024', '£8.1 million'], [2, '2025', '£14.9 million']], [
    'So here is the figure that nobody framed.',
    'At the end of twenty twenty-four, customers owed the company eight million pounds.',
    'One year later they owed it almost fifteen.',
    'Sales had grown by a quarter; the unpaid bills had nearly doubled.',
    'Every one of those pounds had already been counted as earned.',
    'Not one of them could be used to pay for flour.']),
  s('key_figure', 'Waiting', 'How long the average customer took', '', ['s1'], [[1, 'Days to pay, 2024', '61 days'], [2, 'Days to pay, 2025', '89 days']], [
    'And there was a second movement under the first.',
    'In twenty twenty-four the average customer paid after sixty-one days.',
    'In twenty twenty-five, after eighty-nine.',
    'Four more weeks, on every loaf.',
    'The company was not only selling more.',
    'It was also waiting longer, and that is what turned a slope into a cliff.']),
  s('two_column_compare', 'Counter and credit', 'Two ways to sell a loaf', '', ['m1'], [[1, 'Over the counter', 'paid on the day it is sold'], [4, 'On credit', 'paid when the customer pays']], [
    'Think of the two ways in which this company could sell a loaf.',
    'Over the counter, the money is in the till before the bag is closed.',
    'A bakery that sells like that can grow for years and hardly notice.',
    'Every new customer brings the money for the next sack of flour.',
    'On credit, it is the other way round.',
    'Every new customer has to be paid for first.',
    'The wages, the ovens, the vans and the flour are all due now.',
    'The money for them is a promise, and a promise with a date on it.',
    'Marlow Vale had been changing from the first kind of bakery into the second.',
    'Its sales told that story as a success, and its bank account told it as a drought.']),
  s('act_card', 'Part three', 'The arithmetic of waiting', '', [], [], ['There is a way to measure this, and it is older than any software.', 'You count the days.']),
  s('numbered_process', 'The cycle', 'Counting the days', '', ['m2'], [[1, 'Days inventory', 'from buying to selling'], [3, 'Add days receivables', 'from selling to being paid'], [5, 'Take off days payables', 'the time suppliers give']], [
    'It goes in three steps.',
    'First, count the days that goods lie in the storeroom before they are sold.',
    'For bread that is short; for tinned fruit it is not.',
    'Then add the days until the customer pays.',
    'This is where Marlow Vale lost its four weeks.',
    'And last, take off the days that your own suppliers are willing to wait.',
    'What is left is called the cash conversion cycle.',
    'It is a plain thing with a grand name: how long your money is away from home.']),
  s('card_grid', 'What it means', 'A cycle of forty days', '', ['m2'], [[1, 'The gap', '40 days of trade to finance'], [3, 'Growth', 'twice the sales, twice the gap']], [
    'Suppose the answer is forty.',
    'Then the business has to pay for forty days of its own trade, out of its own pocket, for as long as it lives.',
    'That sounds like a fixed price, and it is not.',
    'Sell twice as much, and the forty days cost twice as much.',
    'The better the business does, the more of its own money it has to leave lying with other people.',
    'Growth does not cure this.',
    'Growth is what makes it worse.']),
  s('bar_chart', 'Inventory', 'Goods waiting to be sold', 'In millions of pounds', ['s1'], [[1, 'End of 2024', '£3.0 million'], [2, 'End of 2025', '£5.6 million']], [
    'The storeroom tells the same story in a lower voice.',
    'At the end of twenty twenty-four it held goods for three million pounds.',
    'A year later, more than five and a half.',
    'Bigger orders need fuller shelves.',
    'That was money too: paid out, stacked up, and waiting.']),
  s('checklist', 'Three levers', 'What can shorten the wait', '', ['m2', 'm1'], [[1, 'Sell sooner', 'keep less in the storeroom'], [3, 'Be paid sooner', 'agree fewer days with customers'], [5, 'Pay later', 'agree more days with suppliers']], [
    'If the wait is the problem, there are only three places to shorten it.',
    'Goods can spend fewer days in the storeroom.',
    'That asks for better planning, and now and then for the courage to run out of something.',
    'Customers can be given fewer days to pay.',
    'That asks for a conversation which most sellers would rather not have.',
    'And suppliers can be asked to wait a little longer.',
    'That one is tempting, because it is only a letter.',
    'But somewhere a supplier is counting days as well, and the drought has only moved house.',
    'None of the three costs much, and none of them is quick.',
    'That is why companies so often discover them late.']),
  s('act_card', 'Part four', 'The bill arrives', '', [], [], ['None of this was hidden.', 'It had been written down, in plain words, by the company itself.']),
  s('quotation', 'In its own words', 'The report had said it', '', ['s1'], [[1, 'Marlow Vale Bakeries, annual report 2025', 'growth has been faster than the cash that pays for it']], [
    'On a page that few people quote, the report explains the year in one line.',
    'Growth, it says, has been faster than the cash that pays for it.',
    'Eleven words, and the whole film is in them.',
    'It is an unusually honest sentence.',
    'It is also easy to miss, between two photographs of bread.']),
  s('key_figure', 'April', 'The answer in April', '', ['s2'], [[1, 'Loan announced on 14 April 2026', '£10 million']], [
    'Six weeks after the profit came the other announcement.',
    'The company would borrow ten million pounds.',
    'And it would give new customers less time to pay.',
    'The first of these buys time.',
    'The second goes to the cause.',
    'How many customers accept the shorter terms, the company has not said.']),
  s('two_column_compare', 'Two remedies', 'Money, or time?', '', ['s2', 'm2'], [[1, 'Borrow', 'fills the gap and leaves it open'], [3, 'Shorter terms', 'close the gap and may cost sales']], [
    'It is worth seeing how different those two are.',
    'A loan fills the gap, and leaves it exactly as wide as it was.',
    'If sales grow again, the gap will grow with them, and there will be interest to pay.',
    'Shorter terms close the gap itself.',
    'But a customer who is asked to pay sooner may buy somewhere else.',
    'There is no third door.',
    'Every growing company in the world stands in front of these two.']),
  s('card_grid', 'What to watch', 'A sign that comes early', '', ['s1'], [[2, 'The sign', 'bills growing faster than sales'], [5, 'Against it', 'one large customer can explain a year']], [
    'Our reading is this.',
    'The profit was never the thing to watch.',
    'The sign stood in the report a year earlier, in two lines that anyone can compare: sales, and what customers owe.',
    'When the second grows faster than the first, the clocks are drifting.',
    'That holds for a bakery, and it holds for the café next door.',
    'The strongest point against it is that a single large customer can bend one year.',
    'So look at two years, not one.'], true),
  s('checklist', 'The answer', 'Why a profit can run out of money', '', ['m1', 's1'], [[2, 'Profit', 'is counted when a sale is made'], [3, 'Cash', 'is counted when it is paid'], [4, 'Growth', 'widens the space between them'], [6, 'Compare', 'sales with what customers owe']], [
    'So, how does a company earn money and run out of it?',
    'By waiting.',
    'Profit is counted when the sale is made.',
    'Cash is counted when the customer pays.',
    'And growth, the thing everybody wishes for, pulls the two apart.',
    'Marlow Vale did not fail at baking, or at selling.',
    'It forgot to ask how long the money would be away.',
    'Ada, by the way, got her nine hundred pounds in March.',
    'Before the next order, it is worth asking who pays for the wait.']),
]

export function filmOutput(compiled: CompiledPrompt): FilmOutput {
  return JSON.parse(JSON.stringify({
    engine: ENGINE_NAME, promptId: compiled.promptId, promptVersion: compiled.promptVersion, blueprint: 'documentary-script', contentType: 'documentary-script',
    title: 'Why a company can make a profit and run out of cash',
    summary: 'A growing bakery company reports a good profit and borrows ten million pounds six weeks later. A film about the days between a sale and its payment.',
    keyTerms: ['profit', 'cash', 'receivables', 'cash conversion cycle'], validAsAt: null, sourceSectionsCovered: [],
    film: {
      question: 'How does a company earn money and run out of it in the same year?', thumbnailText: 'Profit without cash',
      description: 'In March 2026 a growing bakery company reported a profit of more than four million pounds, and six weeks later it borrowed ten million. Nothing had gone wrong in its books. This film follows the money from one small kitchen to a public company and shows what lies between a profit and the cash that ought to follow it: the bills that customers have not paid yet, the goods that wait in a storeroom, and the time that suppliers give. It explains the cash conversion cycle with one plain example, shows how growth makes the gap wider and not narrower, and ends with two lines of any annual report that anybody can compare. It is made for students of accounting and finance, for people who run a business, and for everybody who has ever wondered how a company with full order books can run short of money.',
      tags: ['profit and cash flow', 'cash conversion cycle', 'working capital', 'receivables explained', 'why companies run out of cash', 'profit versus cash', 'cash flow documentary', 'accounting documentary', 'days receivables', 'growing too fast'],
      scenes: SCENES.map((x, i) => ({ id: i + 1, ...x })),
    },
  }))
}
