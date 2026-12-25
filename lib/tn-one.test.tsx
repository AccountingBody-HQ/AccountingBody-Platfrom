// TN-1: the legal documents read word for word on EthioTax. The EthioTax site swaps the company's two-word name
// for the site's own name wherever the two words stand together in ONE piece of text - in the page's markup and,
// in the browser, in each text node. These tests run that swap over the rendered documents and require every word
// of the document to survive it.
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NETWORK_TERMS, termsText } from './network-terms'
import NetworkTermsPage, { LegalText } from '@/components/NetworkTermsPage'

;(globalThis as { React?: typeof React }).React = React

// The swap list of the EthioTax site, in its own order.
const SWAPS: [string, string][] = [
  ['ACCOUNTING BODY', 'ETHIOTAX'],
  ['Accounting Body', 'EthioTax'],
  ['AccountingBody', 'EthioTax'],
]
const swap = (text: string) => SWAPS.reduce((t, [from, to]) => t.split(from).join(to), text)

/** The page as a browser reads it: its text nodes, each swapped on its own, then joined. */
function seenText(html: string): string {
  return html
    .split(/<[^>]*>/)
    .map(node => swap(node))
    .join('')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

/** The document itself: the page from its white section to the Related strip (the heading band is not part of it). */
function body(html: string): string {
  const from = html.indexOf('<section class="section bg-white">')
  const to = html.indexOf('<section class="bg-slate-50 border-t')
  if (from < 0 || to < from) throw new Error('the document block was not found')
  return html.slice(from, to)
}

describe('TN-1 - the company name in the legal documents survives the EthioTax swap', () => {
  it('LegalText keeps the pair out of every single piece of text and shows the same words', () => {
    const html = renderToStaticMarkup(<p><LegalText text="We are Accounting Body Ltd. Accounting Body and EthioTax." /></p>)
    expect(html).toBe('<p>We are <span translate="no">Accounting<span> Body</span></span> Ltd. <span translate="no">Accounting<span> Body</span></span> and EthioTax.</p>')
    expect(swap(html)).toBe(html)
    expect(seenText(html)).toBe('We are Accounting Body Ltd. Accounting Body and EthioTax.')
  })

  it('a text without the name is left as one piece', () => {
    expect(renderToStaticMarkup(<p><LegalText text="1. About these terms" /></p>)).toBe('<p>1. About these terms</p>')
  })

  for (const doc of NETWORK_TERMS) {
    it(`${doc.slug}: the markup holds no pair for the swap to find, and every line of the document is read in full`, () => {
      const html = body(renderToStaticMarkup(<NetworkTermsPage doc={doc} />))
      expect(swap(html)).toBe(html)
      const seen = seenText(swap(html))
      expect(seen).not.toContain('EthioTax Ltd')
      // every line of the document below its title (the title is the page's heading, tested apart)
      for (const line of termsText(doc).split('\n').slice(1)) {
        const shown = line.split('**').join('')
        if (shown && !shown.startsWith('Version ') && shown !== doc.date) expect(seen, shown.slice(0, 60)).toContain(shown)
      }
    })
  }

  it('the control: without LegalText the same swap does change clause 1.1', () => {
    const plain = '<p>mean <strong>Accounting Body Ltd</strong></p>'
    expect(seenText(swap(plain))).toBe('mean EthioTax Ltd')
  })

  it('the membership terms name the company once as a company, and both sites by name', () => {
    const doc = NETWORK_TERMS.find(d => d.slug === 'membership-terms')!
    const page = renderToStaticMarkup(<NetworkTermsPage doc={doc} />)
    // the big heading is a label and stays plain text (owner decision): on EthioTax it reads with the site's name
    expect(page).toContain(`>${doc.title}</h1>`)
    expect(seenText(swap(page))).toContain('EthioTax Network ' + String.fromCharCode(0x2014) + ' Membership Terms')
    const seen = seenText(swap(body(page)))
    expect(seen).toContain('mean Accounting Body Ltd, a company registered in England and Wales')
    expect(seen).toContain('We operate the Accounting Body and EthioTax websites.')
  })
})
