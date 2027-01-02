// CA1: what the search page says of what it found, and the address it leaves behind.
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { foundWords } from '@/app/search/SearchClient'

describe('the search page tells what it found', () => {
  it('results, jobs, both, neither', () => {
    expect([foundWords(1, 0, 'vat'), foundWords(12, 1, ' vat '), foundWords(0, 1204, 'tax'), foundWords(0, 0, 'zzz'), foundWords(0, 0, 'zzz', 'course'), foundWords(7, 3, 'audit', 'jobs')]).toEqual(['1 result for “vat”.', '12 results and 1 matching job for “vat”.', '1,204 matching jobs for “tax”.', 'No results for “zzz”.', 'No courses for “zzz”.', '3 matching jobs for “audit”.'])
  })
  const s = readFileSync(join(process.cwd(), 'app/search/SearchClient.tsx'), 'utf8')
  it('the sentence is heard, and an emptied box empties the address', () => {
    expect(s).toMatch(/<p role="status" className="sr-only">\{searched && !loading && !problem \? foundWords\(/)
    expect(s).toMatch(/query\.trim\(\) === '' && new URLSearchParams\(window\.location\.search\)\.has\('q'\)\) router\.replace\('\/search'/)
  })
  it('a kind chosen for an earlier search is forgotten with its words, and never blamed when nothing at all was found', () => { expect(s).toContain("setActiveType(now => (query.trim() === '' ? 'all' : now))"); expect(s.split("none ? 'all' : activeType")).toHaveLength(3) })
  it('numbers are written the British way on every device', () => { expect(s).not.toContain('toLocaleString()') })
})
