// LE-1 (D566): loose ends after the H-batch — the Content Studio module help names an added qualification's market;
// one rule for an added qualification's address; admin Settings says when the built-in list stands in; one retry
// inside the subjects and note-count reads; balanced pill rows past ten; unique keys for repeated names.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { WORDING } from '@/lib/content-studio/wording'
import { isAddedQualification } from '@/lib/content-studio/qualification-levels'
import { BUILT_IN_SUBJECTS, hasOwnWritingRules, isAddedQualificationSlug, type Subject } from '@/lib/subjects-rules'
import { SUBJECTS_WORDING } from '@/lib/subjects-wording'
import { pillColumns } from '@/components/home/HomeQualifications'
import { QualificationNames } from '@/components/study/QualificationNames'
import { withOneRetry } from '@/lib/read-retry'

;(globalThis as unknown as { React: typeof React }).React = React

describe('wording', () => {
  it('the Content Studio module help says an added qualification follows its own market', () => {
    expect(WORDING.moduleHelp).toBe('For ETICPA levels: the module the note belongs to. ETICPA notes follow Ethiopian rules; a qualification added in Admin › Subjects follows its own market (US CPA: US GAAP); all others follow UK and IFRS rules.')
  })
  it('admin Settings has the fallback note, shown only when the list was not read', () => {
    expect(SUBJECTS_WORDING.listFallbackNote).toBe('Showing the built-in list: the Subjects table could not be read just now. Reload the page to try again.')
    // The settings page (found through git, never named): reads the list with its source and shows the note only then.
    const f = execFileSync('git', ['ls-files', '--', ':(glob)app/*/settings/page.tsx'], { encoding: 'utf8' }).split('\n').filter(Boolean)
    expect(f).toHaveLength(1)
    const src = readFileSync(f[0], 'utf8')
    expect(src).toContain('const { subjects, fromTable } = await readSubjectsWithSource()')
    expect(src).toMatch(/\{!fromTable && <p role="status"[^>]*>\{SUBJECTS_WORDING\.listFallbackNote\}<\/p>\}/)
  })
})

describe('one rule for an added qualification', () => {
  const row = (slug: string): Subject => ({ ...BUILT_IN_SUBJECTS.find(s => s.slug === 'acca')!, slug, name: slug.toUpperCase() })
  it('built-in rows, ETICPA addresses and the reserved word are never added qualifications', () => {
    for (const s of BUILT_IN_SUBJECTS) expect(isAddedQualificationSlug(s.slug)).toBe(false)
    for (const s of ['eticpa', 'eticpa-cpa', 'eticpa-atq', 'eticpa-x', 'qualification']) expect(isAddedQualificationSlug(s)).toBe(false)
    for (const s of ['us-cpa', 'cpa-canada', 'cfa', 'cima-x']) expect(isAddedQualificationSlug(s)).toBe(true)
  })
  it('the admin form and the Content Studio agree for every address', () => {
    const slugs = [...BUILT_IN_SUBJECTS.map(s => s.slug), 'eticpa-cpa', 'eticpa-atq', 'qualification', 'us-cpa', 'cfa', 'a', 'x-1']
    for (const slug of slugs) expect(isAddedQualification(slug, [row(slug)])).toBe(hasOwnWritingRules('exam-body', slug))
    expect(hasOwnWritingRules('subject', 'taxation')).toBe(true)
  })
})

describe('pills and names', () => {
  it('rows of at most five, balanced; up to ten unchanged', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16].map(pillColumns)).toEqual([
      'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5', 'grid-cols-3', 'grid-cols-4', 'grid-cols-4', 'grid-cols-5', 'grid-cols-5',
      'grid-cols-4', 'grid-cols-4', 'grid-cols-5', 'grid-cols-5', 'grid-cols-4'])
  })
  it('repeated names render with no key warning', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(renderToStaticMarkup(<QualificationNames names={['ACCA', 'ACCA', 'CIMA']} />)).toBe('<span translate="no">ACCA</span>, <span translate="no">ACCA</span> and <span translate="no">CIMA</span>')
    expect(spy.mock.calls.some(c => String(c[0]).includes('same key'))).toBe(false)
    spy.mockRestore()
  })
})

describe('withOneRetry', () => {
  let calls = 0
  beforeEach(() => { calls = 0 })
  it('a read that works is made once', async () => {
    expect(await withOneRetry(async () => { calls++; return 7 }, 1)).toBe(7)
    expect(calls).toBe(1)
  })
  it('a read that fails once is tried once more and its value used', async () => {
    expect(await withOneRetry(async () => { calls++; if (calls === 1) throw new Error('slow'); return 7 }, 1)).toBe(7)
    expect(calls).toBe(2)
  })
  it('a read that fails twice throws the second problem (the caller falls back and reports)', async () => {
    await expect(withOneRetry(async () => { calls++; throw new Error(`fail ${calls}`) }, 1)).rejects.toThrow('fail 2')
    expect(calls).toBe(2)
  })
  it('the two reads use it inside their cached reads, and Settings reads the list with its source', () => {
    expect(readFileSync('lib/subjects.ts', 'utf8')).toContain('unstable_cache(() => withOneRetry(fetchSubjects), SUBJECTS_KEY')
    expect(readFileSync('lib/db.ts', 'utf8')).toContain('unstable_cache((examBody: string) => withOneRetry(() => fetchExamBodyCount(examBody)), [\'getExamBodyCounts\']')
  })
})
