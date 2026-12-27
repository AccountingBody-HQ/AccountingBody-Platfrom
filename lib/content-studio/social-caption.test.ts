import { describe, expect, it } from 'vitest'
import { captionOf } from './social-caption'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import * as config from './config'
import { LESSON_MAX_TOKENS } from '@/lib/course-lessons/http'
import { DESIGN_STEP_MAX_TOKENS } from '@/lib/course-planner/http'
import { ASSESSMENT_MAX_TOKENS } from '@/lib/course-assessments/http'
import { DRAFT_MAX_OUTPUT_TOKENS } from '@/lib/scholarships-draft'

describe('captionOf: the text of a social post, read from the AI\'s answer', () => {
  it('reads the text when a thinking block comes first (the current models think before they write)', () => {
    expect(captionOf([{ type: 'thinking' }, { type: 'text', text: '  A post.  ' }])).toBe('A post.')
    // Words of a block that is not text are never part of the post.
    expect(captionOf([{ type: 'thinking', text: 'private reasoning' }, { type: 'text', text: 'A post.' }])).toBe('A post.')
  })
  it('joins the text blocks in order and ignores every other block', () => {
    expect(captionOf([{ type: 'text', text: 'One. ' }, { type: 'tool_use' }, { type: 'text', text: 'Two.' }])).toBe('One. Two.')
  })
  it('refuses an answer with no text, as before', () => {
    for (const content of [[], [{ type: 'thinking' }], [{ type: 'text', text: '   ' }], [{ type: 'text' }]]) expect(() => captionOf(content)).toThrow('Unexpected response type')
  })
})

describe('the writer\'s model is named in ONE place', () => {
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
  it('no file but the settings names a model of the provider', () => {
    const naming = files.filter(f => /['"`]claude-[a-z0-9-]+['"`]/.test(readFileSync(f, 'utf8'))).map(f => f.slice(process.cwd().length + 1))
    expect(naming).toEqual(['lib/content-studio/config.ts'])
  })
  it('the social-post maker asks the writer of the settings, with the settings\' limit, and reads the answer through captionOf', () => {
    const route = files.filter(f => f.endsWith(join('studio', 'post-social', 'route.ts')))
    expect(route).toHaveLength(1)
    const text = readFileSync(route[0], 'utf8')
    const count = (part: string) => text.split(part).length - 1
    expect([count('model: STUDIO_MODEL,'), count('max_tokens: MAX_OUTPUT_TOKENS_SOCIAL,'), count('return captionOf(message.content)'), count('max_tokens:'), count('message.content')]).toEqual([2, 2, 2, 2, 2])
  })
  it('is the current writer, and every answer limit holds room for its thinking', () => {
    expect(config.STUDIO_MODEL).toBe('claude-sonnet-5-6')
    expect([LESSON_MAX_TOKENS, DESIGN_STEP_MAX_TOKENS, ASSESSMENT_MAX_TOKENS, DRAFT_MAX_OUTPUT_TOKENS, config.MAX_OUTPUT_TOKENS_SOCIAL]).toEqual([16000, 16000, 16000, 8000, 4000])
  })
})
