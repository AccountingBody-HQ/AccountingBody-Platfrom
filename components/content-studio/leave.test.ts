// The ONE rule for work that leaving would lose (MH3), as a table of named moments: what is lost against
// what the rule says. The rows are the moments the MH2 review found wrong, and their neighbours.
import { describe, it, expect } from 'vitest'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, leavesPage, madeHere } from './leave'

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
      ['a link that is not on the web', 'mailto:', '', false, false],
      ['a link that replaces the whole window', 'https://example.test/area/articles', '_top', false, true],
      ['a link that replaces the frame above', 'https://example.test/area/articles', '_parent', false, true],
      ['a named other window', 'https://example.test/area/articles', 'other', false, false],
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

  it('ML1: the line after a change of choice is worked out when the page is drawn, so it cannot outlive its truth', () => {
    expect([droppedNow(null, 'x'), droppedNow(null, '')]).toEqual([null, null])
    // The MH4 report, point 6: 'kept' was shown, then the owner emptied the paste box — the 'kept' sentence must go.
    expect([droppedNow('kept', 'a text'), droppedNow('kept', ''), droppedNow('kept', '  \n')]).toEqual(['kept', 'gone', 'gone'])
    expect([droppedNow('gone', ''), droppedNow('gone', 'typed afterwards')]).toEqual(['gone', 'kept'])
  })

  it('ML1: a result the AI made here is never thrown away silently — a press over it asks, and a change of choice keeps it, unpublishable', () => {
    const made = { door: 'generate' }, pasted = { door: 'copy' }
    expect([madeHere(made), madeHere(pasted), madeHere(null)]).toEqual([true, false, false])
    // Stale: made by the AI for OTHER choices than those now chosen. Putting the choices back makes it publishable again.
    expect([isStale(made, 'A', 'B'), isStale(made, 'A', 'A'), isStale(made, 'A', '')]).toEqual([true, false, true])
    // A checked paste is never stale: at a change of choice its result goes and its text stays in the box.
    expect([isStale(pasted, 'A', 'B'), isStale(null, 'A', 'B')]).toEqual([false, false])
  })
})
