import { describe, it, expect } from 'vitest'
import { questionSetOwner, resolveArticleCanonicalUrl, resolveArticlePath } from './canonical'

// resolveArticleCanonicalUrl is pure and synchronous — it never calls
// headers() (only getSiteUrl() and the helpers built on it do, which this
// file doesn't exercise), so importing next/headers at the top of
// lib/canonical.ts doesn't get in the way here: the import binding is
// never invoked, only referenced. Since ET-9 (D272) it takes no serving
// host: an article without a confirmed owner is owned by accountingbody.com.

const AB = 'https://accountingbody.com'

describe('resolveArticleCanonicalUrl', () => {
  it('uses /study/{category}/{slug} when category is a non-empty string', () => {
    const url = resolveArticleCanonicalUrl(
      { slug: 'j-curve-guide', category: 'economics', canonical_owner: 'accountingbody', show_on_sites: ['ab'] }
    )
    expect(url).toBe(`${AB}/study/economics/j-curve-guide`)
  })

  it('lowercases and trims category before building the path', () => {
    const url = resolveArticleCanonicalUrl(
      { slug: 'some-article', category: '  Financial-Accounting  ', canonical_owner: undefined, show_on_sites: [] }
    )
    expect(url).toBe(`${AB}/study/financial-accounting/some-article`)
  })

  it('falls back to /articles/{slug} when category is absent', () => {
    const url = resolveArticleCanonicalUrl(
      { slug: 'no-category-article', category: undefined, canonical_owner: undefined, show_on_sites: [] }
    )
    expect(url).toBe(`${AB}/articles/no-category-article`)
  })

  it('falls back to /articles/{slug} when category is an empty or whitespace-only string', () => {
    const url = resolveArticleCanonicalUrl(
      { slug: 'blank-category-article', category: '   ', canonical_owner: undefined, show_on_sites: [] }
    )
    expect(url).toBe(`${AB}/articles/blank-category-article`)
  })
})

// resolveArticlePath is the extracted path-only half — re-exported here
// from lib/article-path.ts, which every internal link builder (including
// the one 'use client' call site, app/search/page.tsx) imports directly
// so links and canonicals cannot diverge again. resolveArticleCanonicalUrl
// itself calls this same function rather than repeating the logic — the
// tests above already exercise it indirectly; these exercise it directly,
// as its own public contract.
describe('resolveArticlePath', () => {
  it('returns /study/{category}/{slug} when category is present', () => {
    expect(resolveArticlePath({ slug: 'j-curve-guide', category: 'economics' }))
      .toBe('/study/economics/j-curve-guide')
  })

  it('returns /articles/{slug} when category is null', () => {
    expect(resolveArticlePath({ slug: 'no-category-article', category: null }))
      .toBe('/articles/no-category-article')
  })

  it('returns /articles/{slug} when category is omitted entirely', () => {
    expect(resolveArticlePath({ slug: 'no-category-article' }))
      .toBe('/articles/no-category-article')
  })
})

describe('questionSetOwner (D396)', () => {
  it("takes the study note's confirmed owner", () => {
    expect(questionSetOwner({ canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] })).toBe('ethiotax')
    expect(questionSetOwner({ canonical_owner: 'accountingbody', show_on_sites: ['ab', 'et'] })).toBe('accountingbody')
  })

  it('keeps accountingbody for no note, an unreadable note or an unconfirmed owner', () => {
    expect(questionSetOwner(null)).toBe('accountingbody')
    expect(questionSetOwner(undefined)).toBe('accountingbody')
    expect(questionSetOwner({ canonical_owner: 'ethiotax', show_on_sites: ['ab'] })).toBe('accountingbody')
    expect(questionSetOwner({ canonical_owner: 'EthioTax', show_on_sites: ['ab', 'et'] })).toBe('accountingbody')
    expect(questionSetOwner({})).toBe('accountingbody')
  })
})
