// MV-1: the lesson script — its brief, its prompt and its gate checks.
import { describe, expect, it } from 'vitest'
import { validateBrief } from './brief'
import { VIDEO_LENGTHS } from './blueprints/lesson-script'
import { compilePrompt, isCompiled } from './compiler'
import { LESSON_SCRIPT_BRIEF, STUDY_NOTE_BRIEF } from './fixtures/briefs'
import { mustCompile } from './fixtures/invalid'
import { SCRIPT_SCENES, scriptOutput } from './fixtures/outputs'
import { runGate } from './gate'
import { INSIGHT_DENSITY, TECHNICAL_ACCURACY } from './packs/house-style'
import type { ScriptOutput } from './types'

const SCRIPT = mustCompile(LESSON_SCRIPT_BRIEF)
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function changed(change: (o: ScriptOutput) => void, compiled = SCRIPT): ScriptOutput {
  const o = clone(scriptOutput(compiled))
  change(o)
  return o
}

function checks(o: unknown, compiled = SCRIPT): { errors: string[]; warnings: string[] } {
  const card = runGate(o, compiled)
  return {
    errors: card.findings.filter(f => f.severity === 'error').map(f => `${f.check}: ${f.message}`),
    warnings: card.findings.filter(f => f.severity === 'warning').map(f => `${f.check}: ${f.message}`),
  }
}

describe('lesson script brief', () => {
  it('needs a video length and a source note, and only a lesson script takes a length', () => {
    expect(validateBrief(LESSON_SCRIPT_BRIEF).brief).not.toBeNull()
    const noLength = { ...LESSON_SCRIPT_BRIEF }
    delete noLength.videoLength
    expect(validateBrief(noLength).findings.map(f => f.path)).toEqual(['brief.videoLength'])
    const noSource = { ...LESSON_SCRIPT_BRIEF }
    delete noSource.source
    expect(validateBrief(noSource).findings.map(f => f.path)).toEqual(['brief.source'])
    expect(validateBrief({ ...LESSON_SCRIPT_BRIEF, videoLength: 'long' }).findings.map(f => f.message)).toEqual(['The video length must be short, standard, deep or upright.'])
    expect(validateBrief({ ...STUDY_NOTE_BRIEF, videoLength: 'short' }).findings.map(f => f.message)).toEqual(['Only a lesson script takes a video length.'])
  })

  it('the three lengths keep their words, scenes and minutes in order', () => {
    // MV-1b (D428): the calm pace speaks about 128 words a minute with the pauses
    expect(VIDEO_LENGTHS.short).toEqual({ words: { min: 130, max: 380 }, scenes: { min: 5, max: 8 }, minutes: { min: 1, max: 3 } })
    expect(VIDEO_LENGTHS.standard).toEqual({ words: { min: 500, max: 880 }, scenes: { min: 8, max: 13 }, minutes: { min: 4, max: 7 } })
    expect(VIDEO_LENGTHS.deep).toEqual({ words: { min: 1000, max: 1500 }, scenes: { min: 11, max: 18 }, minutes: { min: 8, max: 12 } })
  })
})

describe('lesson script prompt', () => {
  it('asks for the length chosen, the allowed values and the script template', () => {
    const text = SCRIPT.text
    expect(text).toContain('Write the lesson script in "script" of the OUTPUT template: 8 to 13 scenes, about 4 to 7 minutes spoken. The narration has 500 to 880 words in total; aim for about 690. More than 1100 words of narration is refused, so count before you answer.')
    expect(text).toContain('layout: title_card, definition_diagram, card_grid, two_column_compare, pros_cons, numbered_process, checklist, worked_example, quick_check.')
    expect(text).toContain('"script": {')
    expect(text).toContain('Depth: the depth of the source note; never go beyond it.')
    expect(text).toContain('A lesson script uses plain text fields only (no blocks).')
    const deep = mustCompile({ ...LESSON_SCRIPT_BRIEF, videoLength: 'deep' })
    expect(deep.text).toContain('11 to 18 scenes, about 8 to 12 minutes spoken. The narration has 1000 to 1500 words in total')
    expect(deep.promptId).not.toBe(SCRIPT.promptId)
  })

  it('leaves out the packs that ask a new text for new insight, invented figures and added caveats', () => {
    expect(SCRIPT.text).not.toContain(INSIGHT_DENSITY)
    expect(SCRIPT.text).not.toContain(TECHNICAL_ACCURACY)
    expect(SCRIPT.text).not.toContain('Difficulty:')
    const note = compilePrompt(STUDY_NOTE_BRIEF)
    if (!isCompiled(note)) throw new Error('note')
    expect(note.text).toContain(INSIGHT_DENSITY)
    expect(note.text).toContain(TECHNICAL_ACCURACY)
    expect(note.text).not.toContain('"script"')
  })
})

describe('lesson script gate', () => {
  it('a valid script scores 100 and counts the spoken words, scenes and elements', () => {
    const card = runGate(scriptOutput(SCRIPT), SCRIPT)
    expect(card.findings).toEqual([])
    expect(card.stats.sections).toBe(SCRIPT_SCENES.length)
    expect(card.stats.blocks).toBe(SCRIPT_SCENES.reduce((n, s) => n + s.elements.length, 0))
    expect(card.stats.words).toBeGreaterThanOrEqual(550)
    expect(card.stats.words).toBeLessThanOrEqual(1000)
  })

  it('scene 1 must be the title card and the last scene the recap; only scene 1 is a title card', () => {
    expect(checks(changed(o => { o.script.scenes[0].layout = 'card_grid' })).errors).toEqual(['script.scenes: Scene 1 must be the title card (purpose title, layout title_card).'])
    expect(checks(changed(o => { o.script.scenes[8].purpose = 'list' })).errors).toEqual(['script.scenes: The last scene must be the recap (purpose recap).'])
    expect(checks(changed(o => { o.script.scenes[3].layout = 'title_card' })).errors).toEqual(['script.scenes: Scene 4: only scene 1 is a title card.'])
    expect(checks(changed(o => { o.script.scenes[8].layout = 'card_grid' })).warnings).toEqual(['script.scenes: The recap usually uses the checklist layout.'])
  })

  it('refuses a scene count outside the length, unknown values and extra fields', () => {
    const short = mustCompile({ ...LESSON_SCRIPT_BRIEF, videoLength: 'short' })
    const shortErrors = checks(scriptOutput(short), short).errors
    expect(shortErrors).toHaveLength(2)
    expect(shortErrors[1]).toBe('script.scenes: There are 9 scenes; this length needs 5 to 8.')
    expect(shortErrors[0]).toMatch(/^words\.total: The narration has \d+ words, far outside the 130 to 380 words asked for\.$/)
    expect(checks(changed(o => { o.script.scenes = o.script.scenes.slice(0, 2).concat(o.script.scenes.slice(7)) })).errors).toContain('script.scenes: There are 4 scenes; this length needs 8 to 13.')
    expect(checks(changed(o => { o.script.scenes[2].purpose = 'story' })).errors).toEqual(['script.scenes: Scene 3: its purpose must be one of title, concept, diagram, list, comparison, process, example, check, recap.'])
    expect(checks(changed(o => { o.script.scenes[2].elements[0].type = 'chart' })).errors).toEqual(['script.scenes: Scene 3, element 1: its type must be one of card, node, arrow, bullet, callout, example_box.'])
    expect(checks(changed(o => { (o.script.scenes[2] as unknown as Record<string, unknown>).music = 'on' })).errors).toEqual(['script.scenes: Scene 3: has an unexpected field "music".'])
    expect(checks(changed(o => { (o.script as unknown as Record<string, unknown>).voice = 'x' })).errors).toEqual(['script.upload: The script has an unexpected field "voice".'])
  })

  it('a shape error hides the output, so nothing is built from it', () => {
    const card = runGate(changed(o => { (o.script.scenes[2] as unknown as Record<string, unknown>).heading = 7 }), SCRIPT)
    expect(card.ok).toBe(false)
    expect(card.output).toBeNull()
  })

  it('each element names the line it appears with: cues rise from 1, below the number of lines; a line may show nothing new (MV-1b)', () => {
    const lines = SCRIPT_SCENES[3].narration.length
    expect(checks(changed(o => { o.script.scenes[3].elements[0].cue = lines })).errors[0]).toBe(`script.cues: Scene 4, element 1: its cue must be a whole number above 0 and below ${lines}, the number of narration lines.`)
    const swapped = checks(changed(o => { const e = o.script.scenes[3].elements; const t0 = e[0].cue; e[0].cue = e[1].cue; e[1].cue = t0 })).errors
    expect(swapped).toContain(`script.cues: Scene 4, element 2: its cue must be a whole number above ${SCRIPT_SCENES[3].elements[1].cue} and below ${lines}, the number of narration lines.`)
    expect(checks(changed(o => { o.script.scenes[3].elements[0].cue = 1.5 })).errors[0]).toMatch(/^script\.cues: Scene 4, element 1: its cue must be a whole number/)
    expect(checks(changed(o => { o.script.scenes[2].narration = o.script.scenes[2].narration.slice(0, 2) })).errors).toContain('script.cues: Scene 3: has 2 elements, so it needs at least 3 narration lines (one for the heading, then one for each element to appear with); it has 2.')
    expect(SCRIPT_SCENES.some(sc => sc.narration.length > sc.elements.length + 1)).toBe(true)
  })

  it('short spoken beats: dotted abbreviations are refused, a long average and reading the screen are flagged (MV-1b)', () => {
    expect(checks(changed(o => { o.script.scenes[1].narration[1] = 'An E.U. company reports under I.F.R.S. standards.' })).errors).toEqual(['script.narration: Scene 2, narration line 1: writes an abbreviation with dots; write it in capitals with no dots (IFRS, EU).'])
    expect(checks(changed(o => { o.script.scenes[1].narration[1] = 'An EU company reports under IFRS standards.' })).errors).toEqual([])
    const wordy = changed(o => { o.script.scenes.forEach(sc => { sc.narration = sc.narration.map(l => `${l} And that is a point you should certainly keep firmly in your mind.`) }) })
    expect(checks(wordy).warnings.filter(w => w.includes('average'))).toEqual([expect.stringMatching(/^script\.narration: The narration lines average [\d.]+ words; short spoken beats average 6 to 14\.$/)])
    const el = SCRIPT_SCENES[1].elements[0]
    const read = changed(o => { o.script.scenes[1].elements[0].text = 'records a cost in the period'; o.script.scenes[1].narration[el.cue] = 'An accrual records a cost in the period in which it was used.' })
    expect(checks(read).warnings).toEqual([`script.narration: Scene 2, narration line ${el.cue}: reads its element's text word for word; say a full sentence around it instead.`])
  })

  it('keeps on-screen text inside its limits and free of marks', () => {
    expect(checks(changed(o => { o.script.scenes[1].kicker = 'The idea behind it all' })).errors).toEqual(['script.screen: Scene 2: the kicker has 5 words; at most 4 fit on screen.'])
    expect(checks(changed(o => { o.script.scenes[1].elements[0].text = 'Electricity used in the final month of the year by the kilns and the lights' })).errors).toEqual(['script.screen: Scene 2, element 1: the text has 15 words; at most 14 fit on screen.'])
    expect(checks(changed(o => { o.script.scenes[1].elements[0].title = '**Cost used**' })).errors).toEqual(['script.screen: Scene 2, element 1: the title contains an asterisk, < or >; on-screen text has no marks.'])
    expect(checks(changed(o => { o.script.scenes[1].heading = '' })).errors).toEqual(['script.screen: Scene 2: the heading is empty.'])
    const nine = changed(o => {
      const extra = { cue: 0, type: 'card', title: 'Extra', text: 'Extra card' }
      o.script.scenes[3].elements = Array.from({ length: 9 }, (_, i) => ({ ...extra, cue: i + 1 }))
      o.script.scenes[3].narration = Array.from({ length: 10 }, () => 'A short spoken line about the estimate.')
    })
    expect(checks(nine).errors).toEqual(['script.screen: Scene 4: has 9 elements; at most 8 fit on screen.'])
  })

  it('narration is spoken: no digits, no symbols, at most 25 words a line, no dotted abbreviations, and it makes sense with no picture', () => {
    expect(checks(changed(o => { o.script.scenes[4].narration[1] = 'The amount is twenty per cent of the bill, or £463.' })).errors).toEqual([
      'script.narration: Scene 5, narration line 1: contains a digit; write numbers as they are spoken.',
      'script.narration: Scene 5, narration line 1: contains a symbol such as £, % or /; write it as it is spoken.',
    ])
    expect(checks(changed(o => { o.script.scenes[4].narration[1] = 'Debit and/or credit.' })).errors).toEqual(['script.narration: Scene 5, narration line 1: contains a symbol such as £, % or /; write it as it is spoken.'])
    expect(checks(changed(o => { o.script.scenes[4].narration[1] = Array.from({ length: 26 }, () => 'word').join(' ') })).errors).toEqual(['script.narration: Scene 5, narration line 1: has 26 words; a line has at most 25.'])
    expect(checks(changed(o => { o.script.scenes[4].narration[1] = '  ' })).errors).toEqual(['script.narration: Scene 5, narration line 1: must be spoken text.'])
    expect(checks(changed(o => { o.script.scenes[1].narration[1] = 'In this video, the pottery runs its kilns to the last day.' })).warnings).toEqual(['script.audio: Scene 2, narration line 1: says "in this video"; the lesson is also heard with no picture.'])
    expect(checks(changed(o => { o.script.scenes[1].narration[1] = 'The figures shown here belong to the year.' })).warnings).toEqual(['script.audio: Scene 2, narration line 1: says "shown here"; the lesson is also heard with no picture.'])
  })

  it('checks the upload texts: title, thumbnail, description and tags', () => {
    expect(checks(changed(o => { o.title = 'How to record and reverse an accrual at the year end in a small business' })).errors).toEqual(['script.upload: The title is 72 characters; a video title must be at most 70.'])
    expect(checks(changed(o => { o.script.thumbnailText = '' })).errors).toEqual(['script.upload: The thumbnail text must be 1 to 4 words.'])
    expect(checks(changed(o => { o.script.description += ' Read more at https://www.example.com.' })).errors).toContain('script.upload: The description contains a link; leave links out (the site adds them).')
    expect(checks(changed(o => { o.script.description = 'Too short.' })).warnings).toEqual(['script.upload: The description has 2 words; it should have 120 to 300.'])
    expect(checks(changed(o => { o.script.tags = o.script.tags.slice(0, 5) })).warnings).toEqual(['script.upload: There are 5 tags; there should be 10 to 15.'])
    expect(checks(changed(o => { o.script.tags[0] = 'a very long tag that goes on and on' })).errors).toEqual(['script.upload: Tag 1 has 35 characters; at most 30.'])
    expect(checks(changed(o => { o.script.tags = Array.from({ length: 15 }, (_, i) => `accrual lesson tag number ${String.fromCharCode(97 + i)}x`) })).errors).toEqual([])
    expect(checks(changed(o => { o.script.tags = Array.from({ length: 15 }, (_, i) => `accrual lesson tag number ${String.fromCharCode(97 + i)}xxx`) })).errors).toEqual(['script.upload: The tags have 464 characters in all; at most 450.'])
    expect(checks(changed(o => { delete (o.script as Partial<ScriptOutput['script']>).tags })).errors).toEqual(['script.upload: The script is missing its "tags" field.'])
  })

  it('a worked example and varied layouts are asked for, and a part of the note left out is shown, not refused', () => {
    expect(checks(changed(o => { o.script.scenes[4].purpose = 'list' })).warnings).toEqual(['script.scenes: No scene is a worked example; add one from the note if it has one.'])
    expect(checks(changed(o => { o.script.scenes.forEach((s, i) => { if (i > 0 && i < 7) s.layout = 'card_grid'; if (i === 8) s.layout = 'card_grid' }) })).warnings).toEqual([
      'script.scenes: The scenes use only 3 different layouts; vary them to suit the content.',
      'script.scenes: The recap usually uses the checklist layout.',
    ])
    const card = runGate(changed(o => { o.sourceSectionsCovered = ['s0', 's1'] }), SCRIPT)
    expect(card.ok).toBe(true)
    expect(card.findings.map(f => `${f.severity} ${f.check}`)).toEqual(['warning coverage.source', 'warning coverage.source'])
  })

  it('asks for one quick check just before the recap, with a question and an answer (D427)', () => {
    expect(checks(changed(o => { o.script.scenes.splice(7, 1); o.script.scenes.forEach((s, i) => { s.id = i + 1 }) })).warnings).toEqual(['script.scenes: There is no quick check; add one just before the recap.'])
    expect(checks(changed(o => { o.script.scenes[7].layout = 'card_grid' })).errors).toEqual(['script.scenes: Scene 8: a quick check uses the quick_check layout.'])
    expect(checks(changed(o => { o.script.scenes[7].elements.pop(); o.script.scenes[7].narration.pop() })).errors).toEqual(['script.scenes: Scene 8: a quick check has exactly two elements, the question and the answer.'])
    expect(checks(changed(o => { o.script.scenes[3].layout = 'quick_check' })).errors).toEqual(['script.scenes: Scene 4: only the quick check uses the quick_check layout.'])
    const early = changed(o => { const [c] = o.script.scenes.splice(7, 1); o.script.scenes.splice(2, 0, c); o.script.scenes.forEach((s, i) => { s.id = i + 1 }) })
    expect(checks(early).warnings).toEqual(['script.scenes: Scene 3: the quick check usually comes just before the recap.'])
  })

  it('counts only the narration and refuses far too much or far too little', () => {
    const long = changed(o => { o.script.scenes.forEach(s => { s.narration = s.narration.map(l => `${l} Keep that in mind.`) }) })
    expect(checks(long).errors.filter(e => e.startsWith('words.total'))).toEqual([])
    expect(checks(long).warnings.filter(e => e.startsWith('words.total'))).toHaveLength(1)
    const far = changed(o => { o.script.scenes.forEach(s => { s.narration = s.narration.map(l => `${l} ${l} ${l}`) }) })
    expect(checks(far).errors.filter(e => e.startsWith('words.total'))).toHaveLength(1)
    const thin = changed(o => { o.script.scenes.forEach(s => { s.narration = s.narration.map(() => 'A short line.') }) })
    expect(checks(thin).errors).toEqual(['words.total: The narration has 195 words, far outside the 500 to 880 words asked for.'])
  })

  it('names no professional body and links nowhere, as every other answer', () => {
    expect(checks(changed(o => { o.script.scenes[0].narration[0] += ' It suits ACCA students.' })).errors[0]).toMatch(/^body\.names: .*names "ACCA"/)
    expect(checks(changed(o => { o.script.scenes[1].elements[0].text = 'See /study/accruals for more' })).errors[0]).toMatch(/^links\.internal: /)
  })
})

describe('a short for phones (C3)', () => {
  const UP = mustCompile({ ...LESSON_SCRIPT_BRIEF, videoLength: 'upright' })
  const scene = (id: number, purpose: string, layout: string, heading: string, elements: [number, string, string][], narration: string[]) =>
    ({ id, purpose, layout, kicker: 'Accruals', heading, subheading: '', elements: elements.map(([cue, title, text]) => ({ cue, type: 'card', title, text })), narration })
  const short = (change: (o: ScriptOutput) => void = () => {}): ScriptOutput => changed(o => {
    o.script.scenes = [
      scene(1, 'title', 'title_card', 'No invoice yet. Is it a cost?', [], ['The power is used, but no bill has come.', 'Is it a cost this month?']),
      scene(2, 'concept', 'card_grid', 'Yes. This month.', [[1, 'Used in December', 'So it is a December cost'], [2, 'The bill comes later', 'That changes nothing']], ['Yes, it is.', 'You used the power in December, so December bears the cost.', 'The date on the bill changes nothing.']),
      scene(3, 'example', 'worked_example', 'What you book', [[1, 'Estimate', '£2,317']], ['So you estimate it and book it.', 'Two thousand three hundred and seventeen pounds, as an accrual.', 'Profit is right, with or without the bill.']),
    ] as unknown as ScriptOutput['script']['scenes']
    o.script.description = 'The power is used in December and the bill comes in January. This short shows in under a minute why the cost belongs to December, how an accrual puts it there, and what happens to profit when somebody waits for the invoice.'
    change(o)
  }, UP)
  it('takes one point of its note: the parts it leaves out are no warning (E1)', () => {
    expect(runGate(short(o => { o.sourceSectionsCovered = ['s1'] }), UP).findings.filter(f => f.check === 'coverage.source')).toEqual([])
  })
  it('has its own prompt: a hook, one idea, sixty seconds; no welcome, no recap, no quick check of a lesson', () => {
    expect(UP.text).toContain('3 to 5 scenes, at most sixty seconds with its end card. The narration has 50 to 100 words in total')
    // The template a model reads last offers nothing that the gate refuses, and the task speaks of a short.
    for (const has of ['"subheading": "",', 'for one video held upright', 'two to six words are usual', 'does no line repeat the text of an element word for word?']) expect([has, UP.text.includes(has), mustCompile(LESSON_SCRIPT_BRIEF).text.includes(has)]).toEqual([has, true, false])
    for (const not of ['or an empty text', 'also a podcast episode', 'Teach the source note as a spoken lesson']) expect([not, UP.text.includes(not), mustCompile(LESSON_SCRIPT_BRIEF).text.includes(not)]).toEqual([not, false, true])
    for (const has of ['This is a SHORT for phones', 'Scene 1 is the hook', 'at most 12 words', 'At most 4 elements in a scene', 'no scene is a recap; no scene has a subheading; no scene has more than 4 elements', 'The description is 30 to 120 words with no links', 'does the last line hold what is worth remembering?', '<30 to 120 words of plain sentences']) expect([has, UP.text.includes(has)]).toEqual([has, true])
    for (const not of ['a brief welcome', 'Just before the recap', "Give every scene a teacher's shape", 'episode title', 'a full natural sentence around it', 'the last scene is the recap', 'at least one scene is a worked example', '120 to 300 words', 'say "in this lesson"', 'at most 8 elements in a scene', 'end with a one-line takeaway?', 'example, check, recap', "Let's recap"]) expect([not, UP.text.includes(not), SCRIPT.text.includes(not)]).toEqual([not, false, true])
    // The rules of the voice are the same for every length.
    for (const same of ['Speak in short beats', 'Write abbreviations in capitals', 'Say figures the way a person would']) expect(UP.text).toContain(same)
  })
  it('a good one passes with no word about a lesson, also without an example', () => {
    expect(checks(short(), UP)).toEqual({ errors: [], warnings: [] })
    expect(checks(short(o => { o.script.scenes[2].purpose = 'concept' }), UP)).toEqual({ errors: [], warnings: [] })
  })
  it('refuses a slow hook, parts beside the hook, a full screen, a recap and a script longer than a minute', () => {
    expect(checks(short(o => { o.script.scenes[0].narration[0] = 'In this short we are going to look at the question of whether a cost counts.' }), UP).errors).toEqual(['script.narration: The first line has 16 words; the hook of a short has at most 12.'])
    expect(checks(short(o => { o.script.scenes[0].elements = [{ cue: 1, type: 'card', title: 'A', text: 'B' }] as never }), UP).errors).toEqual(['script.screen: The hook of a short has no elements: its heading stands alone.'])
    expect(checks(short(o => { const s = o.script.scenes[1]; s.elements = [1, 2, 3, 4, 5].map(cue => ({ cue, type: 'card', title: 'A', text: 'B' })) as never; s.narration = ['One is here.', 'Two is here now.', 'Three is here now.', 'Four is here now.', 'Five is here now.', 'Six is here now.'] }), UP).errors).toEqual(['script.screen: Scene 2: has 5 elements; at most 4 fit on screen.'])
    expect(checks(short(o => { o.script.scenes[1].subheading = 'More words' }), UP).errors).toEqual(['script.screen: Scene 2: a short shows no subheading; leave it an empty text.'])
    expect(checks(short(o => { o.script.scenes[2].purpose = 'recap' }), UP).errors).toEqual(['script.scenes: Scene 3: a short has no recap.'])
    expect(checks(short(o => { o.script.scenes[2].narration = Array.from({ length: 12 }, () => 'You book the cost now, and you reverse it when the bill comes.') }), UP).errors.join()).toContain('far outside the 50 to 100 words')
    expect(checks(short(o => { o.script.description = 'Too short.' }), UP).warnings).toEqual(['script.upload: The description has 2 words; it should have 30 to 120.'])
  })
  it('a lesson is judged as before', () => { expect(checks(changed(o => { o.script.scenes[0].narration[0] = 'Welcome to Accounting Body, where today we look at what an accrual is and why.' })).errors).toEqual([]) })
})
