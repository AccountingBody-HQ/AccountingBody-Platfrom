// The ONE rule for work that leaving would lose (MH3), as a table of named moments: what is lost against
// what the rule says. The rows are the moments the MH2 review found wrong, and their neighbours.
import { describe, it, expect } from 'vitest'
import { holdsWork, isRunning } from './leave'

const ROWS: [string, Parameters<typeof holdsWork>[0], boolean][] = [
  ['a tab just opened', {}, false],
  ['an empty paste box', { answer: '' }, false],
  ['only spaces pasted', { answer: '  \n\t ' }, false],
  ['a pasted answer', { answer: '{"a":1}' }, true],
  ['a checked result from a paste', { answer: '{"a":1}', checked: true }, true],
  ['a checked result made by the AI (no paste)', { answer: '', checked: true }, true],
  ['just published: the box emptied, nothing checked', { answer: '', checked: false }, false],
  ['a NEW paste after a publish', { answer: 'new', checked: false }, true],
  ['a making call running, nothing checked before', { running: true }, true],
  ['a lookup only', { running: false }, false],
]

describe('work that leaving would lose', () => {
  for (const [name, state, lost] of ROWS) it(`${name}: ${lost ? 'asks' : 'does not ask'}`, () => expect(holdsWork(state)).toBe(lost))

  it('counts every busy state as running except none and a plain lookup', () => {
    expect(isRunning(null)).toBe(false)
    expect(isRunning('finding')).toBe(false)
    for (const busy of ['checking', 'generating', 'shortening', 'publishing', 'review', 'production']) expect([busy, isRunning(busy)]).toEqual([busy, true])
  })
})
