import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// DM-1 (D507, D509): the Dictionary is reachable from the main menu (Study ›
// Free Tools, desktop and phone, both sites share this list) and from the
// Study page, labelled "Dictionary".
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('DM-1: Dictionary in the Study menu and on the Study page', () => {
  it('the Free Tools group lists the calculators, then the Dictionary, and nothing else', () => {
    const nav = read('components/layout/Navigation.tsx')
    const start = nav.indexOf("title: 'Free Tools',")
    expect(start).toBeGreaterThan(0)
    const group = nav.slice(start, nav.indexOf('],', start))
    const links = Array.from(group.matchAll(/\{ label: '([^']+)',\s+href: '([^']+)'/g)).map(m => [m[1], m[2]])
    expect(links).toStrictEqual([['Accounting Calculators', '/calculators'], ['Dictionary', '/dictionary']])
    expect(group).toContain("description: 'Every study note, A to Z and by subject'")
    expect(group).toContain("description: 'Free calculators for students'")
    expect(nav).not.toContain('22 free calculators')
  })

  it('the Study page links to the Dictionary under the subject cards', () => {
    const page = read('app/study/page.tsx')
    expect(page).toContain('<Link href="/dictionary" className="font-semibold text-navy-700 hover:text-gold-600 transition-colors">Browse the Dictionary, A to Z →</Link>')
    expect(page.indexOf('Browse the Dictionary')).toBeGreaterThan(page.indexOf('{/* BROWSE BY SUBJECT */}'))
    expect(page.indexOf('Browse the Dictionary')).toBeLessThan(page.indexOf('{/* CTA */}'))
  })
})
