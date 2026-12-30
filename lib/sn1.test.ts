// sn1: Sentry starts in the visitor's browser again. Next 16 builds with Turbopack, which puts instrumentation-client.ts into
// every page by its NAME; under the old name nothing started Sentry there, and no test saw it, because the build still ended well.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe("Sentry's start in the browser", () => {
  it('stands in the one file that the builder reads by its name, at the root, and nowhere under the old name', () => {
    expect(existsSync('instrumentation-client.ts')).toBe(true)
    expect(readdirSync('.').filter(n => /^sentry\.client\.config\./.test(n) || /^instrumentation-client\.(?!ts$)/.test(n))).toEqual([])
    expect(existsSync('src')).toBe(false)
  })
  it('starts Sentry once, with the browser filters, and hands over no hook that would send more timings than before', () => {
    const text = readFileSync('instrumentation-client.ts', 'utf8')
    expect(text.match(/Sentry\.init\(/g)).toHaveLength(1)
    for (const word of ['dsn: process.env.NEXT_PUBLIC_SENTRY_DSN', 'beforeSend: limitEvents(filterBrowserEvent, 10)', 'beforeBreadcrumb: filterBrowserBreadcrumb', 'beforeSendTransaction: filterBrowserTransaction', 'beforeSendSpan: filterBrowserSpan']) expect(text).toContain(word)
    expect(text).not.toMatch(/export\s/)
    expect(text.replace(/^\/\/.*$/gm, '')).not.toContain('captureRouterTransitionStart')
  })
  it('the build is not told to use the old builder, under which the name would not matter', () => {
    const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts
    expect(scripts.build).not.toMatch(/--webpack/)
  })
})
