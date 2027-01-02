// HY1: a page that a person comes back to from an e-mail's link is drawn the same on the server and in the browser: the word of the
// link is read on the server and given to the page; no first state of a page is read from the browser's own address or store.
import * as React from 'react'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
;(globalThis as { React?: typeof React }).React = React
const H = vi.hoisted(() => ({ et: false }))
vi.mock('next/headers', () => ({ headers: async () => ({ get: (k: string) => (H.et && k === 'x-et-platform' ? 'ethiotax' : null) }), cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error('not found') } }))

type Page = (p: { searchParams: Promise<Record<string, string | string[] | undefined>> }) => Promise<ReactElement>
const PAGES: [string, () => Promise<{ default: unknown }>, string, Record<string, string>, string][] = [
  ['/jobs/find-work', () => import('@/app/jobs/find-work/page'), 'verified', { true: 'Email Verified', already: 'already been verified' }, 'Full Name'],
  ['/jobs/hire-talent', () => import('@/app/jobs/hire-talent/page'), 'brief', { confirmed: 'Brief Confirmed', cancelled: 'Brief Cancelled' }, 'Company Name'],
  ['/freelancing-pathways', () => import('@/app/freelancing-pathways/page'), 'verified', { true: 'has been confirmed', already: 'already' }, 'Full Name'],
]
describe('the page behind an e-mail\'s link', () => {
  for (const [path, load, name, words, field] of PAGES) it(`${path}: the server already draws what the link says; without one, or with a word it does not know, the form`, async () => {
    const page = (await load()).default as Page
    for (const et of [false, true]) {
      H.et = et; const draw = async (q: Record<string, string | string[] | undefined>) => renderToStaticMarkup(await page({ searchParams: Promise.resolve(q) }))
      for (const [word, said] of Object.entries(words)) { const html = await draw({ [name]: word }); expect([word, html.includes(said), html.includes(`>${field} <`)]).toEqual([word, true, false]) }
      for (const q of [{}, { [name]: 'x"><script>' }, { [name]: ['true', 'true'] }]) { const html = await draw(q); expect(html).toContain(`${field} <`); expect(html).not.toContain('"><script>') }
    }
  })
  it('no first state of a public page is taken from the browser', () => {
    const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return statSync(join(process.cwd(), p)).isDirectory() ? files(p) : p.endsWith('.tsx') && !p.includes('.test.') ? [p] : [] })
    expect([...files('app'), ...files('components')].filter(f => !f.startsWith('components/content-studio/')).filter(f => /useState(?:<[^(]*>)?\(\(\) => \{?[^}]{0,160}\b(?:window|localStorage|sessionStorage|document|navigator)\b/.test(readFileSync(join(process.cwd(), f), 'utf8')))).toEqual([])
    // CA1: nor by a function that stands elsewhere in the file (the course sidebar did).
    expect([...files('app'), ...files('components')].filter(f => { const s = readFileSync(join(process.cwd(), f), 'utf8'); return [...s.matchAll(/useState(?:<[^(]*>)?\((\w+)\)/g)].some(m => new RegExp(`(?:const ${m[1]} = [^=]*=>|function ${m[1]}\\()[^]{0,400}?\\b(?:window|localStorage|sessionStorage|document|navigator)\\b`).test(s)) })).toEqual([])
  })
})
describe('the course sidebar', () => {
  it('opens the chapter of the lesson, says which are open, and never puts a button inside a button', async () => {
    const { default: Sidebar } = await import('@/components/course/CourseSidebar'); const l = (n: string) => ({ _id: n, title: `Lesson ${n}`, slug: { current: n } })
    const draw = (at: string) => renderToStaticMarkup(<Sidebar courseSlug="c" chapters={[{ _key: '1', chapterTitle: 'One', lessons: [l('a'), l('b')] }, { _key: '2', chapterTitle: 'Two', lessons: [l('d')] }]} totalLessons={3} currentLessonSlug={at} allLessons={['a', 'b', 'd']} />)
    const first = draw('a'), second = draw('d')
    expect([first.includes('Lesson b'), first.includes('Lesson d'), second.includes('Lesson b'), second.includes('Lesson d')]).toEqual([true, false, false, true])
    expect([...first.matchAll(/aria-expanded="(\w+)"/g)].map(m => m[1])).toEqual(['true', 'false'])
    for (const part of first.split('<button').slice(1)) expect(part).toContain('</button>')
    const src = readFileSync(join(process.cwd(), 'components/course/CourseSidebar.tsx'), 'utf8'); expect(src.indexOf('<ResetChapterButton')).toBeGreaterThan(src.indexOf('</button>', src.indexOf('onClick={() => toggle(ci)}'))); expect(src.indexOf('getItem(storageKey)')).toBeGreaterThan(src.indexOf('const recall = () =>'))
  })
})
