// What the public pages say of who stands behind our texts (the owner confirmed it on 28 December 2026): "written or reviewed by a
// qualified accountant", in these words and no stronger ones. The books of AB Press are locked and are not read here.
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const STRONGER = /\b(?:written|written and reviewed|created|prepared|(?<!written or )reviewed)\s+by\s+(?:a\s+|our\s+)?(?:qualified|chartered|professional)\s+accountants?\b/i
it('no page says more than that a qualified accountant wrote or reviewed a text', () => {
  const files = execSync('git ls-files app components lib', { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith('components/book/'))
  expect(files.length).toBeGreaterThan(500)
  expect(files.flatMap(f => (STRONGER.test(readFileSync(f, 'utf8')) ? [f] : []))).toEqual([])
  expect(['written by qualified accountants', 'Written and reviewed by a qualified accountant', 'written or reviewed by qualified accountants', 'reviewed by a qualified accountant'].map(s => STRONGER.test(s))).toEqual([true, true, false, true])
})
