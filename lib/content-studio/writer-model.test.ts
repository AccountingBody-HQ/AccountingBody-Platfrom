import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as config from './config'
import { LESSON_MAX_TOKENS } from '@/lib/course-lessons/http'
import { DESIGN_STEP_MAX_TOKENS } from '@/lib/course-planner/http'
import { ASSESSMENT_MAX_TOKENS } from '@/lib/course-assessments/http'
import { DRAFT_MAX_OUTPUT_TOKENS } from '@/lib/scholarships-draft'

const files: string[] = []
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(p)
  }
}
for (const top of ['app', 'lib', 'components']) walk(join(process.cwd(), top))
const read = (f: string) => readFileSync(f, 'utf8')
const short = (f: string) => f.slice(process.cwd().length + 1)

describe('the writer\'s model is named in ONE place', () => {
  it('no file but the settings names a model of the provider, whole or inside a longer text', () => {
    expect(files.filter(f => /claude-(?:sonnet|opus|haiku|fable|mythos|[0-9])/i.test(read(f))).map(short)).toEqual(['lib/content-studio/config.ts'])
  })
  it('is the current writer, and every answer limit holds room for its thinking', () => {
    expect(config.STUDIO_MODEL).toBe('claude-sonnet-5-6')
    expect([LESSON_MAX_TOKENS, DESIGN_STEP_MAX_TOKENS, ASSESSMENT_MAX_TOKENS, DRAFT_MAX_OUTPUT_TOKENS, config.MAX_OUTPUT_TOKENS_SOCIAL]).toEqual([16000, 16000, 16000, 8000, 4000])
  })
})

describe('every request to the AI has a time limit and is never repeated by the package (a repeat could be paid twice)', () => {
  it('stands in three files, each with both settings', () => {
    const asking = files.filter(f => read(f).includes('new Anthropic('))
    expect(asking.map(short).sort()).toEqual(['lib/content-studio/ai.ts', 'lib/course-planner/research.ts', 'lib/scholarships-draft.ts'])
    for (const f of asking) expect([short(f), read(f).split('new Anthropic({ apiKey: key, timeout: AI_TIMEOUT_MS, maxRetries: 0 })').length - 1, read(f).split('new Anthropic(').length - 1]).toEqual([short(f), 1, 1])
  })
})

describe('an answer that ran out of its room may hold no word at all', () => {
  it('every file that asks through askAi looks at the stop reason before it uses the text', () => {
    const files = execFileSync('git', ['ls-files', 'lib', 'app'], { encoding: 'utf8' }).split('\n').filter(f => /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes('/fixtures/') && f !== 'lib/content-studio/ai.ts')
    const askers = files.filter(f => readFileSync(f, 'utf8').includes('askAi('))
    // D1c: 6 → 7, the News desk.
    expect(askers.length).toBe(7)
    for (const f of askers) {
      const text = readFileSync(f, 'utf8')
      // The Studio's requests all answer through `given`; every other file looks at the reason between the request and the first use of its text.
      const from = f === 'lib/content-studio/http.ts' ? text.indexOf('function given(') : text.indexOf('answer = await askAi(')
      expect([f, from > 0]).toEqual([f, true])
      const stop = text.indexOf("answer.stopReason === 'max_tokens'", from), use = text.indexOf('answer.text', from)
      expect([f, stop > 0, use > stop]).toEqual([f, true, true])
    }
  })
})
