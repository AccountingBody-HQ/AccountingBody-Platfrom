import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { placeText } from './place-text'

describe('the place filter', () => {
  it('a typed sign means itself; a place stays as it is', () => {
    expect([placeText(' Addis Ababa '), placeText('Stoke-on-Trent'), placeText("St. John's"), placeText('100%'), placeText('a_b'), placeText('a\\b'), placeText('New * York'), placeText(' ** ')])
      .toEqual(['Addis Ababa', 'Stoke-on-Trent', "St. John's", '100\\%', 'a\\_b', 'a\\\\b', 'New York', ''])
  })
  it('every road to the job list uses it', () => {
    const code = readFileSync('lib/jobs.ts', 'utf8')
    expect(code.match(/ilike\('location_text', `%\$\{placeText\(/g)).toHaveLength(2)
    expect(code).toContain("p_location: placeText(location ?? '') || null")
    expect(code).not.toMatch(/ilike\('location_text', `%\$\{(?!placeText)/)
  })
})
