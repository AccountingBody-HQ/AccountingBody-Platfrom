// The course editor's rules that need no page (CS3).
import { describe, expect, it } from 'vitest'
import { COURSE_MAYBE_DELETED, keepTyped, NO_ANSWER, NoAnswer, refusalOf, Refused, titlesOf, typedTitles, whatFailed } from './editor-view'

const course = (a = 'One', b = 'First', c = 'Two') => [{ id: 'c1', chapter_title: a, lessons: [{ id: 'l1', title: b }] }, { id: 'c2', chapter_title: c, lessons: [] }]
const saved = titlesOf(course())

describe('a course that is read again', () => {
  it('keeps every title that is being typed, and takes the rest as it is saved', () => {
    expect(Array.from(typedTitles(course('One!', 'First', 'Two'), saved))).toEqual([['c1', 'One!']])
    expect(typedTitles(course(), saved).size).toBe(0)
    expect(keepTyped(course('One!', 'First?'), course('Uno', 'Primo', 'Dos'), saved)).toEqual(course('One!', 'First?', 'Dos'))
  })
  it('a refused title goes back, another one stays; what is gone or new is as it was read', () => {
    expect(keepTyped(course('', 'First?'), course(), saved, 'c1')).toEqual(course('One', 'First?'))
    expect(keepTyped(course('One!', 'First?'), [{ id: 'c3', chapter_title: 'New', lessons: [] }], saved)).toEqual([{ id: 'c3', chapter_title: 'New', lessons: [] }])
  })
})

describe('a change that was not answered with success', () => {
  it('says our own sentence, or that no answer came, never the words of a gateway', () => {
    const refused = refusalOf({ status: 409, said: true, signedOut: false, error: 'No.' }); expect([refused.message, refused instanceof NoAnswer]).toEqual(['No.', false])
    expect(refused instanceof Refused).toBe(true); expect(refusalOf({ status: 500, said: true, signedOut: false, error: 'Later.' }) instanceof Refused).toBe(false)
    // The route itself says 504 when the database gave no answer: not known either.
    expect(refusalOf({ status: 504, said: true, signedOut: false, error: 'x' }) instanceof NoAnswer).toBe(true); expect(refusalOf({ status: 502, signedOut: false, error: 'x' }, COURSE_MAYBE_DELETED).message).toBe(COURSE_MAYBE_DELETED)
    const lost = refusalOf({ status: 504, signedOut: false, error: 'FUNCTION_INVOCATION_TIMEOUT' }); expect([lost.message, lost instanceof NoAnswer]).toEqual([NO_ANSWER, true])
    const out = refusalOf({ status: 401, signedOut: true, error: 'Signed out' }); expect([out.message.includes('signed out'), out instanceof NoAnswer]).toEqual([true, false])
  })
  it('says that the page shows what is saved only when the course could be read again (CS6)', () => {
    expect(whatFailed(new NoAnswer(NO_ANSWER), true)).toBe(`${NO_ANSWER} The page now shows what is saved: if the change is there, do not make it again.`)
    for (const e of [new NoAnswer(NO_ANSWER), new Refused('No.'), 'x']) expect(whatFailed(e, false)).toMatch(/The course could not be read again either: reload the page before you go on\.$/)
    expect([whatFailed(new Refused('No.'), true), whatFailed(undefined, true)]).toEqual(['No.', 'The change could not be saved.'])
  })
})
