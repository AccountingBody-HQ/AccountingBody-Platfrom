// D417: the upgrade screen's shortening request sends the same choices, the
// note's version and the first answer, as the server reads them.
import { describe, expect, it } from 'vitest'
import { upgradeBodies } from './upgrade-view'

describe('the upgrade bodies', () => {
  it('builds the generate and shorten bodies the server reads', () => {
    const c = { noteId: 'AB-ART-00042', level: 'acca' as const }
    expect(upgradeBodies.generate(c, 'abcdef0123456789')).toEqual({ kind: 'upgrade', ...c, version: 'abcdef0123456789' })
    expect(upgradeBodies.shorten(c, 'abcdef0123456789', 'FIRST')).toEqual({ kind: 'upgrade-shorten', ...c, version: 'abcdef0123456789', previous: 'FIRST' })
  })
})
