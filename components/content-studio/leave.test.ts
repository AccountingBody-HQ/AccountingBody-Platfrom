// The ONE rule for work that leaving would lose (MH3), as a table of named moments: what is lost against
// what the rule says. The rows are the moments the MH2 review found wrong, and their neighbours.
import { describe, it, expect } from 'vitest'
import { droppedLine, holdsWork, isRunning, leavesPage } from './leave'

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

  it('MH4: a pressed link asks only when it would take this page away', () => {
    const here = 'https://example.test/area/content-studio?tool=notes'
    const rows: [string, string, string, boolean, boolean][] = [
      ['another page of the admin area', 'https://example.test/area/articles', '', false, true],
      ['the same page with another tool', 'https://example.test/area/content-studio?tool=video', '', false, true],
      ['another site', 'https://example.org/', '_self', false, true],
      ['a new tab', 'https://example.test/area/articles', '_blank', false, false],
      ['a download', 'https://example.test/file.csv', '', true, false],
      ['a jump inside this page', here + '#top', '', false, false],
      ['this very address', here, '', false, false],
      ['a mail link', 'mailto:someone@example.test', '', false, false],
    ]
    for (const [name, href, target, download, asks] of rows) expect([name, leavesPage(href, target, download, here)]).toEqual([name, asks])
    expect(leavesPage('https://example.test/area/articles', '', false, here + '#x')).toBe(true)
  })

  it('MH4: after a change of choice the line says what happened, and only when a result was taken away', () => {
    expect(droppedLine(false, '')).toBe(null)
    expect(droppedLine(false, 'a paste, never checked')).toBe(null)
    expect(droppedLine(true, 'a checked paste')).toBe('kept')
    expect(droppedLine(true, '')).toBe('gone')
    expect(droppedLine(true, '  \n ')).toBe('gone')
    // The next keystroke of the same change finds no result any more: the line already shown stays.
    expect([droppedLine(false, 'x', 'kept'), droppedLine(false, '', 'gone'), droppedLine(true, '', 'kept')]).toEqual(['kept', 'gone', 'gone'])
  })
})
