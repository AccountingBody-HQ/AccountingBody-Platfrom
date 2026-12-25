// The course system, release A2: the course design — its brief, its prompt
// and its gate checks (the alignment table).
import { describe, expect, it } from 'vitest'
import { blueprintFor } from './blueprints/index'
import { COURSE_SIZES, DESIGN_LIMITS } from './blueprints/course-design'
import { validateBrief } from './brief'
import { compilePrompt, isCompiled } from './compiler'
import { designKey } from './design-gate'
import { STUDY_NOTE_BRIEF } from './fixtures/briefs'
import { COURSE_DESIGN_BRIEF, DESIGN, designOutput } from './fixtures/course'
import { mustCompile } from './fixtures/invalid'
import { runGate } from './gate'
import { BLUEPRINT_IDS, CHECK_ORDER, CONTENT_TYPES, type CourseDesignOutput } from './types'
import { DOCUMENT_TYPES } from '../content-studio/document'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function changed(change: (o: CourseDesignOutput) => void): CourseDesignOutput {
  const o = clone(designOutput())
  change(o)
  return o
}

function errors(o: unknown, compiled = DESIGN): string[] {
  return runGate(o, compiled).findings.filter(f => f.severity === 'error').map(f => `${f.check}: ${f.message}`)
}

describe('course design: the lists', () => {
  it('is a content type and a blueprint of its own, with a kind of answer of its own', () => {
    expect(CONTENT_TYPES).toContain('course-design')
    expect(BLUEPRINT_IDS).toContain('course-design')
    const choice = blueprintFor('course-design')
    expect(choice.blueprint.id).toBe('course-design')
    expect(choice.blueprint.output).toBe('courseDesign')
    expect(choice.blueprint.sections).toEqual([])
  })

  it('is not offered by the Make-notes screen: a design can never be published as a note', () => {
    expect(DOCUMENT_TYPES).not.toContain('course-design')
    expect(DOCUMENT_TYPES).toHaveLength(11)
  })

  it('adds its nine checks after the lesson script\'s, before the course lesson\'s', () => {
    const at = CHECK_ORDER.indexOf('design.shape')
    expect(CHECK_ORDER.slice(at, at + 9)).toEqual([
      'design.shape', 'design.outcomes', 'design.assessment', 'design.lessons', 'design.order', 'design.terms', 'design.unique', 'design.size', 'design.case',
    ])
    expect(CHECK_ORDER.indexOf('script.upload')).toBe(at - 1)
  })
})

describe('course design brief', () => {
  it('needs a course size, and only a course design takes one', () => {
    expect(validateBrief(COURSE_DESIGN_BRIEF).brief).not.toBeNull()
    const noSize = { ...COURSE_DESIGN_BRIEF }
    delete noSize.courseSize
    expect(validateBrief(noSize).findings.map(f => f.message)).toEqual(['A course design needs a course size.'])
    expect(validateBrief({ ...COURSE_DESIGN_BRIEF, courseSize: 'huge' }).findings.map(f => f.message)).toEqual(['The course size must be short, standard or long.'])
    expect(validateBrief({ ...STUDY_NOTE_BRIEF, courseSize: 'short' }).findings.map(f => f.message)).toEqual(['Only a course design takes a course size.'])
  })

  it('takes no source note, no related notes, no topic list, no question count and no video length', () => {
    const messages = (extra: Record<string, unknown>) => validateBrief({ ...COURSE_DESIGN_BRIEF, ...extra }).findings.map(f => f.message)
    expect(messages({ source: STUDY_NOTE_BRIEF.source })).toEqual(['A course design takes no source note: it is planned from the topic.'])
    expect(messages({ relatedNotes: [] })).toEqual(['A course design takes no related notes: it holds no link.'])
    expect(messages({ topicChoices: [{ slug: 'cash', subject: 'financial-management' }] })).toEqual(['Only a note takes the topic list.'])
    expect(messages({ questionCount: 10 })).toEqual(['Only a practice question set takes a question count.'])
    expect(messages({ videoLength: 'short' })).toEqual(['Only a lesson script takes a video length.'])
  })

  it('still names how many content types there are', () => {
    expect(validateBrief({ ...COURSE_DESIGN_BRIEF, contentType: 'course' }).findings.map(f => f.message)).toContain(`The brief needs one of the ${CONTENT_TYPES.length} content types.`)
  })
})

describe('course design prompt', () => {
  it('asks for the size of the brief and shows the whole template', () => {
    for (const size of ['short', 'standard', 'long'] as const) {
      const compiled = compilePrompt({ ...COURSE_DESIGN_BRIEF, courseSize: size })
      if (!isCompiled(compiled)) throw new Error('did not compile')
      const spec = COURSE_SIZES[size]
      expect(compiled.text).toContain(`${spec.lessons.min} to ${spec.lessons.max} lessons in ${spec.chapters.min} to ${spec.chapters.max} chapters`)
      expect(compiled.text).toContain(`… ${spec.lessons.min} to ${spec.lessons.max} lessons in all, l1, l2, l3 … in teaching order`)
      expect(compiled.promptVersion).toMatch(/^course-design@1\.0\.0\/engine@/)
    }
    for (const field of ['"audience"', '"prerequisites"', '"outcomes"', '"assessment"', '"runningCase"', '"chapters"', '"lessons"', '"completion"', '"media"']) {
      expect(DESIGN.text).toContain(`    ${field}: `)
    }
  })

  it('speaks as a course designer, in plain text, with the design self-check and no block guide', () => {
    expect(DESIGN.text).toContain('A senior instructional designer')
    expect(DESIGN.text).toContain('A course design uses plain text fields only (no blocks).')
    expect(DESIGN.text).toContain('"buildsOn" names only EARLIER lessons. A lesson after l1 that names none is flagged, and so is a course where most lessons build on none of the three lessons before them.')
    // FINDINGS NZZZZZZL (N9, N10, N11, A11): the self-check says what is flagged and what is refused, with the gate's own numbers.
    expect(DESIGN.text).toContain('The whole design should have 300 to 6,000 words: outside that range it is flagged, and under 240 or over 7,500 it is refused.')
    expect(DESIGN.text).toContain('a lesson that introduces more than 4 new terms.')
    expect(DESIGN.text).toContain("(a lesson's search phrase may be the same as its own title)")
    expect(DESIGN.text).toContain('a design where no example names it is refused, and one where fewer than half do is flagged.')
    expect(DESIGN.text).toContain('The running case may hold an amount of its own ("Tax charge for the year: 12,000"), never the rate or the rule behind it.')
    expect(DESIGN.text).toContain('or after an opening such as "to", "be able to" or "the learner will"')
    expect(DESIGN.text).toContain('Every text is plain text with no marks at all. Never write an internal path or a web link.')
    expect(DESIGN.text).not.toContain('Every block is one JSON object')
    expect(DESIGN.text).toContain('SOURCE NOTE\nNo source note: write from the topic.')
  })

  it('gives a different size a different prompt id', () => {
    expect(mustCompile({ ...COURSE_DESIGN_BRIEF, courseSize: 'standard' }).promptId).not.toBe(DESIGN.promptId)
  })
})

describe('course design gate: a sound design', () => {
  it('passes with no finding at all and counts its parts', () => {
    const card = runGate(designOutput(), DESIGN)
    expect(card.findings).toEqual([])
    expect(card.ok).toBe(true)
    expect(card.score).toBe(100)
    expect(card.output).not.toBeNull()
    expect(card.stats.sections).toBe(2)
    expect(card.stats.blocks).toBe(8)
    expect(card.stats.words).toBeGreaterThan(200)
  })

  it('passes as pasted text too', () => {
    expect(runGate(JSON.stringify(designOutput(), null, 2), DESIGN).ok).toBe(true)
  })
})

describe('course design gate: one fault each', () => {
  it.each<[string, (o: CourseDesignOutput) => void, string]>([
    ['an outcome no lesson teaches', o => { o.courseDesign.lessons[5].outcomes = ['o2'] }, 'design.outcomes: No lesson teaches outcome o3.'],
    ['an outcome no assessment proves', o => { o.courseDesign.assessment[2].outcomes = ['o1'] }, 'design.assessment: No assessment item proves outcome o4.'],
    ['a lesson that builds on a later one', o => { o.courseDesign.lessons[2].buildsOn = ['l5'] }, 'design.order: Lesson l3 builds on l5, which is not an earlier lesson.'],
    ['a lesson that builds on itself', o => { o.courseDesign.lessons[2].buildsOn = ['l3'] }, 'design.order: Lesson l3 builds on l3, which is not an earlier lesson.'],
    ['a lesson that builds on an unknown lesson', o => { o.courseDesign.lessons[2].buildsOn = ['l99'] }, 'design.order: Lesson l3 builds on "l99", which is not a lesson of the design.'],
    ['a term introduced twice', o => { o.courseDesign.lessons[6].introduces = ['Operating  Cycle.'] }, 'design.terms: The term "Operating  Cycle." is introduced in l2 and again in l7; a term is introduced once.'],
    ['two lessons with one title', o => { o.courseDesign.lessons[4].title = 'the OPERATING cycle!' }, 'design.unique: Lessons l2 and l5 have the same title.'],
    ['two lessons with one search phrase', o => { o.courseDesign.lessons[4].searchPhrase = o.courseDesign.lessons[1].searchPhrase }, 'design.unique: Lessons l2 and l5 have the same search phrase.'],
    ['a lesson in an unknown chapter', o => { o.courseDesign.lessons[7].chapter = 'c9' }, 'design.lessons: Lesson l8 is in "c9", which is not a chapter of the design.'],
    ['a lesson that goes back a chapter', o => { o.courseDesign.lessons[7].chapter = 'c1' }, 'design.lessons: Lesson l8 goes back to chapter c1; a chapter\'s lessons stand together, in order.'],
    ['a lesson that names an unknown outcome', o => { o.courseDesign.lessons[0].outcomes = ['o1', 'o7'] }, 'design.lessons: Lesson l1 names an outcome that is not in the design.'],
    ['an assessment item of an unknown kind', o => { o.courseDesign.assessment[0].kind = 'exam' }, 'design.assessment: Assessment item a1 needs a kind: quiz, exercise, case.'],
    ['a running case no lesson uses', o => { o.courseDesign.lessons.forEach(l => { l.example = 'A made-up shop works it out.' }) }, 'design.case: No lesson\'s example names the running case ("Harbour Tiles").'],
    ['a running case with too few figures', o => { o.courseDesign.runningCase.figures = o.courseDesign.runningCase.figures.slice(0, 2) }, 'design.case: The running case needs 3 to 12 figures.'],
    ['an id out of order', o => { o.courseDesign.lessons[3].id = 'l9' }, 'design.shape: Item 4 of the lessons must have the id "l4".'],
    ['a lesson with a field too many', o => { (o.courseDesign.lessons[0] as unknown as Record<string, unknown>).video = 'yes' }, 'design.shape: Item 1 of the lessons needs exactly these fields: id, chapter, title, aim, outcomes, introduces, buildsOn, searchPhrase, example.'],
    ['a mark in a text', o => { o.courseDesign.audience = 'For **everyone**' }, 'design.shape: The audience contains an asterisk, < or >; a design is plain text.'],
    ['a text over its limit', o => { o.courseDesign.completion = 'x'.repeat(DESIGN_LIMITS.completionChars + 1) }, 'design.shape: The completion rule has 301 characters; at most 300.'],
    ['a missing part', o => { delete (o.courseDesign as unknown as Record<string, unknown>).media }, 'design.shape: The design is missing its "media" field.'],
    ['a part too many', o => { (o.courseDesign as unknown as Record<string, unknown>).price = 'free' }, 'design.shape: The design has an unexpected field "price".'],
  ])('refuses %s', (_name, change, message) => {
    const found = errors(changed(change))
    expect(found).toContain(message)
  })

  it('names the fault and nothing else for the three faults of the study (STUDY-A2 section 3, point 8)', () => {
    expect(errors(changed(o => { o.courseDesign.lessons[5].outcomes = ['o2'] }))).toEqual(['design.outcomes: No lesson teaches outcome o3.'])
    expect(errors(changed(o => { o.courseDesign.lessons[2].buildsOn = ['l5'] }))).toEqual(['design.order: Lesson l3 builds on l5, which is not an earlier lesson.'])
    expect(errors(changed(o => { o.courseDesign.lessons[6].introduces = ['operating cycle'] }))).toEqual(['design.terms: The term "operating cycle" is introduced in l2 and again in l7; a term is introduced once.'])
  })

  it('refuses a course outside the size the brief asked for, and names the size', () => {
    const few = changed(o => { o.courseDesign.lessons = o.courseDesign.lessons.slice(0, 5) })
    expect(errors(few)).toContain('design.size: The course has 5 lessons; this size of course has 6 to 12.')
    const standard = mustCompile({ ...COURSE_DESIGN_BRIEF, courseSize: 'standard' })
    expect(errors(designOutput(standard), standard)).toEqual([
      'design.size: The course has 2 chapters; this size of course has 3 to 8.',
      'design.size: The course has 8 lessons; this size of course has 12 to 24.',
    ])
  })

  it('refuses an empty chapter', () => {
    const o = changed(d => { d.courseDesign.chapters.push({ id: 'c3', title: 'Paying suppliers', aim: 'Decide when to pay.' }) })
    expect(errors(o)).toEqual(['design.lessons: Chapter c3 has no lesson.'])
  })

  it('keeps the rules every answer faces: no body name, no link, the right prompt, no other payload', () => {
    expect(errors(changed(o => { o.courseDesign.audience = 'Students preparing for ACCA papers.' })).some(e => e.startsWith('body.names: '))).toBe(true)
    expect(errors(changed(o => { o.courseDesign.media = 'See /study/working-capital for more.' })).some(e => e.startsWith('links.internal: '))).toBe(true)
    expect(errors(changed(o => { o.promptId = '0000000000000000' }))).toEqual(['envelope.prompt: This answer was made from a different prompt.'])
    expect(errors(changed(o => { (o as unknown as Record<string, unknown>).document = { sections: [] } }))).toEqual(['envelope.fields: The answer has a "document" part, but this content type uses "courseDesign".'])
    expect(errors(changed(o => { o.sourceSectionsCovered = ['s1'] }))).toEqual(['coverage.source: There is no source note, so sourceSectionsCovered must be empty.'])
  })

  it('gives no output when the shape is wrong, and never throws on rubbish', () => {
    expect(runGate(changed(o => { o.courseDesign.lessons[3].id = 'l9' }), DESIGN).output).toBeNull()
    for (const part of [null, [], 'text', 7, { lessons: 'none' }, { outcomes: [null], lessons: [[]], chapters: [{}], assessment: [7], runningCase: [] }]) {
      const card = runGate({ ...designOutput(), courseDesign: part }, DESIGN)
      expect(card.ok).toBe(false)
      expect(card.output).toBeNull()
    }
  })

  it('compares titles, phrases and terms without case, punctuation or extra spaces', () => {
    expect(designKey('  The  Operating-Cycle!  ')).toBe('the operating cycle')
    expect(designKey('Cash, conversion; cycle')).toBe(designKey('cash conversion cycle'))
  })
})

// FINDINGS NZZZZZZL (V2): the marks of more scripts and the emoji are separators; letters of every script are kept.
describe('designKey: more separators', () => {
  it.each<[string, string]>([
    ['\u0645\u0627\u0644\u060c \u0646\u0642\u062f\u061f', '\u0645\u0627\u0644 \u0646\u0642\u062f'],
    ['\u0928\u0915\u0926\u0964 \u092a\u0942\u0902\u091c\u0940\u0965', '\u0928\u0915\u0926 \u092a\u0942\u0902\u091c\u0940'],
    ['Cash \ud83d\udcb0 flow \ud83d\ude80!', 'cash flow'],
    ['\ud83d\udcb0\ud83d\ude80', ''],
    ['Inventory days', 'inventory days'],
  ])('reads "%s" as "%s"', (text, key) => {
    expect(designKey(text)).toBe(key)
  })
})
