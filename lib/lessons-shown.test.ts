// CS6: which lessons hold something for a visitor.
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { lessonsShown } from './lessons-shown'

type Rows = Record<string, Record<string, unknown>[]>
/** A client that answers `in` reads from rows, refuses more than a hundred ids at once and counts the reads. */
function client(rows: Rows, broken = '') {
  const reads: string[] = []
  const from = (table: string) => {
    let found = rows[table] ?? []
    const b = {
      select: () => b,
      in: (column: string, values: string[]) => { if (values.length > 100) throw new Error('too many ids'); found = found.filter(r => values.includes(String(r[column]))); return b },
      neq: (column: string, value: string) => { found = found.filter(r => r[column] === undefined || (r[column] !== null && r[column] !== value)); return b },
      then: (done: (v: unknown) => unknown) => { reads.push(table); return Promise.resolve(table === broken ? { data: null, error: { code: 'XX000' }, status: 500 } : { data: found, error: null, status: 200 }).then(done) },
    }
    return b
  }
  return { reads, supabase: { from } as unknown as SupabaseClient }
}
const problem = (table: string, status: number) => new Error(`${table} ${status}`)

describe('the lessons that hold something for a visitor', () => {
  it('a note that visitors can read, a film, a sound file or a quiz; not a draft, an archived note or nothing', async () => {
    const notes = ['published', 'lesson', 'draft', 'archived', 'lesson-draft'].map(status => ({ id: `n-${status}`, status }))
    const { supabase, reads } = client({ articles: notes, course_lesson_articles: notes.map(n => ({ lesson_id: `l-${n.status}`, article_id: n.id })) })
    const lessons = [...notes.map(n => ({ id: `l-${n.status}` })), { id: 'empty', video_url: '', audio_url: null }, { id: 'film', video_url: 'v' }, { id: 'sound', audio_url: 'a' }, { id: 'quiz', external_quiz_url: 'q' }]
    expect(Array.from(await lessonsShown(supabase, lessons, problem)).sort()).toEqual(['film', 'l-lesson', 'l-published', 'quiz', 'sound'])
    expect(reads).toEqual(['course_lesson_articles', 'articles'])
  })
  it('reads a long list in parts, and nothing at all when there is nothing to ask', async () => {
    const many = Array.from({ length: 250 }, (_, i) => i), long = client({ articles: many.map(i => ({ id: `n${i}`, status: 'published' })), course_lesson_articles: many.map(i => ({ lesson_id: `l${i}`, article_id: `n${i}` })) })
    expect((await lessonsShown(long.supabase, many.map(i => ({ id: `l${i}` })), problem)).size).toBe(250); expect(long.reads).toHaveLength(6)
    const none = client({}); expect((await lessonsShown(none.supabase, [{ id: 'film', video_url: 'v' }], problem)).size).toBe(1); expect(none.reads).toEqual([])
  })
  it.each(['course_lesson_articles', 'articles'])('a failed read of %s is thrown, never taken for an empty lesson', async (table) => {
    const { supabase } = client({ articles: [{ id: 'n', status: 'published' }], course_lesson_articles: [{ lesson_id: 'l', article_id: 'n' }] }, table)
    await expect(lessonsShown(supabase, [{ id: 'l' }], problem)).rejects.toThrow(`${table} 500`)
  })
})
