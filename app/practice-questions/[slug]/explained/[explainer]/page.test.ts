// The question explainer page (E4b-1, D401, D402): its home site follows its
// practice set's study note, an unknown or unpublished explainer is a 404,
// the hidden labels never hold the question or its answer, and the two
// buttons are always the same size.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('React', React)

const S = vi.hoisted(() => ({
  et: false,
  owner: 'accountingbody' as string | null,
  set: { id: 's1', title: 'Invented Provisions: Practice Questions', slug: 'invented-provisions-practice-questions', article_slug: 'invented-provisions' } as Record<string, unknown> | null,
  explainer: null as Record<string, unknown> | null,
  explainerReads: [] as unknown[][],
  questions: [] as Record<string, unknown>[],
  noteFails: false,
}))
const QUESTION_TEXT = 'Invented Quarry Ltd must restore its site in 10 years at a cost of £2,000,000. What is the provision a year later?'
const EXPLAINER = {
  id: 'e1', question_id: 'q2', set_id: 's1', slug: 'how-to-measure-a-restoration-provision',
  title: 'How to measure a restoration provision', summary: 'Why the provision is discounted and unwinds as a finance cost each year.',
  content: '<h2 class="ce-heading">What this question tests</h2>', published_at: null, updated_at: null,
}
const Q = (id: string, extra: Record<string, unknown> = {}) => ({
  id, set_id: 's1', question_order: 1, type: 'multiple-choice', question_text: 'x', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', correct_index: 0, ...extra,
})

vi.mock('@/lib/db', () => ({
  getPublicQuestionSetBySlug: async (slug: string) => (S.set && slug === S.set.slug ? S.set : null),
  getPublicQuestionsBySetId: async () => S.questions,
  getArticleBySlug: async () => {
    if (S.noteFails) throw new Error('invented')
    return { slug: 'invented-provisions', category: 'financial-accounting', title: 'Invented Provisions', canonical_owner: S.owner, show_on_sites: ['ab', 'et'] }
  },
}))
vi.mock('@/lib/explainer', async (orig) => ({
  ...(await orig<typeof import('@/lib/explainer')>()),
  getPublicExplainer: async (...args: unknown[]) => {
    S.explainerReads.push(args)
    return S.explainer
  },
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: S.et, name: S.et ? 'EthioTax' : 'Accounting Body', compactName: '' }) }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND') } }))

import Page, { generateMetadata } from './page'

const params = (explainer = EXPLAINER.slug, slug = 'invented-provisions-practice-questions') => ({ params: Promise.resolve({ slug, explainer }) })
const URL_PATH = '/practice-questions/invented-provisions-practice-questions/explained/how-to-measure-a-restoration-provision'

beforeEach(() => {
  S.et = false
  S.owner = 'accountingbody'
  S.set = { id: 's1', title: 'Invented Provisions: Practice Questions', slug: 'invented-provisions-practice-questions', article_slug: 'invented-provisions' }
  S.explainer = { ...EXPLAINER }
  S.explainerReads = []
  S.questions = [Q('q1'), Q('q2', { question_text: QUESTION_TEXT, option_c: '£1,289,217', correct_index: 2 })]
  S.noteFails = false
})

async function html(): Promise<string> {
  return renderToStaticMarkup(await Page(params()))
}

describe('the question explainer page', () => {
  it('shows the breadcrumb, heading, question with its marked answer and the explanation', async () => {
    const page = await html()
    expect(page).toContain('Question 2 explained')
    expect(page).toContain('Question explained')
    expect(page).toContain('<h1')
    expect(page).toContain('How to measure a restoration provision</h1>')
    expect(page).toContain('The question')
    expect(page).toContain('£1,289,217<span class="ml-2 text-sm font-semibold text-green-700">✓ correct answer</span>')
    expect(page.match(/✓ correct answer/g)).toHaveLength(1)
    expect(page).toContain('<div class="html-content max-w-none "><h2 class="ce-heading">What this question tests</h2></div>')
    expect(page).toContain('href="/practice-questions/invented-provisions-practice-questions"')
  })

  it('has two buttons of exactly the same size, whatever their text (D402)', async () => {
    const page = await html()
    const buttons = Array.from(page.matchAll(/<a class="([^"]*)" href="([^"]*)">(Try the practice questions|Read the study note)<\/a>/g))
    expect(buttons.map(b => b[3])).toEqual(['Try the practice questions', 'Read the study note'])
    const size = (cls: string) => cls.split(' ').filter(c => /^(sm:)?(w-|h-|px-|py-|text-sm$|rounded-|border$|justify-|inline-flex$|items-)/.test(c)).sort()
    expect(size(buttons[0][1])).toEqual(size(buttons[1][1]))
    for (const b of buttons) for (const c of ['w-full', 'sm:w-64', 'h-11', 'justify-center', 'border']) expect(b[1].split(' ')).toContain(c)
  })

  it('names its home in the canonical, og:url and labels: the study note\'s owner (D396, D401)', async () => {
    let meta = await generateMetadata(params())
    expect(meta).toEqual({
      title: 'How to measure a restoration provision | Accounting Body Practice Questions',
      description: EXPLAINER.summary,
      alternates: { canonical: `https://accountingbody.com${URL_PATH}` },
      openGraph: { url: `https://accountingbody.com${URL_PATH}` },
    })
    S.owner = 'ethiotax'
    S.et = true
    meta = await generateMetadata(params())
    expect(meta.title).toBe('How to measure a restoration provision | EthioTax Practice Questions')
    expect(meta.alternates).toEqual({ canonical: `https://ethiotax.com${URL_PATH}` })
    expect(await html()).toContain(`"url":"https://ethiotax.com${URL_PATH}"`)
    // A failed note read keeps accountingbody (D272) and hides the study note button.
    S.noteFails = true
    expect((await generateMetadata(params())).alternates).toEqual({ canonical: `https://accountingbody.com${URL_PATH}` })
    expect(await html()).not.toContain('Read the study note')
  })

  it('its hidden labels hold the title, summary and set only, never the question or its answer (D350 E)', async () => {
    const labels = Array.from((await html()).matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)).map(m => JSON.parse(m[1]))
    expect(labels.map(l => l['@type'])).toEqual(['LearningResource', 'BreadcrumbList'])
    const text = JSON.stringify(labels)
    expect(text).not.toContain('Invented Quarry')
    expect(text).not.toContain('1,289,217')
  })

  it('answers 404 for a bad address, an unknown set or explainer, or a question no longer in the set', async () => {
    for (const bad of ['Upper', 'two--hyphens', 'x'.repeat(101)]) {
      await expect(Page(params(bad))).rejects.toThrow('NEXT_NOT_FOUND')
      expect((await generateMetadata(params(bad))).title).toBe('Page Not Found')
    }
    expect(S.explainerReads).toEqual([])
    await expect(Page(params(EXPLAINER.slug, 'no-such-set'))).rejects.toThrow('NEXT_NOT_FOUND')
    S.explainer = null
    await expect(Page(params())).rejects.toThrow('NEXT_NOT_FOUND')
    S.explainer = { ...EXPLAINER }
    S.questions = [Q('q1')]
    await expect(Page(params())).rejects.toThrow('NEXT_NOT_FOUND')
    expect(S.explainerReads.every(a => a[0] === 's1')).toBe(true)
  })
})
