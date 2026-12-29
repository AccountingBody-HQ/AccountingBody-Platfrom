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
import type { Brief, FilmOutput, FilmScene } from './types'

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
  one('a figure that stands nowhere', o => { at('key_figure', o).elements[0].text = '£5.2 million' }, /^news\.figures: Scene 2: shows 5,200,000, which stands nowhere in the material\.$/)
  one('a figure of another source than the one named', o => { at('key_figure', o, 2).sources = ['m2']; at('key_figure', o, 2).elements[0].title = 'The loan' }, /^news\.figures: Scene 21: shows 10,000,000, which stands in the material of another source than the scene names\.$/)
  it('evidence without a source, an unknown source, a source twice', () => {
    expect(run(o => { at('quotation', o).sources = [] }).errors.join()).toMatch(/shows evidence and names no source/)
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
    expect(run(o => { at('bar_chart', o).heading = 'one two three four five six seven eight nine ten' }).errors).toEqual(['script.screen: Scene 11: the heading has 10 words; at most 9 fit on the screen.'])
    expect(run(o => { at('bar_chart', o).elements[1].cue = 1 }).errors).toEqual([expect.stringMatching(/its cue must be a whole number above 1 and below 6/)])
    expect(run(o => { at('act_card', o).elements = [{ cue: 1, title: 'x', text: 'y' }] }).errors).toEqual([expect.stringMatching(/has 1 elements; act_card has 0\./)])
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
