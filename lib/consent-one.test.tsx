// The consent release, part one: the notice shown before every introduction, its two confirmations and the rules.
// The notice is the company's document 4, word for word (lib/introduction-consent.ts is written by a program);
// these tests pin its fingerprint, what a reader sees on each site, and the server's decision.
import * as React from 'react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import IntroductionConsent from '@/components/IntroductionConsent'
import {
  CONSENT_CODE, CONSENT_HEADING, CONSENT_LINK_WORDS, CONSENT_OPERATED_BY, CONSENT_POINTS, CONSENT_READ, CONSENT_SHARE, consentText,
} from './introduction-consent'
import { CONSENT_MISSING_TEXT, CONSENT_REFUSED_TEXT, CONSENT_TERMS_ADDRESS, checkConsent, consentFields, needsConsent } from './consent-rules'
import { OWN_SERVICES } from './network-match'
import { services, serviceForSite } from '@/app/get-help/_services-data'
import { CUSTOMER_INTRODUCTION_TERMS, NETWORK_TERMS, termsAddress, termsText } from './network-terms'
import NetworkTermsPage, { TERMS_REPLACES } from '@/components/NetworkTermsPage'

;(globalThis as { React?: typeof React }).React = React

const sha16 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

// The swap list of the EthioTax site, in its own order (as lib/tn-one.test.tsx).
const SWAPS: [string, string][] = [['ACCOUNTING BODY', 'ETHIOTAX'], ['Accounting Body', 'EthioTax'], ['AccountingBody', 'EthioTax']]
const swap = (text: string) => SWAPS.reduce((t, [from, to]) => t.split(from).join(to), text)
const unescape = (t: string) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
/** What a reader sees: the text nodes joined (on EthioTax each node is swapped on its own first). */
const seen = (html: string, ethiotax: boolean) => unescape(html.split(/<[^>]*>/).map(n => (ethiotax ? swap(n) : n)).join(''))

const render = (isEthioTax: boolean, missing = false, ticked = false) => renderToStaticMarkup(
  <IntroductionConsent isEthioTax={isEthioTax} read={ticked} share={ticked} onRead={() => {}} onShare={() => {}} missing={missing} />,
)
const NEW_TAB = ' (opens in a new tab)'

describe('the notice is document 4, to the letter', () => {
  it('the fingerprint of the whole notice, its code and its parts', () => {
    expect([sha16(consentText()), consentText().length, CONSENT_POINTS.length, CONSENT_CODE]).toStrictEqual(['eac372fe86e72401', 1010, 5, 'INTRO-CONSENT-1.1'])
    expect(CONSENT_HEADING).toBe('Before we introduce you — please read')
    expect(CONSENT_READ.split(CONSENT_LINK_WORDS)).toHaveLength(2)
    expect(CONSENT_SHARE).not.toContain(CONSENT_LINK_WORDS)
    expect(CONSENT_CODE.length).toBeLessThanOrEqual(64)
  })

  it('the file says it is written by a program and holds no sentence of its own', () => {
    const file = readFileSync('lib/introduction-consent.ts', 'utf8')
    expect(file).toContain('WRITTEN BY A PROGRAM')
    expect(file).toContain('make-consent.py')
  })

  it('the link of the first confirmation goes to the page of the customer\'s Introduction Terms', () => {
    expect(CONSENT_TERMS_ADDRESS).toBe('/get-help/introduction-terms')
    expect(termsAddress(CUSTOMER_INTRODUCTION_TERMS)).toBe(CONSENT_TERMS_ADDRESS)
    expect(CUSTOMER_INTRODUCTION_TERMS.title).toContain(CONSENT_LINK_WORDS)
  })

  it('the customer\'s Introduction Terms are document 3, to the letter, and are not one of the members\' two documents', () => {
    const d = CUSTOMER_INTRODUCTION_TERMS
    expect([d.title, d.version, d.date]).toStrictEqual(['Finding a professional through Accounting Body — Introduction Terms', '1.2', '25 December 2026'])
    expect([sha16(termsText(d)), termsText(d).length, d.sections.length]).toStrictEqual(['677549ed0ff373f0', 4663, 8])
    expect(NETWORK_TERMS.map(t => t.slug)).toStrictEqual(['membership-terms', 'introduction-terms'])
    expect(termsText(d)).toContain('A professional we select may be in another country, where data protection law may differ from the law where you live.')
  })
})

describe('what a reader sees', () => {
  it('on Accounting Body: the heading, the five points and the two confirmations, word for word and nothing else', () => {
    const html = render(false)
    expect(seen(html, false)).toBe([CONSENT_HEADING, ...CONSENT_POINTS, CONSENT_READ.replace(CONSENT_LINK_WORDS, CONSENT_LINK_WORDS + NEW_TAB), CONSENT_SHARE].join(''))
    expect(html).not.toContain('operated by')
  })

  it('on EthioTax: the site\'s name in place of the Accounting Body name, followed once by who operates it, the company\'s name intact', () => {
    const text = seen(render(true), true)
    const points = CONSENT_POINTS.map(swap)
    points[0] = 'EthioTax ' + CONSENT_OPERATED_BY + points[0].slice('EthioTax'.length)
    expect(text).toBe([CONSENT_HEADING, ...points, swap(CONSENT_READ).replace(CONSENT_LINK_WORDS, CONSENT_LINK_WORDS + NEW_TAB), swap(CONSENT_SHARE)].join(''))
    expect(text.split('Accounting Body Ltd')).toHaveLength(2)
    expect(text).not.toContain('EthioTax Ltd')
    expect(text.split('Accounting Body')).toHaveLength(2)
  })

  it('on EthioTax the notice holds no words for the EthioTax site to change: the page sent and the page woken up are the same', () => {
    const html = render(true)
    expect(swap(html)).toBe(html)
    expect(html).not.toContain('Accounting Body')
    expect(html.split('EthioTax')).toHaveLength(4)
  })

  it('the shared page takes its service texts through serviceForSite: on EthioTax none holds the other name, and the name the form sends is untouched', () => {
    const slugs = Object.keys(services)
    expect(slugs.length).toBeGreaterThan(5)
    let held = 0
    for (const slug of slugs) {
      const listed = services[slug]
      expect(serviceForSite(listed, false)).toBe(listed)
      const shown = serviceForSite(listed, true)
      expect(shown.name).toBe(listed.name)
      const texts = [shown.tagline, shown.intro, shown.whoFor, ...shown.bullets]
      for (const text of texts) expect(swap(text), slug).toBe(text)
      const before = [listed.tagline, listed.intro, listed.whoFor, ...listed.bullets]
      expect(texts.map(swap)).toEqual(before.map(swap))
      if (before.some(text => text.includes('Accounting Body'))) held++
    }
    expect(held).toBeGreaterThan(0)
    const page = readFileSync('app/get-help/_service-page-client.tsx', 'utf8')
    expect(page).toContain('const service = serviceForSite(listed, isEthioTax)')
  })

  it('control: without the protection the EthioTax swap would rename the company', () => {
    expect(swap('EthioTax ' + CONSENT_OPERATED_BY)).toContain('EthioTax Ltd')
  })

  it('two real tick boxes, each with its own label; the link opens in a new tab and says so to a screen reader', () => {
    const html = render(false)
    expect(html.split('type="checkbox"')).toHaveLength(3)
    const ids = html.split('<input id="').slice(1).filter(piece => piece.includes('" type="checkbox"')).map(piece => piece.split('"')[0])
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) expect(html).toContain(`<label for="${id}"`)
    expect(html).toContain(`<a href="${CONSENT_TERMS_ADDRESS}" target="_blank" rel="noopener"`)
    expect(html).toContain(`<span class="sr-only">${NEW_TAB}</span>`)
    // One named group: the heading names it for a screen reader (a heading inside the box, so it never sits on the border).
    const heading = html.split('<p id="')[1].split('"')[0]
    expect(html).toContain(`<div role="group" aria-labelledby="${heading}"`)
    expect(html).not.toContain('<fieldset')
    expect(html).not.toContain('disabled')
    expect(html).not.toContain('required')
  })

  it('the sentence for a form sent without both boxes appears only then, as an alert the focus can move to', () => {
    expect(render(false)).not.toContain(CONSENT_MISSING_TEXT)
    const html = render(false, true)
    expect(html).toContain(CONSENT_MISSING_TEXT)
    expect(html).toMatch(/<p id="[^"]+-missing" tabindex="-1" role="alert"/)
    expect(html).toMatch(/<div role="group"[^>]* aria-describedby="[^" ]+-points [^"]+-missing"/)
  })

  it('the sentence goes as soon as both boxes are ticked', () => {
    const html = render(false, true, true)
    expect(html).not.toContain(CONSENT_MISSING_TEXT)
    // The five points describe the group for a screen reader; the sentence joins them only while it stands.
    expect(html).toMatch(/aria-describedby="[^" ]+-points"/); expect(html).toMatch(/<ol id="[^"]+-points"/)
    expect(html.split(' checked=""')).toHaveLength(3)
  })
})

describe('the rules', () => {
  const now = new Date('2026-12-25T05:30:00.000Z')
  const good = { consent_read: true, consent_share: true, consent_code: CONSENT_CODE }

  it('an introduction is every service that is not one of the company\'s own; an unknown name counts as an introduction', () => {
    for (const own of OWN_SERVICES) expect(needsConsent(own)).toBe(false)
    for (const s of ['Tax Advice', 'Accounting & Bookkeeping', 'Audit & Assurance', 'Something New', '', undefined, 7]) expect(needsConsent(s)).toBe(true)
  })

  it('the form sends the two values and the current code', () => {
    expect(consentFields(true, true)).toStrictEqual(good)
    expect(consentFields(true, false)).toStrictEqual({ consent_read: true, consent_share: false, consent_code: CONSENT_CODE })
  })

  it('an introduction with both confirmations for the current wording is accepted, with the SERVER\'s time', () => {
    expect(checkConsent({ ...good, consent_at: '1999-01-01T00:00:00.000Z' }, 'Tax Advice', now))
      .toStrictEqual({ ok: true, record: { consent_read: true, consent_share: true, consent_at: '2026-12-25T05:30:00.000Z', consent_code: CONSENT_CODE } })
  })

  it('an introduction is refused without both, with a value that is not exactly true, or with another wording code', () => {
    const bad: unknown[] = [
      {}, null, undefined, 'x', { ...good, consent_read: false }, { ...good, consent_share: false }, { ...good, consent_read: 'true' }, { ...good, consent_share: 1 },
      { consent_read: true, consent_share: true }, { ...good, consent_code: 'INTRO-CONSENT-1.0' }, { ...good, consent_code: '' }, { ...good, consent_code: CONSENT_CODE + ' ' },
      { consent_read: true, consent_code: CONSENT_CODE }, { consent_share: true, consent_code: CONSENT_CODE },
    ]
    for (const body of bad) expect(checkConsent(body, 'Tax Advice', now)).toStrictEqual({ ok: false })
  })

  it('one of the company\'s own services is accepted and keeps NO record, whatever the browser sent', () => {
    for (const own of OWN_SERVICES) {
      expect(checkConsent({}, own, now)).toStrictEqual({ ok: true, record: null })
      expect(checkConsent(good, own, now)).toStrictEqual({ ok: true, record: null })
    }
  })

  it('the two sentences a visitor can be shown', () => {
    expect(CONSENT_MISSING_TEXT).toBe('Please tick both boxes to send your request. We cannot introduce you without your agreement.')
    expect(CONSENT_REFUSED_TEXT).toBe('Please reload this page, read the notice above the send button, tick both boxes and send your request again.')
  })
})

describe('the six forms carry the notice; the company\'s own services do not', () => {
  const INTRO = ['accounting-bookkeeping', 'audit-assurance', 'business-consulting', 'financial-planning-advisory', 'tax-filing-compliance']
  const OWN = ['app/get-help/payroll-services/page.tsx', 'app/get-help/company-formation/_client.tsx', 'app/global-payroll/[slug]/page.tsx']

  it('the five EthioTax introduction pages: the notice above the button, the two values in the request, the server\'s sentence shown', () => {
    for (const slug of INTRO) {
      const page = readFileSync(`app/get-help/${slug}/page.tsx`, 'utf8')
      expect(page.split('<IntroductionConsent ')).toHaveLength(2)
      expect(page.indexOf('<IntroductionConsent ')).toBeLessThan(page.indexOf('<button type="submit"'))
      expect(page).toContain('...consentFields(consentRead, consentShare)')
      expect(page).toContain('if (!(consentRead && consentShare)) {')
      expect(page).toContain("{serverSentence || 'Something went wrong.")
      expect(page).toContain("title: 'We Tell You Who They Are'")
      expect(page).toContain('You can withdraw your request at any time before we pass your details on.')
      expect(page).not.toContain('You Agree to Be Introduced')
      expect(page).not.toContain('only with your agreement')
    }
  })

  it('the shared form: the notice only for an introduction, the button\'s own words, no second copy of the notice under the button', () => {
    const page = readFileSync('app/get-help/_service-page-client.tsx', 'utf8')
    expect(page.split('<IntroductionConsent ')).toHaveLength(2)
    expect(page).toContain('{!delivered && (\n                  <IntroductionConsent ')
    expect(page).toContain('...(delivered ? {} : consentFields(consentRead, consentShare))')
    expect(page).toContain('if (!delivered && !(consentRead && consentShare)) {')
    expect(page).toContain("delivered ? 'Submit Service Brief →' : 'Send My Request →'")
    expect(page).not.toContain('INTRODUCTION_NOTE')
    expect(page).not.toContain('We pass your details on only with your agreement')
  })

  it('the forms of the company\'s own services ask for nothing', () => {
    for (const file of OWN) expect(readFileSync(file, 'utf8')).not.toContain('IntroductionConsent')
  })
})

describe('the pages of the documents', () => {
  const page = (slug: string) => renderToStaticMarkup(<NetworkTermsPage doc={[...NETWORK_TERMS, CUSTOMER_INTRODUCTION_TERMS].find(d => d.slug === slug)!} />)

  it('the customer\'s Introduction Terms: every word of document 3, a way back to Get Help, and no link to the members\' documents', () => {
    const html = page('customer-introduction-terms')
    const text = seen(html, false)
    for (const s of CUSTOMER_INTRODUCTION_TERMS.sections) {
      expect(text).toContain(s.heading)
      for (const p of s.paragraphs) expect(text).toContain(p.split('**').join(''))
    }
    expect(html).toContain('Version 1.2 ' + String.fromCharCode(0xb7) + ' 25 December 2026')
    expect(html).toContain('<a class="hover:text-navy-700 transition-colors" href="/get-help">Get Help</a>')
    expect(html).not.toContain('/firms-freelancers/')
    expect(html).not.toContain('replaces Version')
  })

  it('on EthioTax the company named in clause 1.1 of the customer\'s terms stays Accounting Body Ltd', () => {
    const text = seen(page('customer-introduction-terms'), true)
    expect(text).toContain('We are Accounting Body Ltd, a company registered in England and Wales')
    expect(text).not.toContain('EthioTax Ltd')
  })

  it('the members\' two pages say which version they replace and when it applies to earlier members', () => {
    expect(TERMS_REPLACES['membership-terms']).toBe('This version replaces Version 1.0. For members who joined before it was published, it applies from 30 days after we give them written notice.')
    expect(TERMS_REPLACES['introduction-terms']).toBe('This version replaces Version 1.1. For members who joined before it was published, it applies from 30 days after we give them written notice.')
    expect(TERMS_REPLACES['customer-introduction-terms']).toBeUndefined()
    for (const slug of ['membership-terms', 'introduction-terms'] as const) {
      const html = page(slug)
      expect(html.split(TERMS_REPLACES[slug]!)).toHaveLength(2)
      expect(html).toContain('Apply to join our network')
    }
  })

  it('the company\'s name is marked so that a browser\'s translation leaves it alone', () => {
    expect(page('customer-introduction-terms')).toContain('<span translate="no">Accounting<span> Body</span></span> Ltd')
  })

  it('the new page is a fixed folder beside the service pages and is listed where the members\' terms are', () => {
    const src = readFileSync('app/get-help/introduction-terms/page.tsx', 'utf8')
    expect(src).toContain('<NetworkTermsPage doc={CUSTOMER_INTRODUCTION_TERMS} />')
    expect(src).toContain('...(await canonicalMetadata(termsAddress(CUSTOMER_INTRODUCTION_TERMS)))')
    expect(readFileSync('app/sitemaps/pages.xml/route.ts', 'utf8')).toContain('${AB_BASE_URL}/get-help/introduction-terms`')
    expect(readFileSync('app/et-sitemap/route.ts', 'utf8')).toContain("url('/get-help/introduction-terms',")
    expect(readFileSync('components/layout/Footer.tsx', 'utf8')).toContain("{ label: 'Customer Introduction Terms', href: '/get-help/introduction-terms' },")
    expect(readFileSync('lib/llms-txt.ts', 'utf8')).toContain("['Introduction terms', '/get-help/introduction-terms', 'the terms for customers who ask to be introduced to a professional'],")
  })
})
