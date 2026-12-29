// Films (C6, D2): the brief, the prompt and the gate. The documentary of the fixture is invented; the maker was drawn with it.
import { describe, expect, it } from 'vitest'
import { EVIDENCE, FILMS, FILM_ELEMENTS, FILM_LAYOUTS, FILM_LIMITS, filmSources } from './blueprints/film-script'
import { validateBrief } from './brief'
import { compilePrompt, isCompiled } from './compiler'
import { chartOf, figureOf } from './film-figures'
import { FILM_BRIEF, FILM_MATERIALS, NEWS_FILM_BRIEF, filmOutput } from './fixtures/film'
import { mustCompile } from './fixtures/invalid'
import { NOT_CHECKED_FILM, runGate } from './gate'
import { INSIGHT_DENSITY } from './packs/house-style'
import type { Brief, CompiledPrompt, FilmOutput, FilmScene } from './types'

const DOC = mustCompile(FILM_BRIEF), NEWS = mustCompile(NEWS_FILM_BRIEF)
const run = (change: (o: FilmOutput) => void = () => {}, compiled = DOC) => {
  const o = filmOutput(compiled); change(o)
  const card = runGate(JSON.stringify(o), compiled), of = (s: string) => card.findings.filter(f => f.severity === s).map(f => `${f.check}: ${f.message}`)
  return { errors: of('error'), warnings: of('warning'), card }
}
const at = (layout: string, o: FilmOutput, n = 0): FilmScene => o.film.scenes.filter(s => s.layout === layout)[n]
const refused = (brief: Brief) => validateBrief(brief).findings.map(f => f.message)
const film = (over: Partial<NonNullable<Brief['film']>>): Brief => ({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS, ...over } })

describe('the brief of a film', () => {
  it('is made from published texts, numbered through, and enough of them', () => {
    expect(refused(FILM_BRIEF)).toEqual([]); expect(refused(NEWS_FILM_BRIEF)).toEqual([])
    const { film: _none, ...without } = FILM_BRIEF; void _none
    expect(refused(without)).toEqual(['A film needs exactly its format and the published texts it is made from.'])
    expect(refused(film({ materials: [FILM_MATERIALS[1]].map(m => ({ ...m, id: 'm1' })) }))[0]).toMatch(/^The texts hold \d+ words together; this film needs at least 1300, or it would have to be spun out\.$/)
    const odd = /^Each text of a film needs exactly its id/
    for (const wrong of [
      FILM_MATERIALS.map(m => ({ ...m, id: 'm9' })), [{ ...FILM_MATERIALS[0], sources: [{ id: 's1', line: 'x' }] }], [{ ...FILM_MATERIALS[2], id: 'm1', sources: [] }], [{ ...FILM_MATERIALS[2], id: 'm1', sources: [{ id: 's2', line: 'x' }] }],
      [{ ...FILM_MATERIALS[0], text: '' }], [{ ...FILM_MATERIALS[0], text: 'x'.repeat(FILM_LIMITS.materialChars + 1) }], [{ ...FILM_MATERIALS[0], more: 1 } as never], [{ ...FILM_MATERIALS[0], kind: 'web' as never }],
    ]) expect(refused(film({ materials: wrong }))[0]).toMatch(odd)
    expect(refused(film({ materials: [] }))).toEqual(['This film is made from 1 to 8 published texts.'])
  })
  it('a news film is made from one news item, never from a note, and the two kinds are not mixed up', () => {
    expect(refused({ ...NEWS_FILM_BRIEF, film: { format: 'news-brief', materials: [FILM_MATERIALS[0]] } })[0]).toMatch(/^Each text of a film/)
    const two = [{ ...FILM_MATERIALS[2], id: 'm1' }, { ...FILM_MATERIALS[2], id: 'm2', sources: [{ id: 's3', line: 'x' }] }]
    expect(refused({ ...NEWS_FILM_BRIEF, film: { format: 'news-brief', materials: two } })).toEqual(['This film is made from one published text.'])
    for (const b of [{ ...FILM_BRIEF, contentType: 'news-film-script' as const }, { ...NEWS_FILM_BRIEF, contentType: 'documentary-script' as const }]) expect(refused(b)).toEqual(['A film needs exactly its format and the published texts it is made from.'])
    expect(refused({ ...FILM_BRIEF, contentType: 'study-note' })).toEqual(['Only a film takes "film".'])
    expect(refused({ ...FILM_BRIEF, source: { contentId: 'x', title: 'x', slug: 'x', html: 'x' }, relatedNotes: [] })).toEqual(['A film takes no source note: it is written from its published texts.', 'A film takes no related notes: the site adds its links.'])
  })
})

describe('the prompt of a film', () => {
  it('gives the texts with their sources, and asks for nothing from anywhere else', () => {
    for (const has of ['MATERIAL\nThe film is written from 3 texts', '[m1] A STUDY NOTE OF OUR OWN: "Profit and cash: why the two differ"', 's1: Marlow Vale Bakeries plc', '| On 4 March 2026 Marlow Vale', 'bar_chart (2 to 6)', 'act_card (none)', '20 to 38 scenes, about 12 to 25 minutes', '- There are',
      'there are 3 to 6 act cards', 'an empty list', '"sources": ["<the ids of the texts this scene stands on, for example m1>"]', 'Topic: Why a company can make a profit']) expect([has, DOC.text.includes(has)]).toEqual([has, has !== '- There are'])
    // No level, no subject pack, no country pack, no request for new insight: they would bring in what the texts do not say.
    for (const not of ['LEVEL CALIBRATION', 'SUBJECT STANDARDS', 'SOURCE NOTE\n', INSIGHT_DENSITY, 'quick check', 'thumbnailText": ""']) expect([not, DOC.text.includes(not)]).toEqual([not, false])
  })
  it('a news film has its own rules and no acts', () => {
    for (const has of ['5 to 9 scenes, about 2 to 4 minutes', 'written from ONE text', 'one scene of our reading', 'at least one scene has "reading": true', 'for example s1>']) expect([has, NEWS.text.includes(has)]).toEqual([has, true])
    for (const not of ['act_card (', 'ACTS', 'chapter of the video']) expect([not, NEWS.text.includes(not)]).toEqual([not, false])
  })
  it('every layout says how many elements it holds, and every kind of evidence is one of them', () => {
    expect(Object.keys(FILM_ELEMENTS).sort()).toEqual([...FILM_LAYOUTS].sort())
    for (const e of EVIDENCE) expect(FILM_LAYOUTS as readonly string[]).toContain(e)
    for (const f of Object.values(FILMS)) expect(f.words.min / 135).toBeLessThanOrEqual(f.minutes.min + 1)
  })
})

describe('the gate of a film', () => {
  it('a good one passes with nothing to say, and is counted', () => {
    const { errors, warnings, card } = run()
    expect({ errors, warnings }).toEqual({ errors: [], warnings: [] })
    expect(card.notChecked).toEqual([NOT_CHECKED_FILM])
    expect([card.stats.sections, card.stats.words >= FILMS.documentary.words.min, card.stats.blocks > 40, card.output !== null && 'film' in card.output]).toEqual([24, true, true, true])
  })
  const one = (name: string, change: (o: FilmOutput) => void, says: RegExp) => it(name, () => { const { errors } = run(change); expect(errors.join('\n')).toMatch(says); expect(errors).toHaveLength(1) })
  one('a figure that stands nowhere', o => { at('key_figure', o).elements[0].text = '£5.2 million' }, /^news\.figures: Scene 2: shows £5\.2 million, which stands nowhere in the material\.$/)
  one('a figure of another source than the one named', o => { at('key_figure', o, 2).sources = ['m2']; at('key_figure', o, 2).elements[0].title = 'The loan' }, /^news\.figures: Scene 21: shows £10 million, which stands in the material of another source than the scene names\.$/)
  it('evidence without a source, an unknown source, a source twice', () => {
    expect(run(o => { at('quotation', o).sources = [] }).errors.join()).toMatch(/shows a figure, a date or a quotation, and does not say which text it comes from/)
    expect(run(o => { at('checklist', o, 1).sources = ['s9', 'm1', 's1'] }).errors).toEqual(['news.sources: Scene 24: names the source "s9", which MATERIAL does not give.'])
    expect(run(o => { at('timeline', o).sources = ['s1', 's2', 's1'] }).errors).toEqual(['news.sources: Scene 9: names a source twice.'])
  })
  it('a small whole number may count things in plain teaching, and never on evidence', () => {
    // 11 stands in no text of the film
    expect(run(o => { at('key_figure', o).elements[0].title = 'The 11 shops' }).errors.join('\n')).toMatch(/^news\.figures: Scene \d+: shows 11, which stands nowhere in the material\.$/)
    const plain = filmOutput(DOC).film.scenes.findIndex(s => s.elements.length > 0 && EVIDENCE.indexOf(s.layout) < 0 && s.layout !== 'act_card' && s.layout !== 'title_card')
    expect(plain).toBeGreaterThan(0)
    expect(run(o => { o.film.scenes[plain].elements[0].title = '11 days' }).errors).toEqual([])
  })
  it('a chart of two units, of no figure, of nothing', () => {
    const chart = (texts: string[]) => run(o => { at('bar_chart', o).elements.forEach((e, i) => { e.text = texts[i] }) }).errors[0]
    expect(chart(['£8.1 million', '89'])).toMatch(/element 2: "89" has another unit than the first one/)
    expect(chart(['about £8.1 million', '£14.9 million'])).toMatch(/element 1: "about £8\.1 million" is not one figure/)
    expect(chartOf(['0', '0'])).toMatchObject({ ok: false, why: expect.stringMatching(/there is nothing to draw/) })
  })
  it('a quotation is the material\'s own, inside its quotation marks, from one source', () => {
    const quote = (text: string) => run(o => { at('quotation', o).elements[0].text = text }).errors
    expect(quote('growth has been slower than the cash that pays for it')).toEqual([expect.stringMatching(/news\.quotes: Scene 20: these words do not stand inside quotation marks/)])
    expect(quote('Its profit was')).toEqual([expect.stringMatching(/do not stand inside quotation marks/)])
    expect(quote('\u201cgrowth has been faster than the cash that pays for it\u201d')).toEqual([expect.stringMatching(/leave the quotation marks out/)])
    expect(quote('Growth has been faster than the cash')).toEqual([])
    expect(run(o => { at('quotation', o).sources = ['s1', 's2'] }).errors).toEqual([expect.stringMatching(/names exactly the one source/)])
  })
  it('a timeline stands in its order', () => {
    expect(run(o => { const t = at('timeline', o).elements; [t[0].title, t[1].title] = [t[1].title, t[0].title] }).errors).toEqual(['news.dates: Scene 9: the events of the timeline do not stand in their order.'])
    expect(run(o => { at('timeline', o).elements[0].title = 'The start' }).warnings).toEqual(['news.dates: Scene 9, element 1: "The start" gives no date.'])
  })
  it('an opinion stands only in our reading, and advice nowhere', () => {
    const say = (layout: string, text: string, n = 0) => run(o => { at(layout, o, n).narration[1] = text }).errors
    expect(say('bar_chart', 'We think this was a poor choice.')).toEqual([expect.stringMatching(/^news\.reading: Scene 11, line 1: holds an opinion/)])
    expect(run(o => { const s = o.film.scenes.find(x => x.reading) as FilmScene; s.narration[1] = 'We think the sign is an early one.' }).errors).toEqual([])
    expect(say('bar_chart', 'Shareholders should sell their shares now.')).toEqual([expect.stringMatching(/^news\.advice: .*reads as investment advice/)])
    expect(run(o => { at('bar_chart', o).reading = true }).errors).toEqual([expect.stringMatching(/a bar_chart shows facts and cannot be our reading/)])
  })
  it('a description may say that our reading is marked, and may not give it', () => {
    expect(run(o => { o.film.description += ' Our reading is marked as ours.' }).errors).toEqual([])
    expect(run(o => { o.film.description += ' Our reading: the loan came late.' }).errors.join('\n')).toMatch(/^news\.reading: The description: holds an opinion \("Our reading"\)/)
  })
  it('a word for wrongdoing that the texts do not use, and a day that will be wrong later', () => {
    const say = (text: string) => run(o => { at('bar_chart', o).narration[1] = text }).errors
    expect(say('The company had misled its bank.')).toEqual([expect.stringMatching(/^news\.fairness: .*uses "misled", which its published text does not/)])
    expect(say('The report came out last month.')).toEqual([expect.stringMatching(/^news\.dates: .*says "last month"/)])
    expect(run(o => { o.title = 'How the bakery misled us' }).errors).toEqual([expect.stringMatching(/The title: uses "misled"/)])
  })
  it('acts: enough, early, and none of them empty; one title card, and a checklist at the end', () => {
    const errors = (change: (o: FilmOutput) => void) => run(change).errors.join('\n')
    expect(errors(o => { o.film.scenes.forEach(s => { if (s.layout === 'act_card') s.layout = 'card_grid' }) })).toMatch(/There are 0 act cards; a documentary has 3 to 6/)
    expect(errors(o => { const s = o.film.scenes; s.splice(3, 0, s.splice(7, 1)[0]); s.forEach((x, i) => { x.id = i + 1 }) })).toMatch(/Act 1 has fewer than two scenes after its card/)
    expect(errors(o => { const s = o.film.scenes; s.splice(5, 0, s.splice(2, 1)[0]); s.forEach((x, i) => { x.id = i + 1 }) })).toMatch(/The first act card must be scene 2 or 3/)
    expect(errors(o => { o.film.scenes[23].layout = 'card_grid' })).toMatch(/The last scene must be a checklist/)
    expect(errors(o => { o.film.scenes[0].layout = 'act_card' })).toMatch(/Scene 1 must be the title card/)
    expect(errors(o => { o.film.scenes[2].layout = 'title_card' })).toMatch(/only scene 1 is a title card/)
  })
  it('too little evidence, and the same picture three times', () => {
    expect(run(o => { o.film.scenes.forEach(s => { if (EVIDENCE.includes(s.layout) && s.layout !== 'timeline') s.layout = 'card_grid' }) }).errors.join()).toMatch(/1 scene shows evidence; this film needs at least 6/)
    expect(run(o => { for (const i of [3, 4, 5]) o.film.scenes[i].layout = 'card_grid' }).warnings).toEqual(['script.screen: Scene 6: card_grid stands three times in a row; vary the pictures.'])
  })
  it('what a voice cannot say and a screen cannot hold', () => {
    const line = (text: string) => run(o => { at('bar_chart', o).narration[1] = text }).errors.join()
    for (const [text, says] of [['It was 8 million.', 'contains a digit'], ['Eight % more.', 'contains a symbol'], ['The U.K. paid.', 'abbreviation with dots'], ['It is *big*.', 'contains an asterisk'], ['See www.example.org for it.', 'contains a web address'], ['As you can see, it grew.', 'says "as you can see"'], [Array(26).fill('word').join(' '), 'has 26 words'], ['', 'must be spoken text']] as const) expect([text, line(text)]).toEqual([text, expect.stringContaining(says)])
    expect(run(o => { at('bar_chart', o).heading = 'what they owed and what was owed to them by' }).errors).toEqual(['script.screen: Scene 11: the heading has 10 words; at most 9 fit on the screen.'])
    expect(run(o => { at('bar_chart', o).elements[1].cue = 1 }).errors).toEqual([expect.stringMatching(/it must appear with a spoken line from 2 to 5/)])
    expect(run(o => { at('act_card', o).elements = [{ cue: 1, title: 'x', text: 'y' }] }).errors).toEqual([expect.stringMatching(/act_card holds only its heading/)])
  })
  it('its shape is exact, and a broken one is never handed on', () => {
    const { errors, card } = run(o => { (o.film as unknown as Record<string, unknown>).music = 1; delete (o.film as Partial<FilmOutput['film']>).tags; (o.film.scenes[1] as unknown as Record<string, unknown>).type = 'x' })
    for (const says of ['is missing its "tags" field', 'has an unexpected field "music"', 'Scene 2: has an unexpected field "type"']) expect(errors.join()).toContain(says)
    expect(errors).toHaveLength(3); expect(card.output).toBeNull()
    for (const scenes of [null, 'x', [null], [{}], [{ id: 1, layout: 'dance', reading: 1, sources: 'x', elements: 'y', narration: 'z' }]]) expect(() => run(o => { (o.film as unknown as Record<string, unknown>).scenes = scenes })).not.toThrow()
    for (const question of ['Why', 'Why * now?', `${Array(19).fill('why').join(' ')}?`, 7]) expect(run(o => { (o.film as unknown as Record<string, unknown>).question = question }).errors.length).toBeGreaterThan(0)
  })
  it('a news film wants our reading, no acts, and its own length', () => {
    const o = run(x => { x.contentType = 'news-film-script'; x.blueprint = 'news-film-script' }, NEWS).errors.join('\n')
    expect(o).toMatch(/A news film has no act_card/); expect(o).toMatch(/There are 24 scenes; this film has 5 to 9/)
    const none = run(x => { x.contentType = 'news-film-script'; x.blueprint = 'news-film-script'; for (const s of x.film.scenes) Object.assign(s, { reading: false }) }, NEWS).errors.join('\n')
    expect(none).toMatch(/No scene is our reading; a news film has at least one/); expect(o).not.toMatch(/No scene is our reading/)
  })
})

describe('the figure of a chart', () => {
  it.each([['£4.2 million', 4_200_000, '£|'], ['12.5%', 12.5, '|%'], ['12.5 per cent', 12.5, '|%'], ['640', 640, '|'], ['61 days', 61, '|day'], ['1 day', 1, '|day'], ['US$1,250', 1250, 'US$|'], ['$3bn', 3e9, '$|'], ['ETB 45,000', 45000, 'ETB|'], ['2.5x', 2.5, '|x']])('reads %s', (text, value, unit) => { expect(figureOf(text)).toEqual({ value, unit }) })
  it.each(['', 'about 4', '4 to 5', '-3', '£', '1.2.3', '12,5', 'four', null, 7, '4 million of 9 million'])('does not read %s', text => { expect(figureOf(text)).toBeNull() })
  it('gives the values only of one unit', () => {
    expect(chartOf(['£1 million', '£2.5 million'])).toEqual({ ok: true, values: [1e6, 2.5e6] })
    expect(chartOf(['£1 million', '$2 million'])).toMatchObject({ ok: false, at: 1 }); expect(chartOf(['1 day', '2 weeks'])).toMatchObject({ ok: false, at: 1 })
  })
})
it('a note is named by its own id, a news item by its sources', () => {
  expect(filmSources(FILM_MATERIALS).map(s => [s.id, s.line.slice(0, 26), s.published])).toEqual([['m1', 'Accounting Body study note', false], ['m2', 'Accounting Body study note', false], ['s1', 'Marlow Vale Bakeries plc, ', true], ['s2', 'Register of Company Notice', true]])
  expect(isCompiled(compilePrompt(FILM_BRIEF))).toBe(true)
})

// ── VF2: what the reading of VF1 found ───────────────────────────────────────
describe('a figure counts the same thing on the screen as in the text', () => {
  const MAT = FILM_MATERIALS.map(m => (m.id === 'm3' ? { ...m, text: `${m.text}\nIts margin was 17%. [s1] The new site cost £910mn. [s1] It opened on 3 March 2025. [s1] The rate is 23 percentage points. [s2]` } : m))
  const more = mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: MAT } })
  const key = (text: string, title = 'The figure') => run(o => { Object.assign(at('key_figure', o).elements[0], { title, text }) }, more)
  it('reads mn, tn, b and x, and refuses digits it cannot read', () => {
    expect(key('£910 million').errors).toEqual([]); expect(key('£910mn').errors).toEqual([]); expect(key('£0.91bn').errors).toEqual([])
    expect(key('£640mn').errors.join()).toMatch(/shows £640mn, which stands nowhere/); expect(key('£640tn').errors.join()).toMatch(/shows £640tn, which stands nowhere/)
    expect(key('12x').errors.join()).toMatch(/shows 12x, which stands nowhere/); expect(key('640zz').errors.join()).toMatch(/shows "640zz", which stands nowhere/)
  })
  it('does not take pounds, years or dollars for a per cent', () => {
    expect(key('17%').errors).toEqual([]); expect(key('17 per cent').errors).toEqual([])
    expect(key('£17').errors.join()).toMatch(/shows £17, and the material gives 17 for something else \(17%\)/); expect(key('17 years').errors.join()).toMatch(/shows 17, and the material gives 17 for something else/)
    expect(key('$4.2 million').errors.join()).toMatch(/shows \$4\.2 million, and the material gives 4,200,000 for something else/); expect(key('4.2 million customers').errors.join()).toMatch(/for something else/)
  })
  it('a key figure is written in digits, and no figure of the screen in words', () => {
    const { errors } = key('Nine million pounds'); expect(errors.join()).toMatch(/"Nine million pounds" holds no figure in digits/); expect(errors.join()).toMatch(/writes a figure in words \("nine million"\)/)
    expect(run(o => { at('card_grid', o).heading = 'Half a million lost' }).errors.join()).toMatch(/writes a figure in words/)
  })
  it('the marks of the sources are no figures', () => { expect(run(o => { at('key_figure', o).elements[0].text = '2 shops' }).errors.join()).toMatch(/shows 2, which stands in the material of another source/) })
  it('a figure stands beside the source whose sentence gives it, also inside one news item', () => {
    // £10 million is said with [s2]; the same item names s1 for everything else.
    expect(run(o => { at('key_figure', o, 2).sources = ['s1'] }).errors.join('\n')).toMatch(/shows £10 million, which stands in the material of another source than the scene names/)
    expect(run(o => { at('key_figure', o).sources = ['s2'] }).errors.join('\n')).toMatch(/£4\.2 million, which stands in the material of another source/)
  })
  it('compares the month of a date, and puts events and periods in their order by month and day too', () => {
    expect(key('17%', 'On 3 March 2025').errors).toEqual([]); expect(key('17%', 'On 3 May 2025').errors.join()).toMatch(/gives 3 May, a date that stands nowhere/)
    expect(run(o => { const t = at('timeline', o).elements; [t[2].title, t[3].title] = [t[3].title, t[2].title] }).errors).toEqual(['news.dates: Scene 9: the events of the timeline do not stand in their order.'])
    expect(run(o => { const t = at('line_chart', o).elements; [t[0].title, t[1].title] = [t[1].title, t[0].title] }).errors).toEqual(['news.dates: Scene 10: the periods of the line do not stand in their order.'])
  })
  it('a chart cannot show a loss, and says what to do', () => { expect(chartOf(['£1 million', '-£2 million'])).toEqual({ ok: false, at: 1, why: expect.stringContaining('below zero (a loss, for example), and a chart cannot show it') }); expect(chartOf(['12 km', '14 km'])).toMatchObject({ ok: true }) })
})
describe('the texts people meet beside the film', () => {
  const field = (name: 'question' | 'thumbnailText' | 'description', text: string) => run(o => { o.film[name] = text })
  it('give no figure and no date that the texts do not hold', () => {
    expect(field('question', 'How does a company lose £9 million in one year?').errors).toEqual(['news.figures: The question: gives £9 million, which stands nowhere in the material.'])
    expect(field('thumbnailText', '£99 million gone').errors.join()).toMatch(/The thumbnail text: gives £99 million/)
    expect(run(o => { o.title = 'How a bakery lost £9 million' }).errors.join()).toMatch(/The title: gives £9 million/)
    expect(run(o => { o.film.tags[0] = 'profits of 2031' }).errors.join()).toMatch(/Tag 1: gives 2031/)
    expect(run(o => { o.summary = o.summary.replace('ten million pounds', '£12 million') }).errors.join()).toMatch(/The summary: gives £12 million/)
    expect(run(o => { o.film.description = o.film.description.replace('In March 2026', 'On 9 March 2026') }).errors.join()).toMatch(/The description: gives 9 March/)
  })
  it('accuse nobody and advise nobody', () => {
    expect(field('question', 'Is this company a fraud?').errors).toEqual([expect.stringMatching(/^news\.fairness: The question: uses "fraud"; a word for wrongdoing stands only inside the film/)])
    expect(field('thumbnailText', 'The fraud').errors.join()).toMatch(/The thumbnail text: uses "fraud"/)
    expect(run(o => { o.film.tags[0] = 'bakery fraud' }).errors.join()).toMatch(/Tag 1: uses "fraud"/)
    expect(field('question', 'Should you buy the shares now?').errors.join()).toMatch(/news\.advice: The question: reads as investment advice/)
    expect(run(o => { at('card_grid', o).kicker = 'A fraud' }).errors.join()).toMatch(/Scene \d+: uses "fraud"/)
  })
})
describe('people, other companies and other people’s words', () => {
  const say = (text: string, layout = 'bar_chart', compiled = DOC) => run(o => { at(layout, o).narration[1] = text }, compiled)
  const with_ = (text: string) => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === 'm3' ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  it('a person’s health and family life stay out', () => {
    expect(say('She left after a long illness.').errors).toEqual([expect.stringMatching(/^news\.persons: .*says "illness" of a person/)])
    expect(say('He wanted to spend time with his family.').errors.join()).toMatch(/news\.persons/)
  })
  it('a wrong that the texts say of one company is not said of another', () => {
    const c = with_('The court found that Harrow Lane Stores misled its lenders. [s1]')
    expect(say('Harrow Lane Stores had misled its lenders.', 'bar_chart', c).errors).toEqual([]); expect(say('Harrow Lane Stores had misled its lenders.', 'bar_chart', c).warnings.join()).toMatch(/uses "misled"; check/)
    expect(say('Marlow Vale Bakeries had misled its lenders.', 'bar_chart', c).errors).toEqual([expect.stringMatching(/uses "misled" of Marlow Vale Bakeries, of whom its published text does not say it/)])
  })
  it('a denial and a broken covenant are shown to a person, not refused', () => {
    expect(say('Nothing was hidden from the bank.').errors).toEqual([]); expect(say('Nothing was hidden from the bank.').warnings.join()).toMatch(/denies "hidden from"/)
    const c = with_('The company broke its loan covenant in June. [s1]')
    expect(say('The company breached its loan covenant.', 'bar_chart', c).errors).toEqual([]); expect(say('The company breached its loan covenant.').errors.join()).toMatch(/uses "breached"/)
  })
  it('one source is quoted in two scenes at the most, and no long passage is read out', () => {
    const three = run(o => { const q = at('quotation', o), i = o.film.scenes.indexOf(q); for (const k of [i + 1, i + 2]) o.film.scenes[k] = { ...JSON.parse(JSON.stringify(q)), id: o.film.scenes[k].id } })
    expect(three.errors).toContain('news.quotes: Source s1 is quoted in 3 scenes; at most 2. Say the rest in our own words.')
    const long = 'we have grown faster in one year than in the ten years before it and we have paid for that growth with money that our customers still hold in their hands'
    const c = with_(`The chair wrote: "${long}". [s1]`), read = run(o => { const w = long.split(' '); at('bar_chart', o).narration.splice(1, 2, `${w.slice(0, 15).join(' ')},`, `${w.slice(15).join(' ')}.`) }, c)
    expect(read.errors).toEqual([expect.stringMatching(/The narrator reads out more than 24 words of a quotation/)])
  })
  it('a quotation that was cut in front of "not" is refused', () => {
    const c = with_('The report says "we do not believe that the loan will be the last one we need". [s1]')
    expect(run(o => { at('quotation', o).elements[0].text = 'the loan will be the last one we need' }, c).errors.join()).toMatch(/this quotation leaves out "we do not believe that", which may turn its meaning round/)
  })
})
describe('a true script is not refused', () => {
  const say = (text: string, layout = 'worked_example') => run(o => { at(layout, o).narration[1] = text })
  it('a time inside a story, a duty to read, news that is bad', () => {
    expect(say('The bakers are paid this month; the customers pay next month.').errors).toEqual([]); expect(say('The company reported it this month.', 'bar_chart').errors.join()).toMatch(/says "this month"/); expect(say('The company said so yesterday.').errors.join()).toMatch(/yesterday/)
    expect(say('Investors should read the cash flow statement first.', 'bar_chart').errors).toEqual([]); expect(say('Investors should sell.', 'bar_chart').errors.join()).toMatch(/advice/)
    expect(say('The bad news came in March.', 'bar_chart').errors).toEqual([])
  })
  it('a year on a title card without a source, and a standard that another chosen text names', () => {
    expect(run(o => { Object.assign(at('title_card', o), { subheading: 'A story of 2025', sources: [] }) }).errors).toEqual([])
    const c = mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === 'm2' ? { ...m, text: `${m.text}\nIFRS 16 puts leases on the balance sheet.` } : m)) } })
    const head = (text: string, compiled = c) => run(o => { Object.assign(at('two_column_compare', o), { heading: text }) }, compiled).errors
    expect(head('What IFRS 16 asks')).toEqual([]); expect(head('What IFRS 16 asks', DOC).join()).toMatch(/shows "IFRS 16", which stands nowhere/)
  })
  it('a voice may round, and a number that no text knows is pointed out', () => {
    expect(say('Nearly fifteen million pounds had come in.', 'bar_chart').warnings).toEqual([])
    expect(say('Nine hundred million pounds had come in.', 'bar_chart').warnings).toEqual([expect.stringMatching(/says "nine hundred million", and no figure of the material is near it/)])
    expect(say('It began in twenty eleven.', 'bar_chart').warnings).toEqual([expect.stringMatching(/says "twenty eleven"/)])
  })
})

// ── VF3: what the reading of VF2 found ───────────────────────────────────────
describe('scripts that would mislead', () => {
  const with_ = (text: string) => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === 'm3' ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  const more = with_('Its margin fell by 17%. [s1] Two banks had said no. [s1] It opened a shop on 3 March 2025. [s1] The rate is 23 percentage points. [s1] The site cost A$5 million. [s1]')
  const title = (text: string) => run(o => { o.title = text }, more).errors.join('\n'), screen = (text: string, name = 'The figure') => run(o => { Object.assign(at('key_figure', o).elements[0], { title: name, text }) }, more).errors.join('\n'), say = (text: string, c = more) => run(o => { at('bar_chart', o).narration[1] = text }, c)
  it('figures in words beside the film are held to the texts', () => {
    expect(title('How a bakery lost nine million pounds')).toMatch(/The title: gives "nine million", which stands nowhere/); expect(run(o => { o.film.question = 'How does a company lose nine million pounds in one year?' }).errors.join()).toMatch(/The question: gives "nine million"/)
    expect(title('How a bakery borrowed ten million pounds')).toBe(''); expect(title('More than four million pounds, and no cash')).toBe(''); expect(title('Four million pounds, and no cash')).toMatch(/gives "four million"/); expect(title('Why 9 banks said no')).toMatch(/gives 9 \(bank\), and the material counts two/)
    expect(run(o => { o.title = 'How 640 shops ran dry' }, with_('It has 640 employees. [s1]')).warnings.join()).toMatch(/The title: gives 640 \(shop\); the text has this number, and may be counting something else/)
  })
  it('units, days, dollars and points', () => {
    expect(screen('89 weeks')).toMatch(/shows 89, and the material gives 89 for something else \(89\)/); expect(screen('89 days')).toBe(''); expect(screen('23%')).toMatch(/23 percentage points/); expect(screen('$5 million')).toMatch(/A\$5 million/); expect(screen('A$5 million')).toBe('')
    expect(run(o => { at('card_grid', o).heading = 'Forty-eight days without pay' }).errors.join()).toMatch(/shows "forty eight" \(day\), which stands nowhere/)
  })
  it('a fall is not shown as a rise, in the figure or above it', () => {
    expect(screen('Up 17%')).toMatch(/shows .*17% as a rise, and the material tells it as a fall/); expect(screen('+17%')).toMatch(/as a rise/); expect(screen('17%', 'Rise in the margin')).toMatch(/as a rise/); expect(screen('17%', 'Fall in the margin')).toBe(''); expect(title('A margin up 17% in one year')).toMatch(/as a rise/)
    expect(say('The margin rose by seventeen per cent.').warnings.join()).toMatch(/tells "seventeen" as a rise/); expect(say('The margin fell by seventeen per cent.').warnings).toEqual([])
  })
  it('a right month with a wrong year, a spoken day, last year', () => {
    expect(title('In April 2025 the money ran out')).toMatch(/gives April 2025, a date that stands nowhere/); expect(title('In April 2026 the money ran out')).toBe('')
    expect(say('It opened on the ninth of May.').warnings.join()).toMatch(/says 9 May, a date/); expect(say('It opened on the third of March.').warnings).toEqual([]); expect(say('Last year the company lost its biggest customer.').errors.join()).toMatch(/says "Last year"/); expect(say('Ten years ago it was small.').errors.join()).toMatch(/says "Ten years ago"/); expect(say('In the last year of the lease it paid.').errors).toEqual([])
    expect(run(o => { at('worked_example', o).narration[1] = 'She sold as much as last year.' }).errors).toEqual([])
  })
  it('a comparison that no text makes', () => {
    expect(title('The bill that tripled')).toMatch(/says "tripled", a comparison/); expect(say('In two years the bill had tripled.').warnings.join()).toMatch(/says "tripled"/); expect(say('It was the largest loss in its history.').warnings.join()).toMatch(/largest loss in its history/)
  })
  it('a quotation keeps its end and its speaker', () => {
    const c = with_('The chair wrote: "the loan will be the last one we need, unless sales fall. We are sure of it". [s1] An auditor signed the accounts. [s1]'), quote = (text: string, who = 'The chair') => run(o => { Object.assign(at('quotation', o).elements[0], { title: who, text }) }, c)
    expect(quote('the loan will be the last one we need').errors.join()).toMatch(/leaves out "unless sales fall", which may turn its meaning round/); expect(quote('the loan will be the last one we need, unless sales fall').errors).toEqual([]); expect(quote('We are sure of it').errors).toEqual([])
    expect(quote('We are sure of it').warnings).toEqual([]); expect(quote('We are sure of it', 'The auditor').warnings.join()).toMatch(/"The auditor" is said to have spoken; the text does not name it beside these words/)
  })
  it('ruin in a headline, plain forms of a wrong, a name, a price foretold', () => {
    expect(title('Why Marlow Vale Bakeries collapsed')).toMatch(/says "collapsed", a word its texts do not use/); expect(run(o => { o.film.thumbnailText = 'Bankrupt' }).errors.join()).toMatch(/says "Bankrupt"/); expect(say('The company collapsed.').warnings.join()).toMatch(/says "collapsed"/)
    for (const x of ['The directors tried to conceal the losses from the bank.', 'They wanted to hide the losses.', 'It lied to its lenders.', 'It hides its debts.', 'Tesco misled its lenders.']) expect([x, say(x).errors.join()]).toEqual([x, expect.stringMatching(/^news\.fairness/)])
    expect(say('What the profit hides is time.').errors).toEqual([]); expect(say('Profit can hide a problem for years.').errors).toEqual([]); expect(say('Helen Marsh had already resigned.').warnings.join()).toMatch(/names "Helen Marsh", which the material does not/); expect(say('He never recovered from his heart attack.').errors.join()).toMatch(/says "heart attack" of a person/)
    expect(say('The shares will double by spring.').errors.join()).toMatch(/foretells a price/); expect(say('The bonds will fall due in March.').errors).toEqual([])
  })
  it('an accusation rests on the source the scene names, and names whom the text means', () => {
    const c = with_('The court found that Harrow Lane Stores misled its lenders. [s2]')
    expect(say('Harrow Lane Stores had misled its lenders.', c).errors.join()).toMatch(/uses "misled", which stands in another of the chosen texts and not in the source this scene names/)
    const own = with_('The court found that Harrow Lane Stores misled its lenders. [s1]'); expect(say('The company had misled its lenders.', own).warnings.join()).toMatch(/the text says it near the name Harrow Lane Stores/); expect(say('Tesco misled its lenders.', own).errors.join()).toMatch(/uses "misled" of Tesco/)
  })
})
describe('honest scripts are not refused (VF3)', () => {
  const with_ = (text: string, id = 'm3') => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === id ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  it('a figure the text gives in words, a range, a year written short', () => {
    const c = with_('The company lost ten million pounds in the third quarter of 2025. [s1] The margin was 10% to 15%. [s1]'), show = (text: string, name = 'The loss') => run(o => { Object.assign(at('key_figure', o).elements[0], { title: name, text }) }, c).errors
    expect([show('£10 million'), show('10 to 15%'), show('£4.2 million', 'Profit, FY2025'), show('£10 million', 'Q3 2025'), show('£4.2 million', '2024/25')]).toEqual([[], [], [], [], []]); expect(show('£4.2 million', 'FY2027').join()).toMatch(/shows FY2027, a time that stands nowhere/)
  })
  it('the Great Depression, a stroke of luck, "we see why", "Part 2"', () => {
    const say = (text: string) => run(o => { at('bar_chart', o).narration[1] = text }).errors
    for (const x of ['The Bank of Marlow had survived the Great Depression.', 'By a stroke of luck she found the invoice.', 'Here we see why profit is not cash.']) expect([x, say(x)]).toEqual([x, []])
    expect(say('We see this as a warning.').join()).toMatch(/holds an opinion/); expect(run(o => { at('act_card', o, 1).kicker = 'Part 2' }).errors).toEqual([])
  })
  it('"What is fraud?" may be asked where a study note teaches it, and of nobody', () => {
    const c = with_('Fraud is a deception that brings a gain.', 'm2'), ask = (q: string, k = c) => run(o => { o.film.question = q }, k)
    expect(ask('What is fraud?').errors).toEqual([]); expect(ask('What is fraud?').warnings.join()).toMatch(/uses "fraud", which a study note teaches/); expect(ask('Was it fraud at the company?').errors.join()).toMatch(/stands only inside the film/); expect(ask('What is fraud?', DOC).errors.join()).toMatch(/stands only inside the film/)
  })
})
describe('what a change of these rules would let through (VF3)', () => {
  const with_ = (text: string, id = 'm3') => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === id ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  const title = (text: string, c = DOC) => run(o => { o.title = text }, c).errors.join('\n'), head = (text: string, c = DOC) => run(o => { at('card_grid', o).heading = text }, c), say = (text: string, c = DOC) => run(o => { at('bar_chart', o).narration[1] = text }, c)
  it('beside the film: a year written short, a day in words', () => { expect(title('The cash gap of FY2027')).toMatch(/The title: gives FY2027, a time/); expect(title('What happened on the ninth of May')).toMatch(/gives 9 May/) })
  it('on a scene that teaches: a miscount and a comparison are pointed out; on evidence a wrong year is refused', () => {
    expect(head('Why 9 banks said no', with_('Two banks had said no. [s1]')).warnings.join()).toMatch(/shows 9 \(bank\), and the material counts two/); expect(head('The bill that tripled').warnings.join()).toMatch(/says "tripled", a comparison/)
    expect(run(o => { at('key_figure', o, 2).elements[0].title = 'The loan, April 2025' }).errors.join()).toMatch(/gives April 2025, a date that stands nowhere/)
    expect(run(o => { at('key_figure', o).elements[0].title = 'Profit, April 2025' }).errors.join()).toMatch(/gives April 2025, a date that stands nowhere/)
  })
  it('a lie, a judgement dressed as a look, a named question, a word that names nobody, a wrong in another form', () => {
    expect(say('They lie to investors.').errors.join()).toMatch(/uses "lie to"/); expect(say('We see that as a warning.').errors.join()).toMatch(/holds an opinion/)
    expect(run(o => { o.film.question = 'What is fraud at Marlow Vale Bakeries?' }, with_('Fraud is a deception that brings a gain.', 'm2')).errors.join()).toMatch(/stands only inside the film/)
    const c = with_('Harrow Lane Stores misled its lenders and hid its debts. [s1]'); expect(say('They misled their lenders.', c).errors).toEqual([]); expect(say('It hides its debts.', c).errors).toEqual([]); expect(say('It hides its debts.', c).warnings.join()).toMatch(/uses "hides"/)
  })
})

// ── P1Z: what the reading of VF3 found ───────────────────────────────────────
describe('what could still mislead, and honest scripts still refused (P1Z)', () => {
  const with_ = (text: string, id = 'm3') => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === id ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  const ask = (q: string, k: CompiledPrompt) => run(o => { o.film.question = q }, k), title = (text: string, k: CompiledPrompt) => run(o => { o.title = text }, k), say = (text: string, k: CompiledPrompt) => run(o => { at('bar_chart', o).narration[1] = text }, k)
  it('a company of one word is a name in a title that accuses; a question that names nobody still stands', () => {
    const c = with_('Fraud is a deception that brings a gain. Auditors look for it.', 'm2')
    for (const q of ['Did Northwind commit fraud?', 'Northwind: was it fraud?']) expect([q, ask(q, c).errors.join()]).toEqual([q, expect.stringMatching(/stands only inside the film/)])
    expect(title('Fraud Explained', c).errors).toEqual([])
    for (const q of ['What is fraud?', 'What Is Fraud?', 'How do auditors look for fraud?']) expect([q, ask(q, c).errors]).toEqual([q, []])
  })
  it('a loss shown as a profit is refused beside the film and on the screen', () => {
    const c = with_('It made a loss of £7 million on the site. [s1]')
    expect(title('A £7 million profit on one site', c).errors.join()).toMatch(/The title: gives £7 million as a profit, and the material tells it as a loss/); expect(title('A £7 million loss on one site', c).errors).toEqual([])
    const show = (name: string) => run(o => { Object.assign(at('key_figure', o).elements[0], { title: name, text: '£7 million' }) }, c).errors.join(); expect(show('Profit on the site')).toMatch(/shows £7 million as a profit/); expect(show('Loss on the site')).toBe(''); expect(show('The site')).toBe('')
  })
  it('"about £4 million" stands for £4.2 million beside the film; without "about" it does not', () => { expect(title('About £4 million, and no cash', DOC).errors).toEqual([]); expect(title('£4 million, and no cash', DOC).errors.join()).toMatch(/gives £4 million, which stands nowhere/) })
  it('words of ruin need words of the same family', () => {
    const c = with_('Profit went up. It went back to the bank. It had liquidity. [s1]'); for (const x of ['How the bakery went under', 'How the bakery went bust', 'The bakery liquidated']) expect([x, title(x, c).errors.join()]).toEqual([x, expect.stringMatching(/a word its texts do not use/)])
    const own = with_('The company went under, and was liquidated. [s1]'); for (const x of ['How the bakery went under', 'How the bakery went bust', 'Why was it in liquidation']) expect([x, title(x, own).errors]).toEqual([x, []])
  })
  it('a promise is not cut before what it hangs on; a report of the past may be', () => {
    const c = with_('The chair wrote: "We will pay every supplier in full once the sale goes through". [s1] The chair wrote: "We opened the shop when the lease began". [s1]'), quote = (text: string) => run(o => { Object.assign(at('quotation', o).elements[0], { title: 'The chair', text }) }, c).errors
    expect(quote('We will pay every supplier in full').join()).toMatch(/leaves out "once the sale goes through"/); expect(quote('We opened the shop')).toEqual([])
  })
  it('who misled whom: people named by their part are no company, and the one behind "by" is held to the texts', () => {
    const c = with_('Harrow Lane Stores misled the market. The board hid the losses. [s1]')
    expect(say('Investors were misled.', c).errors).toEqual([]); expect(say('Directors hid the losses.', c).errors).toEqual([]); expect(say('Lenders were misled by Northwind.', c).errors.join()).toMatch(/uses "misled" of Northwind/); expect(say('Lenders were misled by Harrow Lane Stores.', c).errors).toEqual([])
  })
  it('prices foretold in other words are refused; goods on a shelf are not shares', () => {
    for (const x of ['The shares look set to soar.', 'The shares could rise further.', 'The share price will hit ten pounds.', 'Stocks will fall by spring.']) expect([x, say(x, DOC).errors.join()]).toEqual([x, expect.stringMatching(/foretells a price/)])
    for (const x of ['As goods are sold, stocks will fall.', 'The shares were sold to pay the loan.']) expect([x, say(x, DOC).errors]).toEqual([x, []])
  })
})

// ── YL1: what the reading of P1Z found ───────────────────────────────────────
describe('the last gaps of a film (YL1)', () => {
  const with_ = (text: string, id = 'm3') => mustCompile({ ...FILM_BRIEF, film: { format: 'documentary', materials: FILM_MATERIALS.map(m => (m.id === id ? { ...m, text: `${m.text}\n${text}` } : m)) } })
  it('the narrator and a title in words tell no loss as a profit', () => {
    const c = with_('It made a loss before tax of £7 million on the site. [s1]')
    expect(run(o => { at('bar_chart', o).narration[1] = 'It made a profit of seven million pounds.' }, c).errors.join()).toMatch(/tells "seven million" as a profit, and the material tells it as a loss/)
    expect(run(o => { o.title = 'A seven million pound profit on one site' }, c).errors.join()).toMatch(/gives "seven million" as a profit/); expect(run(o => { o.title = 'A seven million pound loss on one site' }, c).errors).toEqual([])
  })
  it('a company of two letters, or named by an everyday word, is a name', () => {
    const c = with_('Fraud is a deception that brings a gain. The next step is to look at who gains from it.', 'm2'), ask = (q: string) => run(o => { o.film.question = q }, c).errors
    for (const q of ['Did BP commit fraud?', 'Did Next commit fraud?', 'Did EY hide a fraud?']) expect([q, ask(q).join()]).toEqual([q, expect.stringMatching(/stands only inside the film/)])
    for (const q of ['What is fraud in the UK?', 'What is fraud?', 'Who gains from a fraud?']) expect([q, ask(q)]).toEqual([q, []])
  })
  it('the month of May is no promise, and "finished" is no word for goods', () => {
    const c = with_('The chair wrote: "Sales rose in May after a slow spring". [s1] The chair wrote: "We will open twelve shops before June". [s1]'), quote = (text: string) => run(o => { Object.assign(at('quotation', o).elements[0], { title: 'The chair', text }) }, c).errors
    expect(quote('Sales rose in May')).toEqual([]); expect(quote('We will open twelve shops')).toEqual([]); expect(run(o => { at('bar_chart', o).narration[1] = 'The sell-off is finished, and stocks will climb.' }).errors.join()).toMatch(/foretells a price/)
  })
})
