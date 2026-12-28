// A podcast episode (C4): its brief, its prompt and its gate.
import { describe, expect, it } from 'vitest'
import { validateBrief } from './brief'
import { EPISODE_LIMITS, PODCAST_EPISODE } from './blueprints/podcast-episode'
import { EPISODE_BRIEF, episodeOutput } from './fixtures/episode'
import { mustCompile } from './fixtures/invalid'
import { runGate } from './gate'
import { INSIGHT_DENSITY } from './packs/house-style'
import type { EpisodeOutput } from './types'

const EP = mustCompile(EPISODE_BRIEF)
const checks = (change: (o: EpisodeOutput) => void = () => {}) => {
  const o = episodeOutput(EP); change(o)
  const card = runGate(JSON.stringify(o), EP), of = (s: string) => card.findings.filter(f => f.severity === s).map(f => `${f.check}: ${f.message}`)
  return { errors: of('error'), warnings: of('warning'), card }
}
const line = (text: string) => (o: EpisodeOutput) => { o.episode.parts[1].lines[1].text = text }

describe('a podcast episode', () => {
  it('is made from a source note and takes no video length', () => {
    expect(validateBrief(EPISODE_BRIEF).brief).not.toBeNull()
    const { source: _source, ...none } = EPISODE_BRIEF; void _source
    expect(validateBrief(none).findings.map(f => f.message)).toEqual(['A podcast episode needs a source note: it retells that note.'])
    expect(validateBrief({ ...EPISODE_BRIEF, videoLength: 'short' }).findings.map(f => f.message)).toEqual(['Only a lesson script takes a video length.'])
  })
  it('has a prompt of its own, whose parts say the same things as its gate', () => {
    for (const has of ['Two people in a real conversation', 'about 4 to 8 minutes spoken. The conversation has 700 to 1300 words in total', 'Allowed values. who: host, guest.', '"who": "host"', '- There are 3 to 8 parts', 'has 1 to 32 words', 'neither speaks more than 90 words', '60 to 250 words', 'Depth: the depth of the source note; never go beyond it.', 'is it two people thinking together', 'No line says "as you can see"', ...PODCAST_EPISODE.rules]) expect([has, EP.text.includes(has)]).toEqual([has, true])
    // Nothing of the video, and nothing that asks a retold note for new insight.
    for (const not of ['thumbnailText', 'quick check', 'recap', 'layout', INSIGHT_DENSITY]) expect([not, EP.text.includes(not)]).toEqual([not, false])
  })
  it('a good one passes with nothing to say, and is counted', () => {
    const { errors, warnings, card } = checks()
    expect({ errors, warnings }).toEqual({ errors: [], warnings: [] }); expect(card.output && 'episode' in card.output).toBe(true)
    expect([card.stats.sections, card.stats.blocks > 40, card.stats.words >= EPISODE_LIMITS.words.min]).toEqual([7, true, true])
  })
  it.each([
    ['It costs £2,317.', ['contains a digit', 'contains a symbol']], ['The U.S.A. pays.', ['writes an abbreviation with dots']], ['This is **bold** talk.', ['contains an asterisk']], ['Yes. (laughs) Of course.', ['holds a stage direction']], ['   ', ['is empty']],
    ['(she laughs) Of course.', ['holds a stage direction']], ['Well. (softly)', ['holds a stage direction']], ['…', ['holds no word']], ['It stands at www.example.org today.', ['contains a web address']],
    ['Look at what is on screen now.', ['says "on screen"']], ['As you can see, it is a cost.', ['says "as you can see"; an episode has no picture']], [Array(33).fill('word').join(' '), ['has 33 words; one breath has at most 32']],
  ])('refuses what a voice cannot say well: %s', (text, says) => {
    const { errors } = checks(line(text)); expect(errors).toHaveLength(says.length); says.forEach((s, i) => { expect(errors[i]).toContain(s) })
  })
  it.each(['The bank decides on screening each customer.', 'The rights (music rights, for example) are an asset.', 'We beat the deadline (by two days).'])('takes a true line that only looks like one: %s', text => { expect(checks(line(text)).errors).toEqual([]) })
  it('is a conversation: both speak, and neither gives a speech', () => {
    expect(checks(o => { for (const p of o.episode.parts) for (const l of p.lines) l.who = 'guest' }).errors).toEqual(['script.scenes: The host never speaks; an episode is a conversation of two.'])
    const long = checks(o => { for (const l of o.episode.parts[2].lines) l.who = 'guest'; for (const l of o.episode.parts[3].lines) l.who = 'guest' })
    expect(long.errors).toEqual([]); expect(long.warnings.join()).toMatch(/the guest has spoken \d+ words without the other voice/)
    expect(checks(o => { for (const p of o.episode.parts) p.lines.forEach((l, i) => { l.who = i % 5 === 0 ? 'guest' : 'host' }) }).warnings.join()).toMatch(/The host has \d+% of the words/)
  })
  it('its shape is exact, and a broken one is never handed on', () => {
    expect(checks(o => { (o.episode.parts[0] as unknown as Record<string, unknown>).music = 'on' }).errors).toEqual(['script.scenes: Part 1: has an unexpected field "music".'])
    expect(checks(o => { (o.episode.parts[0].lines[0] as { who: string }).who = 'Anna' }).errors).toEqual(['script.scenes: Part 1, line 1: who must be one of host, guest.'])
    expect(checks(o => { o.episode.parts = o.episode.parts.slice(0, 2) }).errors).toContain('script.scenes: There are 2 parts; an episode has 3 to 8.')
    expect(checks(o => { o.episode.parts[0].lines = [] }).errors).toContain('script.scenes: Part 1: has no line.')
    const broken = checks(o => { (o.episode.parts as unknown[])[0] = 'talk' }); expect([broken.card.ok, broken.card.output]).toEqual([false, null])
  })
  it('its texts fit the podcast app', () => {
    expect(checks(o => { o.title = 'x'.repeat(71) }).errors).toEqual(["script.upload: The title is 71 characters; an episode's title must be at most 70."])
    expect(checks(o => { o.episode.parts[0].title = '' }).errors[0]).toContain('its title must have 1 to 60 characters')
    expect(checks(o => { o.episode.description += ' See https://example.org.' }).errors[0]).toContain('contains a link')
    expect(checks(o => { o.episode.tags = ['a tag that is far too long for the app'] }).errors[0]).toContain('at most 30')
    expect(checks(o => { o.episode.description = 'Short.' }).warnings).toEqual(['script.upload: The description has 1 words; it should have 60 to 250.'])
  })
  it('its length: far too short or long is refused, a little is said', () => {
    expect(checks(o => { o.episode.parts = o.episode.parts.slice(0, 3) }).errors.join()).toContain('far outside the 700 to 1300 words')
    expect(checks(o => { for (const p of o.episode.parts) p.lines = [...p.lines, ...p.lines] }).warnings.join()).toMatch(/The conversation has 1[3-6]\d\d words/)
  })
  const none = (o: EpisodeOutput) => o.episode as unknown as Record<string, unknown>
  it.each<[string, (o: EpisodeOutput) => void, 'errors' | 'warnings', string]>([
    ['a missing field', o => { delete none(o).tags }, 'errors', 'The episode: is missing its "tags" field.'],
    ['no parts at all', o => { none(o).parts = 'talk' }, 'errors', 'The episode needs a list of parts.'],
    ['nine parts', o => { o.episode.parts = [...o.episode.parts, o.episode.parts[0], o.episode.parts[1]] }, 'errors', 'There are 9 parts; an episode has 3 to 8.'],
    ['a mark in the description', o => { o.episode.description += ' **New**' }, 'errors', 'The description contains an asterisk, < or >.'],
    ['an empty tag', o => { o.episode.tags[0] = ' ' }, 'errors', 'tags must be a list of texts.'],
    ['one tag', o => { o.episode.tags = ['accruals'] }, 'warnings', 'There are 1 tags; there should be 5 to 15.'],
    ['a mark in a tag', o => { o.episode.tags[0] = '*accruals*' }, 'errors', 'Tag 1 contains a mark or a link.'],
    ['a link in a tag', o => { o.episode.tags[0] = 'https://example.org' }, 'errors', 'Tag 1 contains a mark or a link.'],
    ['a long title of a part', o => { o.episode.parts[2].title = 'x'.repeat(61) }, 'errors', 'Part 3: its title must have 1 to 60 characters'],
    ['a mark in a title of a part', o => { o.episode.parts[2].title = 'What <is> it' }, 'errors', 'Part 3: its title contains an asterisk, < or >.'],
    ['a host who hardly speaks', o => { for (const p of o.episode.parts) p.lines.forEach((l, i) => { l.who = i % 8 === 0 ? 'host' : 'guest' }) }, 'warnings', '% of the words; a conversation gives the host about a third.'],
    ['long lines all along', o => { for (const p of o.episode.parts) p.lines = p.lines.slice(0, 5).map(l => ({ ...l, text: Array(21).fill('word').join(' ') })) }, 'warnings', 'The lines average 21 words; spoken lines average 6 to 18.'],
    ['far too long', o => { for (const p of o.episode.parts) p.lines = [...p.lines, ...p.lines, ...p.lines] }, 'errors', 'far outside the 700 to 1300 words'],
    ['a body named in a line', line('The ACCA says so.'), 'errors', 'ACCA'],
    ['a body named in the description', o => { o.episode.description += ' For ACCA students.' }, 'errors', 'ACCA'],
    ['a body named in a tag', o => { o.episode.tags[0] = 'ACCA accruals' }, 'errors', 'ACCA'],
    ['a body named in a title of a part', o => { o.episode.parts[1].title = 'What ACCA asks' }, 'errors', 'ACCA'],
    ['a part of the note left out', o => { o.sourceSectionsCovered = o.sourceSectionsCovered.slice(0, 2) }, 'warnings', 's2'],
  ])('says it when there is %s', (_name, change, where, words) => { const r = checks(change); expect(r[where].join(' | ')).toContain(words); if (where === 'warnings') expect(r.errors).toEqual([]) })
  it('says a long speech once, not at every line after it', () => {
    expect(checks(o => { for (const i of [2, 3]) for (const l of o.episode.parts[i].lines) l.who = 'guest' }).warnings.filter(w => w.includes('without the other voice')).length).toBe(2)
  })
})
