import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { menuPlacement } from '@/lib/menu-placement'

// W1-2 (D464): Wave 1, second group — the menus and the home page.
// (1) every desktop dropdown opens centred under its button and stays 16 px
// inside the window (the slide-down animation's transform used to override the
// centring, so each panel's left edge sat at the middle of its button and the
// right-hand menus ran off 1280–1440 px screens); (2) the Practice Questions
// menu offers only links that work; (3) light menu text is darker; (4) the
// EthioTax phone menu hides the WhatsApp button while open; (5) the Accounting
// Body home page loses three repeated sections.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const nav = read('components/layout/Navigation.tsx')
const home = read('app/page.tsx')

describe('menuPlacement', () => {
  const GAP = 16
  it('centres the panel under its button when there is room', () => {
    expect(menuPlacement(700, 560, 1440, GAP)).toEqual({ margin: -280, arrow: 0 })
  })
  it('keeps the panel 16 px inside the right edge, the arrow still on the button', () => {
    const p = menuPlacement(1300, 560, 1440, GAP)
    const left = 1300 + p.margin
    expect(left + 560).toBe(1440 - GAP)
    expect(left + 560 / 2 + p.arrow).toBe(1300)
  })
  it('keeps the panel 16 px inside the left edge', () => {
    const p = menuPlacement(200, 560, 1280, GAP)
    expect(200 + p.margin).toBe(GAP)
    expect(GAP + 280 + p.arrow).toBe(200)
  })
  it('every Accounting Body and EthioTax panel fits at 1280, 1440 and 1920 px (measured button middles)', () => {
    const middles: Record<number, number[]> = {
      1280: [318, 440, 566, 695, 850, 967, 218, 340, 467, 596, 734, 839],
      1440: [398, 520, 646, 775, 930, 1047, 298, 420, 547, 676, 814, 919],
      1920: [638, 760, 886, 1015, 1170, 1287, 538, 660, 787, 916, 1054, 1159],
    }
    for (const [room, list] of Object.entries(middles)) {
      for (const m of list) {
        for (const width of [560, 680]) {
          const left = m + menuPlacement(m, width, Number(room), GAP).margin
          expect(left).toBeGreaterThanOrEqual(GAP)
          expect(left + width).toBeLessThanOrEqual(Number(room) - GAP)
        }
      }
    }
  })
})

describe('the desktop dropdown uses menuPlacement through margin-left', () => {
  it('margin-left (which the slide-down animation does not touch), not a transform', () => {
    // QR-1 (D683): the Study panel (featured + four groups) is 760px wide, on purpose.
    expect(nav).toContain("style={{ minWidth: hasFeatured ? (colCount >= 4 ? '760px' : '680px') : colCount >= 2 ? '560px' : '280px', marginLeft: place.margin }}")
    expect(nav).toContain('className="absolute top-full left-1/2 mt-1 animate-slide-down"')
    expect(nav).not.toContain('-translate-x-1/2 mt-1 animate-slide-down')
    expect(nav).toContain('<div className="w-full flex justify-center -mb-1" style={{ transform: `translateX(${place.arrow}px)` }}>')
    expect(nav).toContain('open={isActive}')
    expect(nav).not.toContain('rightAlign')
  })
})

describe('Practice Questions menu (D464)', () => {
  it('only links that work', () => {
    expect(nav).not.toMatch(/\?type=/)
    expect(nav).not.toContain('difficulty=beginner')
    for (const gone of ["'MCQ Questions'", "'Scenario'", "'Writing'", "'All Questions'", "'Beginner'", "'Question Types'"]) expect(nav).not.toContain(gone)
    expect(nav).toContain("title: 'Practise',")
    expect(nav).toContain("{ label: 'All Question Sets', href: '/practice-questions',                            description: 'Exam-standard sets by subject — a fresh random set every session' },")
    expect(nav).toContain("{ label: 'Intermediate',      href: '/practice-questions?difficulty=intermediate' },")
    expect(nav).toContain("{ label: 'Advanced',          href: '/practice-questions?difficulty=advanced' },")
    expect(nav).toContain("if (group.title !== 'Practise') return group")
  })
})

describe('readable text', () => {
  it('no text-slate-400 left in the menus or the home page', () => {
    expect(nav).not.toContain('text-slate-400')
    expect(home).not.toContain('text-slate-400')
  })
})

describe('EthioTax phone menu and the WhatsApp button', () => {
  it('the drawer says when it is open, and the button hides then', () => {
    expect(nav).toContain("data-open={open ? 'true' : 'false'}")
    expect(read('app/globals.css')).toContain('html:has([aria-label="Mobile navigation"][data-open="true"]) #et-wa-btn {\n  display: none;\n}')
  })
})

describe('Accounting Body home page (D464)', () => {
  it('the three repeated sections are gone; the rest stays', () => {
    for (const gone of ['The Full Platform', 'Three ways Accounting Body works for you', 'const pillars', 'const howItWorks', 'const stats = [', 'getCachedPublishedArticleCount', 'getCachedPublishedQuestionCount']) expect(home).not.toContain(gone)
    // home revamp (D581): the live-jobs strip gave way to the Professional services section
    expect(home).not.toContain('New roles updated daily')
    for (const kept of ['Support for firms, finance teams and professionals', 'Choose your qualification', 'Jobs, placement and practice', '<LatestFront ']) expect(home).toContain(kept)
    expect(home).not.toContain('What our clients say') // batch 2b (D894)
  })
})
