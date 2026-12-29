// DY1 (29 Dec 2026): no page of the site asks at build time which addresses it has.
// Every page is drawn when it is asked for, because the root layout reads the request (which of the two sites it is). Next.js
// learns that of a page with a [name] in its address only by drawing one of the addresses the page lists at build time. When
// that list is empty, because the database could not be read during a build, Next.js takes the page for a fixed one, and every
// address of it answers 500 ("DYNAMIC_SERVER_USAGE") until the next release: every study note, every course, every lesson.
// Without a list the page is known to be drawn on request, whatever the database did during the build.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []))

describe('every page is drawn when it is asked for', () => {
  it('no page, layout or route lists its addresses at build time', () => {
    const all = files('app')
    expect(all.length).toBeGreaterThan(200)
    expect(all.filter(f => /\bgenerateStaticParams\b/.test(readFileSync(f, 'utf8')))).toEqual([])
  })
  it('none is made a fixed page by a word of its own (the short address of our WhatsApp is a fixed forward, no page)', () => {
    expect(files('app').filter(f => f !== join('app', 'wa', 'route.ts') && /export const (?:dynamic\s*=\s*['"](?:force-static|error)['"]|dynamicParams\s*=\s*false)/.test(readFileSync(f, 'utf8')))).toEqual([])
  })
  it('the root layout still reads the request, which is why', () => {
    expect(readFileSync('app/layout.tsx', 'utf8')).toMatch(/await headers\(\)/)
  })
})
