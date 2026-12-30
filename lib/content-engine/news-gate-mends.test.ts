// The mends of the News gate (release D1c, after the reading of D1a): true sentences that were refused, and untrue or unfair
// ones that passed. Every company and person is invented.
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled } from './compiler'
import { NEWS_BRIEF_FIXTURE, newsOutput } from './fixtures/news'
import { runGate } from './gate'
import { newsDay, sentenceRisks } from './news-gate'
import type { Brief, CompiledPrompt, NewsOutput, ParagraphBlock } from './types'

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
function compiled(change: (b: Brief) => void = () => {}): CompiledPrompt { const b = clone(NEWS_BRIEF_FIXTURE); change(b); const c = compilePrompt(b); if (!isCompiled(c)) throw new Error(JSON.stringify(c.findings)); return c }
const C = compiled()
/** A brief whose official source holds one more sentence. */
const withPassage = (more: string) => compiled(b => { b.sources![0].passage += ` ${more}` })
const para = (o: NewsOutput, section: number, block = 0) => o.news.sections[section].blocks[block] as ParagraphBlock
function after(change: (o: NewsOutput) => void, c = C): string[] { const o = newsOutput(c); change(o); return runGate(JSON.stringify(o), c).findings.map(f => `${f.severity} ${f.check}: ${f.message}`) }
/** What the gate says of one more sentence in "Our reading", of one check: "error", "warning" or "". */
function of(check: string, text: string, c = C, section = 1): string {
  const list = after(o => { para(o, section).text += ` ${text}` }, c).filter(x => x.includes(` ${check}: `) && !x.includes('Mara Holt is named, as'))
  return list.some(x => x.startsWith('error')) ? 'error' : list.length > 0 ? 'warning' : ''
}

describe('advice is about an investment', () => {
  it.each(['Companies must hold a general meeting within six months.', 'You can avoid the penalty by filing before 31 January 2027.', 'Every firm should hold its records for six years.'])('lets a duty stand: %s', s => { expect(of('news.advice', s)).toBe('') })
  it.each(['Shareholders must approve the sale.', 'You can invest part of the cash in new vans.'])('shows, and does not refuse: %s', s => { expect(of('news.advice', s)).toBe('warning') })
  it.each(['Buy the shares before April.', 'Sell your shares now.', 'Avoid the stock until the count is done.', 'At this price the shares offer real value.', 'Patient holders will be rewarded.', 'You should hold the shares.', 'You should invest in the company.', 'Now is the time to invest in the group.', 'Investors should wait.'])('refuses: %s', s => { expect(of('news.advice', s)).toBe('error') })
})

describe('a word for wrongdoing', () => {
  it('is not one inside the name of an office, an agency or an Act, in the title too', () => {
    expect(of('news.fairness', 'The Serious Fraud Office opened an office in Leeds.')).toBe(''); expect(of('news.fairness', 'The Fraud Act 2006 and the Bribery Act 2010 apply.')).toBe('')
    expect(after(o => { o.title = 'Serious Fraud Office opens an office in Leeds' }).some(x => x.startsWith('error news.fairness'))).toBe(false)
  })
  it.each(['Firms need better controls against theft of stock.', 'It becomes a criminal offence to file late.', 'The test helps to prevent fraud.'])('is shown when nobody is accused: %s', s => { expect(of('news.fairness', s)).toBe('warning') })
  it('is refused in a general form too, once a second word in the sentence accuses', () => { expect(of('news.fairness', 'Controls against theft failed because the board lied.')).toBe('error') })
  it('in a title, what a note teaches is shown, also of a nation; with a name it is refused (E1A, E1D)', () => {
    const taught = 'Tax fraud is a crime. Fraud means deceit for gain.', head = (t: string) => sentenceRisks(t, '', { head: true, news: true, taught, ours: true } as Parameters<typeof sentenceRisks>[2]).filter(r => r.check === 'news.fairness').map(r => r.severity)
    for (const t of ['What is fraud?', 'What is English tax fraud?', 'What is Dutch tax fraud?', 'What is Kenyan tax fraud?', 'What is Canadian tax fraud?', 'Is VAT fraud a crime?']) expect([t, head(t)]).toEqual([t, ['warning']])
    for (const t of ['Did Larkfield commit fraud?', 'What is Holt tax fraud?']) expect([t, head(t)]).toEqual([t, ['error']])
  })
  it.each(['The finance director pocketed the difference.', 'The count was forged.', 'The group concealed the loss.'])('has more words than it had: %s', s => { expect(of('news.fairness', s)).toBe('error') })
  it('shows what a company is said to have known', () => { expect(of('news.fairness', 'The board knew that the stock did not exist.')).toBe('warning') })
  it('is refused beside an official source that uses no such word, and shown beside one that does', () => {
    expect(of('news.fairness', 'The regulator found that the group committed fraud [s1].')).toBe('error')
    expect(of('news.fairness', 'The regulator found that the group committed fraud [s1].', withPassage('The authority said that the group had committed fraud.'))).toBe('warning')
  })
  it('borrows no source from the sentence before it, when it starts with an amount', () => {
    expect(of('news.fairness', 'The count was wrong [s1]. £4.2 million was stolen.', withPassage('Some goods were stolen.'))).toBe('error')
  })
})

describe('dates', () => {
  it.each(['The rule applies from the last quarter of 2027.', 'It closed in the last week of March 2027.', 'The vote was held on Thursday 3 December 2026.', 'Shops did well on Black Friday.'])('stand: %s', s => { expect(of('news.dates', s)).toBe('') })
  it.each(['The company announced the loss on Thursday.', 'The vote takes place this summer.', 'The next report comes in ten days\' time.'])('are refused: %s', s => { expect(of('news.dates', s)).toBe('error') })
  it.each(['The office opens next month, on 4 January 2027.', 'The deadline is in ten days.'])('are shown: %s', s => { expect(of('news.dates', s)).toBe('warning') })
  it('inside a quotation are the speaker\'s own, also when the quotation has two sentences', () => {
    expect(of('news.dates', 'It said: "We met last week. We counted again tomorrow morning" [s1].')).toBe('')
  })
  it('the day of the event may be one of several', () => {
    const none = (list: string[]) => list.some(x => x.includes('does not give the day'))
    for (const day of ['3 and 4 December 2026', '3 to 5 December 2026', '3rd December 2026', '1, 2 and 3 December 2026']) expect([day, none(after(o => { para(o, 0).text = para(o, 0).text.replace('3 December 2026', day) }))]).toEqual([day, false])
    for (const day of ['13 December 2026', '30 and 31 December 2026', '3 December 2025']) expect([day, none(after(o => { para(o, 0).text = para(o, 0).text.replace('3 December 2026', day) }))]).toEqual([day, true])
  })
})

describe('persons', () => {
  const chair = (o: NewsOutput, text: string) => { para(o, 0, 1).text += ` ${text}`; o.news.personsNamed.push({ name: 'John A. Smith', role: 'chair' }) }
  it('an initial, a title and an abbreviation end no sentence', () => {
    expect(after(o => chair(o, 'The chair, John A. Smith, said the count was wrong [s1].')).some(x => x.startsWith('error news.persons'))).toBe(false)
    expect(of('news.fairness', 'Under rule No. 4 the group misled the market [s1].', withPassage('The group misled the market.'))).toBe('warning')
  })
  it('a company, an office and a listed person under the surname are nobody new', () => {
    for (const s of ['Harrow Lane Stores said the count was wrong [s1].', 'The Financial Reporting Council said nothing [s1].', 'Ms Holt, who resigned in May, gave no reason [s1].']) expect([s, of('news.persons', s, C, 0)]).toEqual([s, ''])
    expect(of('news.persons', 'Ada Brook said nothing [s1].', C, 0)).toBe('warning')
  })
  it('a name in the title or the summary is looked at too', () => {
    expect(after(o => { o.title = 'Ada Brook resigned from Harrow Lane Stores' }).some(x => x.startsWith('warning news.persons: "Ada Brook"'))).toBe(true)
    expect(after(o => { o.summary = `${o.summary.slice(0, 100)} Mara Holt answered.` }).some(x => x.startsWith('warning news.persons: Mara Holt stands in the title or the summary'))).toBe(true)
  })
})

describe('quotations', () => {
  it('the title of a source and a shortened quotation are true ones', () => {
    expect(of('news.quotes', 'It is called "Correction to the half-year report" [s1].')).toBe('')
    const c = compiled(b => { b.sources!.push({ id: 's3', title: 'Note', publisher: 'The Exchange', readOn: '2026-12-04', passage: 'The exchange expects every issuer to count its goods once at the end of each period and to say how it did so.' }); b.news!.kinds.push('official') })
    const cite = (o: NewsOutput, text: string) => { para(o, 1).text += ` ${text}`; o.news.sourcesCited.push('s3'); o.news.sections[2].blocks.push({ type: 'paragraph', text: '[s3] The rule on counting.' }) }
    expect(after(o => cite(o, 'It wants "every issuer to count its goods once … and to say how it did so" [s3].'), c).some(x => x.includes('news.quotes'))).toBe(false)
    expect(after(o => cite(o, 'It wants "every issuer to say how it did so … to count its goods once" [s3].'), c).some(x => x.startsWith('error news.quotes'))).toBe(true)
    // Both parts are there, in the other order.
    expect(after(o => cite(o, 'It wants issuers "to say how it did so … to count its goods once" [s3].'), c).some(x => x.startsWith('error news.quotes: A quotation stands in no source'))).toBe(true)
  })
  it('a sentence that two sources hold may be cited to either', () => {
    const c = compiled(b => { b.sources![1].passage += ' The finance director said the group had "changed the way it closes its warehouses" at the period end.' })
    expect(after(o => { para(o, 0, 1).text = para(o, 0, 1).text.replace('closes its warehouses" [s1]', 'closes its warehouses" [s2]') }, c).some(x => x.startsWith('error news.quotes'))).toBe(false)
  })
  it('is searched for in whole words', () => {
    const c = withPassage('The court said it was illegal to pay the dividend at once.')
    expect(after(o => { para(o, 1).text += ' It held that it was "legal to pay the dividend at once" [s1].' }, c).some(x => x.startsWith('error news.quotes: A quotation stands in no source'))).toBe(true)
  })
  it('a few words in quotation marks that no source holds are shown; so are single marks', () => {
    expect(of('news.quotes', 'It spoke of "entirely made up figures" [s1].')).toBe('warning'); expect(of('news.quotes', 'It spoke of a "goods in transit" error [s1].')).toBe('')
    expect(of('news.quotes', 'It spoke of \u2018figures that nobody could explain at all\u2019 [s1].')).toBe('warning')
  })
  it('in the title and the summary are held to the passages too', () => {
    expect(after(o => { o.title = 'Stores group: "we never counted the goods twice"' }).some(x => x.startsWith('error news.quotes: The title or the summary'))).toBe(true)
    expect(after(o => { o.title = 'Stores group "changed the way it closes its warehouses"' }).some(x => x.startsWith('error news.quotes'))).toBe(false)
  })
})

describe('after the first reading of the desk (ND2)', () => {
  const none = (check: string, c = C) => (s: string) => expect([s, of(check, s, c)]).toEqual([s, ''])
  it('a value in the accounts, a company\'s own duty (still shown as a trade) and a payment to holders are no advice', () => {
    none('news.advice')('The inventory was overvalued by £4.2 million [s1].'); none('news.advice')('Shareholders should receive the payment on 14 April 2027 [s1].')
    expect(of('news.advice', 'The company must sell its shares in the subsidiary by 14 April 2027 [s1].')).toBe('warning')
  })
  it.each(['The shares are undervalued by 20%.', 'The group is overvalued.', 'Shares in the property group are undervalued.', 'With such assets the shares are undervalued.', 'Shareholders should be wary.', 'Investors must sell their shares.', 'The company must sell its stake, and you should sell your shares.', 'The share price has further to rise.', 'Anyone who sells now will regret it.', 'The dividend alone makes this a share to own.'])('is still, or is now, advice: %s', s => { expect(of('news.advice', s)).toBe('error') })
  it('a new penalty for an offence accuses nobody, in the title too; a penalty that was paid does', () => {
    expect(after(o => { o.title = 'HMRC sets out new penalties for tax fraud' }).some(x => x.startsWith('error news.fairness'))).toBe(false)
    expect(after(o => { o.title = 'The group paid penalties for tax fraud' }).some(x => x.startsWith('error news.fairness'))).toBe(true)
  })
  it('a misstatement is a word of the accounts: shown, never refused by itself', () => {
    const t = after(o => { o.title = 'Company corrects a misstatement in its 2025 accounts' }); expect([t.some(x => x.startsWith('error news.fairness')), t.some(x => x.startsWith('warning news.fairness'))]).toEqual([false, true])
  })
  it('a denial is shown; a source that only denies bears out no charge', () => {
    expect(of('news.fairness', 'The group said it had not breached its covenants [s1].')).toBe('warning'); expect(of('news.fairness', 'The group not only misled the market but paid for it [s1].')).toBe('error')
    const cleared = withPassage('The authority found no fraud at the group.'), found = withPassage('The authority found fraud at the group.')
    expect(of('news.fairness', 'The authority found that the group committed fraud [s1].', cleared)).toBe('error'); expect(of('news.fairness', 'The authority found that the group committed fraud [s1].', found)).toBe('warning'); expect(of('news.fairness', 'The authority found no fraud [s1].', cleared)).toBe('warning')
    // The "not" of another part of the sentence denies nothing.
    expect(of('news.fairness', 'It did not reply, and it misled the market [s1].')).toBe('error')
  })
  it.each(['The finance director invented the stock figures [s1].', 'The group hid the loss from its auditors [s1].', 'The invoices were fabricated [s1].'])('has the words it lacked: %s', s => { expect(of('news.fairness', s)).toBe('error') })
  it('what a board knew is shown beside a source too', () => { expect(of('news.fairness', 'The board knew that the stock did not exist [s1].')).toBe('warning') })
  it('a weekday with its date in brackets and the month after an event stand; a working week is shown', () => {
    none('news.dates')('The vote was held on Thursday (3 December 2026).'); none('news.dates')('Payment falls due in the next month after the invoice.')
    expect(of('news.dates', 'The market is open from Monday to Friday.')).toBe('warning'); expect(of('news.dates', 'It reported the loss the other day.')).toBe('error'); expect(of('news.dates', 'The company has just announced a second loss.')).toBe('warning')
  })
  it('a day that no source gives is shown, in every form a source may write it', () => {
    expect(of('news.dates', 'The board met on 5 November 2026 [s1].')).toBe('warning')
    for (const day of ['5 November 2026', 'November 5, 2026', '2026-11-05', '05/11/2026', '4 and 5 November 2026']) expect([day, of('news.dates', 'The board met on 5 November 2026 [s1].', withPassage(`The board met: ${day}.`))]).toEqual([day, ''])
    expect(after(o => { o.summary = `${o.summary.slice(0, 100)} It was told on 4 December 2026.` }).some(x => x.startsWith('warning news.dates: The day 4 December'))).toBe(true)
  })
  it('a figure of the title or the summary is held to the sources too', () => {
    expect(after(o => { o.title = 'Harrow Lane Stores corrects its half-year stock figure by £4.9 million' }).some(x => x.startsWith('warning news.figures: The figure 4,900,000'))).toBe(true)
  })
  const holt = (text: string, role = 'finance director') => after(o => { para(o, 0, 1).text = para(o, 0, 1).text.replace('The finance director, Mara Holt, said the group', text); o.news.personsNamed = [{ name: 'Mara Holt', role }] }).filter(x => x.includes(' news.persons: ') && x.includes('Mara Holt'))
  it('a role may stand in the sentence before, and "chief executive officer" is "chief executive"', () => {
    const before = holt('The finance director resigned. Mara Holt had said the group'); expect([before.length, before[0].startsWith('warning'), before[0].includes('only in the sentence before')]).toEqual([1, true, true])
    expect(holt('The finance director resigned. Goods were counted again. Mara Holt had said the group')[0]).toContain('error news.persons: Mara Holt is named without the role')
    expect(holt('The chief executive, Mara Holt, said the group', 'chief executive officer').some(x => x.startsWith('error'))).toBe(false); expect(holt('The chief operating officer, Mara Holt, said the group', 'chief executive officer').some(x => x.startsWith('error'))).toBe(true)
  })
  it('a person who stands only in the summary is named in the item', () => {
    const list = after(o => { para(o, 0, 1).text = para(o, 0, 1).text.replace('The finance director, Mara Holt,', 'The finance director'); o.summary = 'The finance director, Mara Holt, corrected the half-year report: goods on the road were counted twice, and the profit falls by the same sum.' }); expect(list.some(x => x.startsWith('error news.persons'))).toBe(false)
  })
  it('a name with an accent, and one who left, are seen', () => {
    for (const s of ['Zo\u00eb M\u00fcller resigned in May [s1].', '\u00c9lodie Brook said nothing [s1].', 'Ada Brook left after the loss was found [s1].', 'Ada Brook was dismissed [s1].']) expect([s, of('news.persons', s, C, 0)]).toEqual([s, 'warning'])
    expect(of('news.persons', 'Harrow Lane left the index [s1].', C, 0)).toBe(''); expect(of('news.persons', 'The Group Finance left nothing out [s1].', C, 0)).toBe('')
  })
  it('the health and the family life of a named person stay out', () => {
    expect(holt('Mara Holt, the finance director, was on sick leave and said the group')[0]).toContain('error news.persons: "sick leave" is said beside Mara Holt'); expect(of('news.persons', 'The rules on sick leave change for every employer [s1].')).toBe('')
    expect(C.text).toContain('Never write of a named person\'s health or family life')
  })
  it('a word put right in brackets leaves a quotation true; words left out in front of it, or a join of two sentences, are shown', () => {
    const c = compiled(b => { b.sources!.push({ id: 's3', title: 'Note', publisher: 'The Exchange', readOn: '2026-12-04', passage: 'It would be wrong to say that the accounts are complete at this point. The loss was a surprise to all of us. The recovery was expected by nobody else.' }); b.news!.kinds.push('official') })
    const cite = (text: string) => after(o => { para(o, 1).text += ` ${text}`; o.news.sourcesCited.push('s3'); o.news.sections[2].blocks.push({ type: 'paragraph', text: '[s3] The rule on counting.' }) }, c).filter(x => x.includes('news.quotes'))
    expect(cite('It said "the accounts are complete at this point" [s3].')[0]).toContain('may turn its meaning round'); expect(cite('It said "The loss was \u2026 expected by nobody else" [s3].')[0]).toContain('joins words of more than one sentence')
    expect(cite('It said "The loss was a surprise to [everyone]" [s3].')).toEqual([expect.stringContaining('warning news.quotes: "everyone" was put into')]); expect(cite('It said "The loss was [not] a surprise to all of us" [s3].')[0]).toContain('error news.quotes: The word "not" in square brackets'); expect(cite('It said "[The] loss was [not] a surprise to all of us" [s3].')[0]).toContain('error news.quotes: The word "not" in square brackets'); expect(cite('It said "The loss was [a shock] expected by nobody else" [s3].').join()).toContain('joins words of more than one sentence'); expect(cite('It said "The recovery was expected by nobody" [s3].')).toEqual([])
  })
})

describe('after the second reading of the desk (D1E)', () => {
  it.each(['Shareholders should return their proxy forms by 14 April 2027 [s1].', 'Shareholders should return completed proxy forms by 14 April 2027 [s1].', 'Employees must hold the shares for three years [s1].', 'The trustees must sell the shares by 14 April 2027 [s1].'])('is no advice: %s', s => { expect(of('news.advice', s)).not.toBe('error') })
  it.each(['The property group is undervalued.', 'The land developer is overvalued.', 'The contracts business is undervalued.', 'The asset manager is undervalued.', 'The property and construction group is undervalued.', 'Investors should return to the stock market.'])('is advice: %s', s => { expect(of('news.advice', s)).toBe('error') })
  it('an amount after "over" is no reason, the cost of fraud is suffered, and somebody\'s own doing is not', () => {
    const charged = (t: string) => after(o => { o.title = t }).some(x => x.startsWith('error news.fairness'))
    for (const t of ['Retailers lost over £2 billion to theft', 'Shops lost over 300 million pounds to fraud', 'Cost of fraud to retailers rises', 'The bill of card fraud grows', 'Low rates inflated asset prices', 'Cheap money inflated stock markets', 'The weak pound inflated overseas sales']) expect([t, charged(t)]).toEqual([t, false])
    for (const t of ['Losses from its own misconduct reach £4 million', 'Help for victims of Harrow Lane fraud', 'The bank lost its case over claims of bribery', 'The cost of its misconduct rises', 'The cost of misconduct at the bank rises', 'The bank lost its case over links to fraud', 'The group inflated assets', 'It inflated its stock', 'The group inflated asset values by £40 million', 'The trader inflated stock prices', 'The group’s easy money inflated its profits', 'Director pays the price of fraud']) expect([t, charged(t)]).toEqual([t, true])
  })
  it('what somebody suffered accuses nobody, in the title too', () => {
    for (const t of ['Retailers lost £2.2 billion to theft', 'Data breach cost the group £4 million', 'Bank cuts losses from card scams']) expect([t, after(o => { o.title = t }).some(x => x.startsWith('error news.fairness'))]).toEqual([t, false])
    for (const t of ['The group lost its licence and misled the market', 'Harrow Lane lost its licence because of fraud', 'The director lost his job because of misconduct', 'The bank lost its case over claims of bribery', 'The bank lost its case due to fraud', 'The group admitted data manipulation', 'The director lost his job in a case of bribery']) expect([t, after(o => { o.title = t }).some(x => x.startsWith('error news.fairness'))]).toEqual([t, true]); expect(after(o => { o.title = 'New help for victims of fraud' }).some(x => x.startsWith('error news.fairness'))).toBe(false)
  })
  it.each(['The group inflated its profits to win the loan [s1].', 'It dressed up its sales [s1].', 'The directors made up the orders [s1].', 'It is not disputed that the group misled the market [s1].', 'The group inflated profits by £4 million [s1].', 'There is no question that the group misled the market [s1].'])('needs an official source that says so: %s', s => { expect(of('news.fairness', s)).toBe('error') })
  it('women made up the board: words that only look like a charge stand', () => { expect(of('news.fairness', 'Women made up 40% of the board [s1].')).toBe(''); for (const s of ['Costs were inflated by the rise in rents [s1].', 'Costs were inflated by sales in May [s1].']) expect([s, of('news.fairness', s)]).toEqual([s, '']) })
  it('a habit of a weekday stands; a weekday that the date did not have is refused', () => {
    for (const s of ['The bill extends Sunday trading hours [s1].', 'Wages are paid every Friday [s1].', 'The vote was held on Thursday 3 December 2026 [s1].']) expect([s, of('news.dates', s)]).toEqual([s, ''])
    expect(after(o => { para(o, 1).text += ' The vote was held on Friday 3 December 2026 [s1].' }).some(x => x.includes('error news.dates: 3 December 2026 was a Thursday, not a Friday.'))).toBe(true)
    // Against the calendar itself: leap years, the turn of a century, January and February.
    for (const iso of ['2028-02-29', '2027-01-01', '2026-02-28', '2000-02-29', '2100-03-01', '2026-12-31']) { const d = new Date(`${iso}T00:00:00Z`), say = (n: number) => `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(d.getTime() + n * 86400000))} ${newsDay(iso)}`; expect([iso, ...[0, 1].map(n => after(o => { para(o, 1).text += ` It was ${say(n)} [s1].` }).some(x => x.includes('error news.dates') && x.includes(' was a ')))]).toEqual([iso, false, true]) }
  })
  it('an opinion in the title is shown', () => { expect(after(o => { o.title = 'Good news for savers' }).some(x => x.startsWith('warning news.reading: The title or the summary'))).toBe(true) })
  it('health and family life in other words, in the sentence after the name, and of somebody nobody listed', () => {
    const holt = (text: string) => after(o => { para(o, 0, 1).text = para(o, 0, 1).text.replace('The finance director, Mara Holt, said the group', text) }).filter(x => x.startsWith('error news.persons'))
    for (const s of ['The finance director, Mara Holt, resigned for medical reasons. The group', 'The finance director, Mara Holt, resigned for health reasons. The group', 'Mara Holt, the finance director, left to spend more time with her children. The group', 'The finance director, Mara Holt, resigned. She was on sick leave. The group']) expect([s, holt(s).length]).toEqual([s, 1])
    expect(holt('The finance director, Mara Holt, said maternity pay cost £2 million more. The group')).toEqual([])
    expect(of('news.persons', 'Ada Brook led the audit until her cancer returned [s1].', C, 0)).toBe('warning'); expect(of('news.persons', 'Ada Brook runs the cancer charity [s1].', C, 0)).toBe('')
  })
})

describe('the prompt', () => {
  it('says one thing about quoting, and asks for what the gate looks at', () => {
    expect(C.text).toContain('The short quotation of rule 7 is the one exception'); expect(C.text).toContain('a weekday'); expect(C.text).toContain('Every part of "what-happened"')
  })
})
