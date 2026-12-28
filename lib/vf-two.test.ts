import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// vitest compiles .tsx with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children?: unknown }) =>
    createElement('a', { href, ...rest }, children as never),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams('q=tax'),
}))

import { SearchInner } from '@/app/search/SearchClient'
import { ShareButton } from '@/app/jobs/[slug]/ShareButton'
import { ETLanguageProvider } from '@/components/layout/ETLanguageContext'
import { LanguageSwitcher, MobileLangSwitcher } from '@/components/layout/LanguageSwitcher'
import { Navigation } from '@/components/layout/Navigation'
import { studyCategoryName } from '@/lib/study-category-name'

const ET_LINKS = { groups: [], cta: { label: 'Free quote', href: '/get-help', description: 'd' } }

// VF-2: the last Stage A polish. Source checks that keep each fix in place.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const strip = (s: string) => s.replace(/<[^>]*>/g, '').replace(/®/g, '').replace(/\s+/g, ' ').trim()

describe('F2 accessible names contain the visible words (WCAG 2.5.3)', () => {
  it.each([['AB', {}, 'Accounting Body'], ['EthioTax', { etGetHelpLinks: ET_LINKS, etCompanyLinks: ET_LINKS }, 'EthioTax']])('%s header logo', (_brand, props, visible) => {
    const html = renderToStaticMarkup(createElement(Navigation, props))
    const start = html.indexOf('<a href="/" class="flex items-center gap-2 shrink-0 mr-2"')
    const a = html.slice(start, html.indexOf('</a>', start))
    expect(strip(a + '</a>')).toBe(visible)
    expect(a.match(/aria-label="([^"]*)"/)?.[1]).toContain(visible)
  })
  it.each([['desktop', LanguageSwitcher], ['mobile', MobileLangSwitcher]])('every %s language button', (_name, Switcher) => {
    const html = renderToStaticMarkup(createElement(ETLanguageProvider, null, createElement(Switcher)))
    const buttons = Array.from(html.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g))
    expect(buttons).toHaveLength(3)
    for (const [, name, inner] of buttons) expect(name).toContain(strip(inner.replace(/<\/span>/g, ' ')))
  })
  it('the job page share button', () => {
    const html = renderToStaticMarkup(createElement(ShareButton, { url: 'https://accountingbody.com/jobs/x', jobTitle: 'Tax Manager', brandColor: '#0C1A3D' }))
    expect(html).toContain('<span>Share</span>')
    expect(html).toContain('aria-label="Share: copy link to Tax Manager"')
  })
})

describe('F2 targets are at least 24 by 24 px (WCAG 2.5.8)', () => {
  it('each desktop menu arrow is 14 + 2 + 8 = 24 px wide, with the link padding reduced by the same 2 px', () => {
    const nav = read('components/layout/Navigation.tsx')
    expect(nav).toContain('className="flex items-center pl-0.5 pr-2 py-2 text-navy-950 hover:text-navy-700"')
    // W4-1 (D650, D653): labels never split; pl-1.5 between 1280 and 1439 px, pl-3 from 1440 (the underline follows). The arrow keeps its 24 px.
    expect(nav).toContain("'relative flex items-center pl-1.5 2xl:pl-3 pr-0.5 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150'")
    expect(nav).toContain('absolute bottom-0 left-1.5 2xl:left-3 right-0.5 h-0.5')
    expect(nav.match(/function ChevronDown[\s\S]{0,300}?w-3\.5 h-3\.5/)).not.toBeNull()
  })
  it('the search clear button is 20 + 4 = 24 px and stays where it was', () => {
    expect(read('app/search/SearchClient.tsx')).toMatch(/className="p-0\.5 -m-0\.5 [^"]*" aria-label="Clear search">\s*<svg className="w-5 h-5"/)
  })
})

describe('F3 the EthioTax sitemap lists final addresses only', () => {
  const paths = Array.from(read('app/et-sitemap/route.ts').matchAll(/\n\s+url\('([^']*)',/g)).map((m) => m[1])
  it('every fixed page is a real page, not one that only redirects', () => {
    // SEO-1 S6 added /study/mock-exams (28 + 1); A1-2 the two terms pages of the network (+ 2); the consent release
    // the customer's Introduction Terms (+ 1).
    expect(paths).toHaveLength(32)
    for (const p of paths) {
      const file = [`app${p}/page.tsx`, `app${p.replace(/\/[^/]+$/, '')}/[slug]/page.tsx`].find((f) => existsSync(join(process.cwd(), f)))
      expect(file, p).toBeTruthy()
      expect(read(file as string), p).not.toMatch(/export default (?:async )?function \w*\([^)]*\) \{\s*(?:permanentRedirect|redirect)\(/)
    }
  })
  it('the directory address still redirects and its target is listed', () => {
    expect(read('app/firms-freelancers/directory/page.tsx')).toContain("redirect('/firms-freelancers')")
    expect(paths).toContain('/firms-freelancers')
    expect(paths).not.toContain('/firms-freelancers/directory')
  })
})

describe('F5 the article breadcrumb shows a readable subject name', () => {
  it.each([
    ['financial-accounting', { category: 'financial-accounting', category_title: 'Financial Accounting' }, 'Financial Accounting'],
    ['audit-assurance', { category: 'Audit-Assurance ', category_title: ' Audit and Assurance ' }, 'Audit and Assurance'],
    // no title, or a title that is itself a raw slug, or an address that is not this article's subject
    ['financial-accounting', { category: 'financial-accounting', category_title: null }, 'Financial Accounting'],
    ['financial-accounting', { category: 'financial-accounting', category_title: 'financial-accounting' }, 'Financial Accounting'],
    ['taxation', { category: 'economics', category_title: 'Economics' }, 'Taxation'],
    ['financial-accounting', {}, 'Financial Accounting'],
    // qualification addresses look the same as before
    ['acca', { category: 'financial-accounting', category_title: 'Financial Accounting' }, 'ACCA'],
    ['eticpa-atq', {}, 'ETICPA-ATQ'],
  ])('%s %o', (category, article, name) => {
    expect(studyCategoryName(category, article)).toBe(name)
  })
  it('the breadcrumb link keeps its address', () => {
    // W3-2: the breadcrumb is the shared PageHeader's; the subject crumb keeps its address.
    expect(read('app/study/[category]/[slug]/page.tsx')).toContain("{ label: studyCategoryName(category, article), href: `/study/${category}` }")
  })
})

describe('F6 the search box has one clear button', () => {
  it("hides the browser's own search-field button on that input and keeps the site's", () => {
    const src = read('app/search/SearchClient.tsx')
    const input = src.slice(src.indexOf('<input'), src.indexOf('/>', src.indexOf('<input')))
    expect(input).toContain('type="search"')
    expect(input).toContain('[&::-webkit-search-cancel-button]:appearance-none')
    expect(src.match(/aria-label="Clear search"/g)).toHaveLength(1)
  })
})

// VF-2b: the same readable name in the two other places that showed the raw subject.
describe('G1 the article side panel names the subject in words', () => {
  const src = read('app/study/[category]/[slug]/page.tsx')
  it('the back link shows the helper name and keeps its address', () => {
    expect(src).toMatch(/<Link\s+href=\{`\/study\/\$\{category\}`\}\s+className="[^"]*"\s*>\s*<svg[\s\S]{0,200}?<\/svg>\s*All \{studyCategoryName\(category, article\)\} notes\s*<\/Link>/)
  })
  it('the page never prints the raw subject in capitals', () => {
    expect(src).not.toContain('{category.toUpperCase()}')
  })
})

describe('G2 the search result chips show a readable subject name', () => {
  const src = read('app/search/SearchClient.tsx')
  const chip = (category: string) => studyCategoryName(category, { category, category_title: category })
  it('the chip shows the helper name, not the raw value', () => {
    expect(src).toContain('{studyCategoryName(result.category, { category: result.category, category_title: result.category })}')
    expect(src).not.toMatch(/>\s*\{result\.category\}\s*</)
  })
  it.each([
    ['financial-accounting', 'Financial Accounting'],
    ['taxation', 'Taxation'],
    ['acca', 'ACCA'],
    // a value that is already readable stays as it is
    ['Audit & Assurance', 'Audit & Assurance'],
  ])('%s reads %s', (category, name) => {
    expect(chip(category)).toBe(name)
  })
  it('the search request, the page address and every result address are unchanged', () => {
    expect(src).toContain('fetch(`/api/search?q=${encodeURIComponent(query)}`)')
    expect(src).toContain('router.replace(`/search?q=${encodeURIComponent(query)}`, { scroll: false })')
    expect(src).toContain('href={`/jobs/listings?search=${encodeURIComponent(linkQuery)}`}')
    expect(src).toContain('return resolveArticlePath(r)')
    expect(src).toContain('href={getUrl(result)}')
    // B5: the Courses filter shows the lessons of courses too; every other kind is filtered as before.
    expect(src).toContain('results.filter(r => inFilter(r, activeType))')
    expect(src).toContain("type === 'all' || r._type === type || (type === 'course' && r._type === 'lesson')")
  })
})

describe('G3 the search clear button is centred in the box', () => {
  it('sits in a centred row at the right, with the same 24 px target', () => {
    const html = renderToStaticMarkup(createElement(SearchInner, { isEthioTax: false }))
    expect(html).toMatch(/<div class="absolute right-4 top-1\/2 -translate-y-1\/2 flex items-center"><button class="p-0\.5 -m-0\.5 [^"]*" aria-label="Clear search"><svg class="w-5 h-5"/)
  })
})

describe('F1 the site fonts come from this site, so a blocked font host never fails the site stylesheet', () => {
  it.each(['app/globals.css', 'app/_fonts/fonts.css'])('%s imports nothing from another site', (file) => {
    expect(read(file)).not.toMatch(/@import\s+(?:url\()?\s*['"]?(?:https?:)?\/\//)
    expect(read(file)).not.toMatch(/url\(\s*['"]?(?:https?:)?\/\//)
  })
  it.each(['app/layout.tsx', 'app/global-error.tsx'])('%s imports the font stylesheet once and links none itself', (file) => {
    const src = read(file)
    expect(src.split("import './_fonts/fonts.css'")).toHaveLength(2)
    expect(src).not.toMatch(/<link\b[^>]*rel="stylesheet"/)
    expect(src).not.toMatch(/precedence=/)
  })
  it('the fonts are the same three families with swap', () => {
    const css = read('app/_fonts/fonts.css')
    const families = Array.from(css.matchAll(/font-family: '([^']+)';/g)).map((m) => m[1])
    expect(Array.from(new Set(families)).sort()).toEqual(['DM Sans', 'DM Serif Display', 'JetBrains Mono'])
    expect(css.match(/font-display: swap;/g)).toHaveLength(families.length)
  })
})
