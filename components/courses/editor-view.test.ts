// The course editor's rules that need no page (CS3).
import { describe, expect, it } from 'vitest'
import { keepTyped, NO_ANSWER, NoAnswer, refusalOf, titlesOf, typedTitles } from './editor-view'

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
    const lost = refusalOf({ status: 504, signedOut: false, error: 'FUNCTION_INVOCATION_TIMEOUT' }); expect([lost.message, lost instanceof NoAnswer]).toEqual([NO_ANSWER, true])
    const out = refusalOf({ status: 401, signedOut: true, error: 'Signed out' }); expect([out.message.includes('signed out'), out instanceof NoAnswer]).toEqual([true, false])
  })
})
