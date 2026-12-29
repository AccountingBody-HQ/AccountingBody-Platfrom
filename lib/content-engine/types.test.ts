import { describe, expect, it } from 'vitest'
import {
  BLOCK_TYPES,
  BLUEPRINT_IDS,
  CHECK_ORDER,
  CONTENT_TYPES,
  DIFFICULTIES,
  JURISDICTIONS,
  LEVEL_IDS,
  SUBJECT_KEYS,
} from './types'

const unique = (list: readonly string[]) => new Set(list).size === list.length

describe('engine value lists', () => {
  it('has the 22 content types (the two films are the last, C6 and D2; the podcast episode stands before them, C4; the news analysis and the news brief stand before it, D1a; the lesson script is the 14th, MV-1; the course design and the course lesson are the 15th and 16th, A2; the course assessment is the 17th, B3b)', () => {
    expect(CONTENT_TYPES).toHaveLength(22)
    expect(CONTENT_TYPES.slice(14)).toEqual(['course-design', 'course-lesson', 'course-assessment', 'news-analysis', 'news-brief', 'podcast-episode', 'documentary-script', 'news-film-script'])
    expect(CONTENT_TYPES[13]).toBe('lesson-script')
    expect(unique(CONTENT_TYPES)).toBe(true)
  })

  it('has the 16 blueprints', () => {
    expect(BLUEPRINT_IDS).toEqual([
      'article', 'study-note', 'exam-technique-guide', 'practice-question-set',
      'question-explainer', 'subject-overview', 'topic-guide', 'lesson-script', 'course-design', 'course-lesson', 'course-assessment', 'news-analysis', 'news-brief', 'podcast-episode', 'documentary-script', 'news-film-script',
    ])
  })

  it('has the 13 block types', () => {
    expect(BLOCK_TYPES).toHaveLength(13)
    expect(unique(BLOCK_TYPES)).toBe(true)
  })

  // QF-4c: 'qualification' (a qualification added in the admin Subjects list) and the us-gaap / local-gaap jurisdictions.
  it('has the 7 levels, 11 subject keys, 4 jurisdictions and 3 difficulties', () => {
    expect(LEVEL_IDS).toEqual(['acca', 'cima', 'icaew', 'aat', 'eticpa-cpa', 'eticpa-atq', 'qualification'])
    expect(SUBJECT_KEYS).toHaveLength(11)
    expect(SUBJECT_KEYS[SUBJECT_KEYS.length - 1]).toBe('general')
    expect(JURISDICTIONS).toEqual(['uk-ifrs', 'ethiopia', 'us-gaap', 'local-gaap'])
    expect(DIFFICULTIES).toEqual(['beginner', 'intermediate', 'advanced'])
  })

  it('lists every check id once, with the parse checks before the content checks', () => {
    expect(unique(CHECK_ORDER)).toBe(true)
    expect(CHECK_ORDER.indexOf('parse.json')).toBeLessThan(CHECK_ORDER.indexOf('envelope.engine'))
    expect(CHECK_ORDER.indexOf('style.forbidden')).toBeLessThan(CHECK_ORDER.indexOf('q.count'))
    expect(CHECK_ORDER).toHaveLength(63)
    expect(CHECK_ORDER.slice(36).every(c => c.startsWith('design.') || c.startsWith('lesson.') || c.startsWith('news.'))).toBe(true)
    expect(CHECK_ORDER.slice(30, 36)).toEqual(['script.scenes', 'script.cues', 'script.screen', 'script.narration', 'script.audio', 'script.upload'])
  })
})
