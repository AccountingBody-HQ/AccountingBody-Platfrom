import { describe, expect, it } from 'vitest'
import nextConfig from '../next.config.mjs'
import { LEGACY_WORDPRESS_PATTERNS, LEGACY_WORDPRESS_REDIRECTS } from './legacy-wordpress-redirects.mjs'
import { OLD_PRACTICE_SET_REDIRECTS } from './old-practice-set-redirects.mjs'

type Redirect = { source: string; destination: string; permanent?: boolean }

const rows = OLD_PRACTICE_SET_REDIRECTS as readonly Redirect[]
const SEGMENT = '[a-z0-9]+(?:-[a-z0-9]+)*'

// Search Console's five old practice-set addresses (4 Dec 2026): permanent
// redirects to today's page on the same topic.
describe('the old practice-set addresses', () => {
  it('holds exactly the five addresses Google reported, frozen, each once', () => {
    expect(rows.map(r => r.source)).toEqual([
      '/practice-questions/control-variances-investment-decisions-and-performance-frameworks',
      '/practice-questions/completing-the-audit-going-concern-subsequent-events-and-written-representations',
      '/practice-questions/coefficient-of-variation',
      '/practice-questions/cost-accounting-vs-management-accounting',
      '/practice-questions/cash-flow-vs-profit',
    ])
    expect(Object.isFrozen(OLD_PRACTICE_SET_REDIRECTS)).toBe(true)
  })

  it('sends each to a practice set or a study note, never to another old address or to itself', () => {
    const target = new RegExp(`^/(?:practice-questions/${SEGMENT}|study/${SEGMENT}/${SEGMENT})$`, 'u')
    const sources = new Set(rows.map(r => r.source))
    for (const r of rows) {
      expect(r.source).toMatch(new RegExp(`^/practice-questions/${SEGMENT}$`, 'u'))
      expect(r.destination).toMatch(target)
      expect(sources.has(r.destination)).toBe(false)
    }
  })

  it('is served by next.config.mjs as permanent redirects, after the course rules and before the old WordPress lists', async () => {
    const list = (await (nextConfig as { redirects: () => Promise<Redirect[]> }).redirects())
    const at = (source: string) => list.findIndex(r => r.source === source)
    for (const r of rows) {
      const i = at(r.source)
      expect(i).toBeGreaterThan(-1)
      expect(list[i]).toEqual({ source: r.source, destination: r.destination, permanent: true })
      expect(list.filter(x => x.source === r.source)).toHaveLength(1)
    }
    expect(at(rows[0].source)).toBeGreaterThan(at('/free-courses/test-3/:path*'))
    expect(at(rows[rows.length - 1].source)).toBeLessThan(at((LEGACY_WORDPRESS_REDIRECTS as readonly Redirect[])[0].source))
  })

  it('no other redirect rule can match these addresses first (L559: disjoint rules)', async () => {
    const list = (await (nextConfig as { redirects: () => Promise<Redirect[]> }).redirects())
    const others = list.filter(r => !rows.some(x => x.source === r.source))
    const patterns = [...(LEGACY_WORDPRESS_PATTERNS as readonly Redirect[])].map(p => p.source)
    for (const r of rows) {
      for (const o of others) {
        // Exact rules never equal a source; pattern rules must not start with /practice-questions.
        expect(o.source).not.toBe(r.source)
        if (o.source.includes(':')) expect(o.source.startsWith('/practice-questions')).toBe(false)
      }
    }
    expect(patterns.every(p => !p.startsWith('/practice-questions'))).toBe(true)
  })
})
