// SC-5b (D732, D733): the page fingerprint in one pass. The fingerprint of
// SC-5 is kept here word for word as the reference: the new one must give the
// same answer on every page, tidy or broken, and must stay fast on pages built
// to be slow.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { PAGE_MAX_BYTES, pageFingerprint } from '@/lib/scholarships-check'

/** SC-5's fingerprint (live until SC-5b), unchanged. */
function referenceFingerprint(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 32)
}

/** A small repeatable random source (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Written as numbers so that no tool can turn an escape into the character on the way: a no-break space, a line separator, and the long s (not an ASCII letter).
const NBSP = String.fromCharCode(160)
const LINE_SEP = String.fromCharCode(8232)
const LONG_S = String.fromCharCode(383)

const PIECES = [
  '<', '>', '<!--', '-->', '--', '-', '!', '/', '</', ' ', '\n', '\t', NBSP, LINE_SEP, 'Deadline 1 Feb 2027', 'x', '_', '9',
  '<p>', '</p>', '<a href="https://example.org/?a=1&amp;b=2">', '</a>', '<br/>', '&amp;', '&nbsp;', '&#160;', '&lt;', '&gt;', '&quot;', '&#39;', '&#039;', '&apos;', '&AMP;',
  '<script', '<script>', '<SCRIPT type="x">', '</script>', '</SCRIPT >', '</script\n>', '</script', '<scripty>', '<script_x', `<${LONG_S}cript>`, `</${LONG_S}cript>`,
  '<style>', '<Style media="x">', '</style>', '</STYLE\t>', '<noscript>', '</noscript>', '<template>', '</template>', '<svg', '<svg>', '</svg>', '</sVg >',
  '<iframe src="x">', '</iframe>', '<head>', '<head', '</head>', '</HEAD>', '<header>', '</header>', '<heading', 'script', 'head', 'var a = "</p>";', '<!-->', '<!--->', '<!---->',
]

function randomPage(rand: () => number, pieces: number): string {
  const out: string[] = []
  for (let i = 0; i < pieces; i++) out.push(PIECES[Math.floor(rand() * PIECES.length)])
  return out.join('')
}

describe('SC-5b: the one-pass fingerprint is the same fingerprint', () => {
  it('on ordinary pages', () => {
    const pages = [
      '',
      'plain text',
      '<!doctype html><html><head><title>T</title><style>p{color:red}</style></head><body><!-- note --><p class="a">Deadline: 1 Feb&nbsp;2027</p><script nonce="x">var a = 1 < 2;</script><noscript>off</noscript><svg viewBox="0 0 1 1"><path d="M0 0"/></svg><iframe src="https://example.org/"></iframe><template><p>t</p></template><p>A &amp; B &lt;c&gt; &quot;d&quot; &#39;e&#039; &apos;f&apos;</p></body></html>',
      '<HTML><HEAD><TITLE>T</TITLE></HEAD><BODY><SCRIPT>x</SCRIPT ><P>Hi</P></BODY></HTML>',
      '<p>one</p>\n\n<p>two</p>',
    ]
    for (const page of pages) expect(pageFingerprint(page)).toBe(referenceFingerprint(page))
  })

  it('on 6,000 generated pages, tidy and broken (fixed seed)', () => {
    const rand = seeded(20261221)
    let differences = 0
    for (let i = 0; i < 6000; i++) {
      const page = randomPage(rand, 1 + Math.floor(rand() * (i % 10 === 0 ? 120 : 24)))
      if (pageFingerprint(page) !== referenceFingerprint(page)) differences++
    }
    expect(differences).toBe(0)
  })

  it('on pages where an opening has no closing, and where closings come first', () => {
    const pages = [
      '<!-- never closed <p>text</p>',
      '--> <!-- a --> <!-- b',
      '<script>never closed <p>text</p>',
      '</script><script>a</script><script>b',
      '<script><style></script>x</style>y',
      '<style><script></style>x</script>y',
      '<script</script>x',
      '<scriptx></script>y<script x></script>z',
      '<head><head></head>x</head>y',
      'a < b and c > d',
      '<<<>>>',
      '<p', 'p>', '<', '>',
      '<script>' + ' '.repeat(50) + '</script' + ' '.repeat(50) + '>after',
    ]
    for (const page of pages) expect(pageFingerprint(page)).toBe(referenceFingerprint(page))
  })
})

describe('SC-5b: a page built to be slow is not slow', () => {
  const cases: [string, string][] = [
    ['unclosed comments', '<!--'],
    ['unclosed scripts', '<script '],
    ['unclosed tags', '<'],
    ['closings that never end', '</script '],
    ['mixed', '<!-- <script <style </style <'],
  ]
  for (const [name, unit] of cases) {
    it(`${name}, at the size cap`, () => {
      const page = unit.repeat(Math.ceil(PAGE_MAX_BYTES / unit.length))
      const started = performance.now()
      const print = pageFingerprint(page)
      const took = performance.now() - started
      expect(print).toMatch(/^[0-9a-f]{32}$/)
      // The old way needed minutes here; a generous limit that still proves the point on a slow machine.
      expect(took).toBeLessThan(2000)
    })
  }
  it('the same answer as before on a smaller slow page of each kind', () => {
    for (const [, unit] of cases) {
      const page = unit.repeat(Math.ceil(20_000 / unit.length)) + '<p>end</p>'
      expect(pageFingerprint(page)).toBe(referenceFingerprint(page))
    }
  })
})
