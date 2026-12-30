// The podcast's public addresses (release C4): the feed, the list and an episode, on both sites, with episodes, without, and
// when they cannot be read.
import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Episode } from './public'

const S = vi.hoisted(() => ({ et: false, ok: true, ever: false as boolean | null, list: [] as unknown[] }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: S.et, name: 'Accounting Body' }) }))
vi.mock('./public', async (orig) => ({ ...(await orig<typeof import('./public')>()), fetchEver: async () => { if (S.ever === null) throw new Error('x'); return S.ever }, readEpisodes: async () => ({ list: S.ok ? S.list : [], ok: S.ok }), readEpisode: async (slug: string) => { const e = (S.list as Episode[]).find(x => x.slug === slug); return { episode: S.ok && e ? { ...e, transcript: 'Host: Hello.\nGuest: Good morning.' } : null, ok: S.ok } } }))

import { GET } from '@/app/podcast/feed.xml/route'
import PodcastPage, { generateMetadata as hubMeta } from '@/app/podcast/page'
import EpisodePage, { generateMetadata } from '@/app/podcast/[slug]/page'
import { MEDIA_URL } from './store'
import { PODCAST_WORDING as W } from './wording'

vi.stubGlobal('React', React)
const ONE: Episode = { id: '1', slug: 'accruals', title: 'Accruals explained', notes: 'Two sellers talk.\n\nRead https://accountingbody.com/study/x/y.', sound: 'https://media.accountingbody.com/podcast/a.mp3', bytes: 5, seconds: 65, publishedAt: '2026-12-29T18:00:00Z', changedAt: '', season: null }
const page = (slug: string) => EpisodePage({ params: Promise.resolve({ slug }) })
afterEach(() => { Object.assign(S, { et: false, ok: true, ever: false, list: [] }) })

describe('the feed at its address', () => {
  it('leads to the feed in our store once an episode ever stood; before that, and on EthioTax, there is none; a failed read is an error', async () => {
    expect((await GET()).status).toBe(404)
    S.ever = true; const res = await GET(); expect([res.status, res.headers.get('location')]).toEqual([307, `${MEDIA_URL}/podcast/feed.xml`])
    S.et = true; expect((await GET()).status).toBe(404); S.et = false
    S.ever = null; const none = await GET(); expect([none.status, none.headers.get('cache-control')]).toEqual([503, 'no-store'])
  })
  it('P1Z: the site\'s security header lets a page play a sound from the store, and from nowhere else', () => {
    const csp = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }).headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy')?.value ?? ''
    expect(csp.split(';').map(p => p.trim()).find(p => p.startsWith('media-src'))).toBe(`media-src 'self' ${MEDIA_URL}`)
  })
  it('its file is in the repository, though names that end in .xml are ignored there', () => {
    expect(existsSync('app/podcast/feed.xml/route.ts')).toBe(true); expect(readFileSync('.gitignore', 'utf8')).toContain('\n!app/podcast/feed.xml/\n')
    if (existsSync('.git')) expect(() => execFileSync('git', ['check-ignore', '-q', 'app/podcast/feed.xml/route.ts'])).toThrow()
  })
})

describe('the pages', () => {
  it('the list and an episode show the player, the notes and the transcript, and load no sound by themselves', async () => {
    S.list = [ONE, { ...ONE, id: '2', slug: 'b', title: 'Second' }]
    const hub = renderToStaticMarkup(await PodcastPage()), one = renderToStaticMarkup(await page('accruals'))
    for (const html of [hub, one]) { expect(html).toContain('src="https://media.accountingbody.com/podcast/a.mp3"'); expect(html).toContain('preload="none"'); expect(html).toContain('https://media.accountingbody.com/podcast/feed.xml'); expect(html).not.toMatch(/autoplay/i) }
    expect(one).toContain('Guest: Good morning.'); expect(one).toContain('href="https://accountingbody.com/study/x/y"'); expect(one).toContain(W.length('1:05')); expect(one).toContain('Second')
    expect(one.match(/<h1/g)).toHaveLength(1)
    // P1Z: who cannot use the player opens the file itself; both pages say the same path from the front page.
    expect(one).toContain(`href="${ONE.sound}"`); for (const html of [hub, one]) expect(html).toContain('"name":"Home"')
    expect(await hubMeta()).toMatchObject({ title: W.hub, alternates: { types: { 'application/rss+xml': 'https://media.accountingbody.com/podcast/feed.xml' } } })
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'accruals' }) })).toMatchObject({ title: ONE.title, description: 'Two sellers talk.' })
  })
  it('do not exist without an episode, at an unknown address, or on EthioTax; a failed read is an error', async () => {
    await expect(PodcastPage()).rejects.toThrow('NOT_FOUND'); S.list = [ONE]; await expect(page('x')).rejects.toThrow('NOT_FOUND')
    S.et = true; await expect(PodcastPage()).rejects.toThrow('NOT_FOUND'); await expect(page('accruals')).rejects.toThrow('NOT_FOUND'); expect(await hubMeta()).toEqual({}); S.et = false
    S.ok = false; for (const p of [PodcastPage(), page('accruals')]) await expect(p).rejects.toThrow('the podcast read failed')
  })
})
