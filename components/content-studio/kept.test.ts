import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { withKept, withoutKept, keptKeyOf } from './kept'

const read = (file: string) => readFileSync(join(process.cwd(), 'components/content-studio', file), 'utf8')
/** Both stand in the text, the first before the second. */
const before = (text: string, a: string, b: string) => text.includes(a) && text.includes(b) && text.indexOf(a) < text.indexOf(b)

describe('what was paid for and is not checked yet', () => {
  it('stands under the choices it was made from: another choice neither takes it nor removes it', () => {
    const one = withKept({}, 'a', ['1'])
    const two = withKept(one, 'b', ['2'])
    expect([one, two, withKept(two, 'a', ['1', '3'])]).toEqual([{ a: ['1'] }, { a: ['1'], b: ['2'] }, { a: ['1', '3'], b: ['2'] }])
    expect(withoutKept(two, 'a')).toEqual({ b: ['2'] })
    expect(withoutKept(two, 'c')).toBe(two)
  })
  it('is never written to the device', () => {
    expect(read('kept.ts')).not.toMatch(/localStorage|sessionStorage|indexedDB|cookie/i)
  })
  // FINDINGS NZZZZZZZP (B) and (D)
  it('every maker keeps the AI\'s answer before its check, uses it instead of a new request, and drops it when it was checked', () => {
    for (const file of ['NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx']) {
      const text = read(file)
      const make = text.slice(text.indexOf('const onGenerate = async'), text.indexOf('\n  const state = '))
      expect([file, make.includes('let raw = paid.of(keptKey)'), before(make, 'if (raw === undefined) {', '/generate`')]).toEqual([file, true, true])
      expect([file, before(make, 'paid.put(keptKey, raw)', 'await runCheck(')]).toEqual([file, true])
      expect([file, make.includes('setMessage(lost)'), make.includes('lost = WORDING.checkNotMade')]).toEqual([file, true, true])
      expect([file, text.includes("if (from.door === 'generate') paid.drop(keptKey)"), text.includes("if (next === 'drop') paid.drop(keptKey)")]).toEqual([file, true, true])
      expect([file, text.includes('busy === null && paid.of(keptKey) !== undefined && ')]).toEqual([file, true])
    }
    for (const file of ['NotesMaker.tsx', 'UpgradeMaker.tsx']) {
      const text = read(file)
      expect([file, before(text, 'paid.put(keptKey, shorter)', 'answer: shorter })')]).toEqual([file, true])
      expect([file, text.includes("lost = WORDING.shortenFailed\n        setBusy('shortening')")]).toEqual([file, true])
    }
    // An upgrade belongs to one version of its note.
    expect(read('UpgradeMaker.tsx')).toContain("const keptKey = `${choiceNow}|${prompt?.version ?? ''}`")
  })
})

describe('MW7: a kept answer found by what it is', () => {
  it('gives the key of the first one that fits, or none', () => {
    const all = { 'a|1': ['x'], 'a|2': ['x', 'y'], 'b|1': ['x', 'y'] }
    expect(keptKeyOf(all, (key, v) => key.startsWith('a|') && v.length === 2)).toBe('a|2')
    expect(keptKeyOf(all, () => false)).toBeUndefined()
  })
})
