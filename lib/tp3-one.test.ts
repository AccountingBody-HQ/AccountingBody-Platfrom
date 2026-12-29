// TP-3 (D602, D603, D621, D622): the public exam-paper pages — /study/<q>/papers/<short>,
// the qualification pathway's paper links, and the sitemap entries.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// vitest compiles pages with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({
  papers: [] as unknown[],
  items: { notes: [] as unknown[], sets: [] as unknown[] },
  subject: null as unknown,
  papersFail: false,
  unread: false,
}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('@/lib/subjects', async (orig) => ({ ...(await orig<typeof import('@/lib/subjects')>()), mustKnowSubjects: async () => { if (H.unread) throw new Error('the subjects list could not be read') } }))
vi.mock('@/lib/study-subjects', () => ({ findSubject: async () => H.subject }))
vi.mock('@/lib/papers', async (orig) => {
  const real = await orig<typeof import('@/lib/papers')>()
  return {
    ...real,
    getShownPapers: async () => { if (H.papersFail) throw new Error('read failed'); return H.papers },
    getPaperItems: async () => H.items,
  }
})

import { toPublicPaper, notesByTopic, paperHref, type PublicPaper, type PaperNote } from '@/lib/papers'
import { PAPERS_WORDING as W } from '@/lib/papers-wording'
import { QualificationHome } from '@/components/study/QualificationHome'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'
import { studyStyle } from '@/lib/study-styles'
import { TOPIC_LIMITS, cleanTopicList, type Paper } from '@/lib/topics-rules'

const NAMES = new Map([['conceptual-framework', 'Conceptual framework'], ['leases', 'Leases'], ['inventory', 'Inventory']])
const RAW: Paper = {
  slug: 'acca-fr', qualificationSlug: 'acca', code: 'FR', name: 'Financial Reporting', stage: 'Applied Skills',
  sortOrder: 5, shown: true, topics: ['conceptual-framework', 'gone-topic', 'leases', 'inventory'],
} as Paper
const FR = toPublicPaper(RAW, NAMES) as PublicPaper
const note = (slug: string, title: string, topics: string[]): PaperNote => ({ slug, title, category: 'acca', topics })

let PaperPage: typeof import('@/app/study/[category]/papers/[paper]/page').default
let generateMetadata: typeof import('@/app/study/[category]/papers/[paper]/page').generateMetadata
beforeAll(async () => {
  const m = await import('@/app/study/[category]/papers/[paper]/page')
  PaperPage = m.default; generateMetadata = m.generateMetadata
})
beforeEach(() => {
  H.papers = [FR]; H.papersFail = false
  H.subject = BUILT_IN_SUBJECTS.find(s => s.slug === 'acca')
  H.items = {
    notes: [note('n-lease', 'Lessee accounting', ['leases']), note('n-cf', 'Comparability', ['conceptual-framework', 'leases']), note('n-inv', 'FIFO', ['inventory'])],
    sets: [{ slug: 's-1', title: 'Leases — Practice Questions', topics: ['leases'] }],
  }
})
const render = async (category: string, paper: string) =>
  renderToStaticMarkup(await PaperPage({ params: Promise.resolve({ category, paper }) }) as ReactElement)

describe('TP-3 paper rules', () => {
  it('a shown paper keeps its topics in order, drops unknown topics, and gets its short address', () => {
    expect(FR.short).toBe('fr')
    expect(FR.topics.map(t => t.slug)).toEqual(['conceptual-framework', 'leases', 'inventory'])
    expect(paperHref(FR)).toBe('/study/acca/papers/fr')
  })
  it('a hidden paper, or one not prefixed by its qualification, is never public', () => {
    expect(toPublicPaper({ ...RAW, shown: false }, NAMES)).toBeNull()
    expect(toPublicPaper({ ...RAW, slug: 'fr' }, NAMES)).toBeNull()
    expect(toPublicPaper({ ...RAW, slug: 'acca-' }, NAMES)).toBeNull()
  })
  it('each note is listed once, under the first of its topics the paper has; empty topics dropped; A–Z', () => {
    const groups = notesByTopic(FR, [...(H.items.notes as PaperNote[]), note('n-cf', 'Comparability', ['conceptual-framework']), note('n-x', 'Other', ['tax'])])
    expect(groups.map(g => g.slug)).toEqual(['conceptual-framework', 'leases', 'inventory'])
    expect(groups[0].notes.map(n => n.slug)).toEqual(['n-cf'])
    expect(groups[1].notes.map(n => n.slug)).toEqual(['n-lease'])
    expect(notesByTopic(FR, [note('a', 'B', ['leases']), note('b', 'A', ['leases'])])[0].notes.map(n => n.title)).toEqual(['A', 'B'])
  })
})

describe('TP-3 paper page', () => {
  it('shows the approved wording (D622), topics, notes and practice sets', async () => {
    const html = await render('acca', 'fr')
    expect(html).toContain('ACCA · Exam paper')
    expect(html).toContain('FR Financial Reporting')
    expect(html).toContain('Free study notes and practice questions for this ACCA paper (Applied Skills), grouped by the topics its syllabus covers.')
    expect(html).toContain('3 study notes')
    expect(html).toContain('1 practice set')
    expect(html).toContain('Free, no sign-up')
    expect(html).toContain('Topics in this paper')
    expect(html).toContain('Jump to a topic to see its notes.')
    expect(html).toContain('Exam-standard questions on the topics of this paper, every answer explained.')
    expect(html).toContain('href="/practice-questions/s-1"')
    expect(html).toContain('All ACCA papers')
    expect(html).toContain('href="/mock-exams?qualification=acca"')
    expect(html).toContain('id="topic-leases"')
  })
  it('answers 404 for an unknown paper, a hidden qualification or a subject that is not an exam body', async () => {
    await expect(render('acca', 'zz')).rejects.toThrow('NOT_FOUND')
    H.subject = { ...(H.subject as object), shown: false }
    await expect(render('acca', 'fr')).rejects.toThrow('NOT_FOUND')
    H.subject = { ...(H.subject as object), shown: true, kind: 'subject' }
    await expect(render('acca', 'fr')).rejects.toThrow('NOT_FOUND')
    // C4: while the list of subjects cannot be read, an added qualification is not "not found".
    H.unread = true
    try { await expect(render('added', 'fr')).rejects.toThrow('the subjects list could not be read') } finally { H.unread = false }
  })
  it('the page canonical is the Accounting Body address', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ category: 'acca', paper: 'fr' }) })
    expect(JSON.stringify(meta)).toContain('/study/acca/papers/fr')
  })
})

describe('TP-3 qualification pathway', () => {
  it("lists each stage's shown papers as links with a count", () => {
    const row = BUILT_IN_SUBJECTS.find(s => s.slug === 'acca')!
    const html = renderToStaticMarkup(React.createElement(QualificationHome, { row, style: studyStyle('acca', row.colour), hasNotes: true, papers: [FR] }))
    expect(html).toContain('href="/study/acca/papers/fr"')
    expect(html).toContain('Financial Reporting')
    expect(html).toContain(W.pathwayPapers(1))
  })
  it('without papers the pathway shows as before (no paper links)', () => {
    const row = BUILT_IN_SUBJECTS.find(s => s.slug === 'acca')!
    const html = renderToStaticMarkup(React.createElement(QualificationHome, { row, style: studyStyle('acca', row.colour), hasNotes: true }))
    expect(html).not.toContain('/papers/')
  })
})

describe('TP-3 wiring', () => {
  it('the sitemap lists shown papers of listed qualifications, and a failed read never breaks it', () => {
    const src = readFileSync('app/sitemaps/pages.xml/route.ts', 'utf8')
    expect(src).toContain("import { getShownPapers, paperHref } from '@/lib/papers'")
    expect(src).toContain('const papers = await getShownPapers().catch(() => null)')
    expect(src).toContain('const paperPages = (papers ?? [])')
    // C4: a file that lacks a list is given and not kept.
    expect(src).toContain('const whole = subjectsRead && papers !== null && scholarshipsRead && newsRead && podcastRead')
    expect(src).toContain("whole ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'no-store'")
    expect(src).toContain('listedBodies.has(p.qualificationSlug)')
  })
  it('the paper reads are cached, tagged topics, and the item reads also articles + question-sets', () => {
    const src = readFileSync('lib/papers.ts', 'utf8')
    expect(src).toContain("tags: ['topics'] }")
    expect(src).toContain("tags: ['topics', 'articles', 'question-sets'] }")
    expect(src).toContain(".contains('show_on_sites', ['ab'])")
    expect(src).toContain(".eq('status', 'published')")
  })
})

// Migration 0049 (D621, D622): the US GAAP topic for the three US notes. Data only; run once by the database step.
const M49 = readFileSync('migrations/0049_us_gaap_topic.sql', 'utf8')
const README49 = readFileSync('migrations/README.md', 'utf8')
const partB49 = (t: string) => { const l = t.split('\n'); const s = l.findIndex(x => /^BEGIN;/.test(x)); const e = l.findIndex((x, i) => i > s && /^COMMIT;/.test(x)); return l.slice(s, e + 1).join('\n') + '\n' }

describe('migration 0049 (US GAAP topic)', () => {
  it('is NOT APPLIED when committed and has one README row', () => {
    expect(M49).toContain('NOT APPLIED when this file was committed')
    expect(README49.split('\n').filter(l => l.startsWith('| `0049_us_gaap_topic.sql` |'))).toHaveLength(1)
  })
  it('adds one topic, retags only the three named notes and the hidden FAR paper; no schema, rights, delete or updated_at', () => {
    const b = partB49(M49)
    expect(b).not.toMatch(/ALTER TABLE|DROP |DELETE FROM|TRUNCATE|GRANT |REVOKE |CREATE POLICY|CREATE TRIGGER|updated_at|SET shown/)
    expect(b.match(/^INSERT INTO public\.study_topics /gm)).toHaveLength(1)
    expect(b.match(/^UPDATE public\.[a-z_]+ /gm)).toEqual(['UPDATE public.articles ', 'UPDATE public.qualification_papers '])
    expect(b).toContain("WHERE slug = 'us-cpa-far' AND NOT shown;")
    expect(b).toContain("SELECT 'b|topic|us-gaap-financial-reporting|notes|3|far|1';")
    expect(cleanTopicList(['us-gaap-financial-reporting'], TOPIC_LIMITS.noteTopics)).toEqual(['us-gaap-financial-reporting'])
    expect(createHash('sha256').update(b).digest('hex')).toHaveLength(64)
  })
})
