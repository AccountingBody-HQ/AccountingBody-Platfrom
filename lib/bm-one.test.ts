// BM-1 (D699, D700): the production build ran out of memory on the build machine (SC-1, 20 Dec 2026):
// with the Sentry webpack wrapper Next.js compiles in the main build process, which kept its memory
// through the lint and type check. Two of Next.js's own build settings fix that without changing the
// output: the compile runs in a separate worker that exits first, and the compile caches are lighter.
// The build's lint and type check stay ON and still cover every file.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import nextConfig from '../next.config.mjs'

const source = readFileSync('next.config.mjs', 'utf8')

describe('BM-1: build memory settings', () => {
  it('turns on the separate build worker and the memory optimisations', () => {
    const c = nextConfig as { experimental?: Record<string, unknown> }
    expect(c.experimental?.webpackBuildWorker).toBe(true)
    expect(c.experimental?.webpackMemoryOptimizations).toBe(true)
    expect(c.experimental?.scrollRestoration).toBe(true)
  })

  it('keeps the build lint and type check on, over the normal tsconfig', () => {
    const c = nextConfig as { typescript?: unknown; eslint?: unknown }
    expect(c.typescript).toBeUndefined()
    expect(c.eslint).toBeUndefined()
    expect(source).not.toMatch(/ignoreBuildErrors|ignoreDuringBuilds|tsconfigPath/)
  })

  it('changes nothing else in the experimental block', () => {
    const block = source.slice(source.indexOf('  experimental: {'), source.indexOf('  },', source.indexOf('  experimental: {')) + 4)
    const settings = block.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//') && l !== 'experimental: {' && l !== '},')
    expect(settings).toEqual(['scrollRestoration: true,', 'webpackMemoryOptimizations: true,', 'webpackBuildWorker: true,'])
  })
})
