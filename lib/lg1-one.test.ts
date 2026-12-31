import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// LG-1 (owner, 22 Dec 2026): the Accounting Body logo has sharp, square edges; the favicon is the logo's own
// three square navy blocks on a white circle (LG-1b); EthioTax is left exactly as it is; the approval e-mail
// promises only what exists.
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

describe('LG-1: sharp edges for the Accounting Body logo and favicon', () => {
  const nav = read('components/layout/Navigation.tsx')
  const footer = read('components/layout/Footer.tsx')

  it('L1: the header logo is three square navy blocks, with no rounded corner', () => {
    const at = nav.indexOf('<rect x="0"  y="0" width="9" height="20" fill="#1e3a7a"/>')
    expect(at).toBeGreaterThan(-1)
    const block = nav.slice(at, at + 260)
    expect(block).toContain('<rect x="11" y="0" width="9" height="9"  fill="#1e3a7a"/>')
    expect(block).toContain('<rect x="11" y="11" width="9" height="9" fill="#1e3a7a"/>')
    expect(block).not.toMatch(/\brx=|\bry=/)
    expect(nav.match(/fill="#1e3a7a"/g)).toHaveLength(3)
  })

  it('L2: the footer logo stays square', () => {
    const at = footer.indexOf('<rect x="0"  y="0"  width="9" height="20" fill="#ffffff"/>')
    expect(at).toBeGreaterThan(-1)
    expect(footer.slice(at, at + 260)).not.toMatch(/\brx=|\bry=/)
  })

  it('L3: the favicon is the logo on a white circle: three square navy blocks, no rounded corner', () => {
    const icon = read('app/icon.svg')
    expect(icon).toContain('viewBox="0 0 32 32"')
    expect(icon.match(/<circle /g)).toHaveLength(1)
    expect(icon).toContain('<circle cx="17" cy="17" r="15" fill="#ffffff"/>')
    expect(icon.match(/<rect /g)).toHaveLength(3)
    expect(icon.match(/fill="#1e3a7a"/g)).toHaveLength(3)
    expect(icon).toContain('<g shape-rendering="crispEdges">')
    expect(icon).not.toMatch(/<path|<ellipse|<script|<style|href|url\(|\brx=|\bry=/)
  })

  it('L7: the favicon blocks keep the logo shape, sit on whole pixels and are exactly in the middle of the circle', () => {
    const icon = read('app/icon.svg')
    const num = (tag: string, name: string) => Number(new RegExp(' ' + name + '="([0-9.]+)"').exec(tag)?.[1])
    const rects = (icon.match(/<rect [^>]*>/g) ?? []).map((t) => ({ x: num(t, 'x'), y: num(t, 'y'), w: num(t, 'width'), h: num(t, 'height') }))
    expect(rects).toEqual([
      { x: 8, y: 8, w: 8, h: 18 },
      { x: 18, y: 8, w: 8, h: 8 },
      { x: 18, y: 18, w: 8, h: 8 },
    ])
    // a tab draws the icon at 16 pixels: every edge is an even unit of the 32-unit drawing, so none falls between pixels
    for (const r of rects) for (const v of [r.x, r.y, r.x + r.w, r.y + r.h]) expect(v % 2).toBe(0)
    const circle = /<circle cx="(\d+)" cy="(\d+)" r="(\d+)"/.exec(icon)
    const [cx, cy, radius] = [Number(circle?.[1]), Number(circle?.[2]), Number(circle?.[3])]
    const left = Math.min(...rects.map((r) => r.x)), right = Math.max(...rects.map((r) => r.x + r.w))
    const top = Math.min(...rects.map((r) => r.y)), bottom = Math.max(...rects.map((r) => r.y + r.h))
    expect((left + right) / 2).toBe(cx)
    expect((top + bottom) / 2).toBe(cy)
    // the circle is whole inside the drawing and every block corner is inside the circle
    expect(cx - radius).toBeGreaterThanOrEqual(0)
    expect(cx + radius).toBeLessThanOrEqual(32)
    expect(Math.hypot(right - cx, bottom - cy)).toBeLessThan(radius)
    // the same shape as the header logo: two equal columns, the gap between the two small blocks equals the gap between the columns
    expect(rects[1].x - (rects[0].x + rects[0].w)).toBe(rects[2].y - (rects[1].y + rects[1].h))
    expect(rects[0].h).toBe(rects[1].h + rects[2].h + 2)
  })

  it('L4: EthioTax is untouched: its icon file and its header and footer marks', () => {
    const et = readFileSync(join(root, 'public/ethiotax-icon.svg'))
    expect(createHash('sha256').update(et).digest('hex').slice(0, 16)).toBe('05f656f08bf33609')
    expect(nav).toContain('<path d="M16 2L4 8v8c0 7 5.4 13.5 12 15.5C22.6 29.5 28 23 28 16V8L16 2z" fill="#C9982A" stroke="#1A4731" strokeWidth="1.5" strokeLinejoin="round"/>')
    expect(footer).toContain('<path d="M16 2L4 8v8c0 7 5.4 13.5 12 15.5C22.6 29.5 28 23 28 16V8L16 2z" fill="#C9982A"/>')
  })

  it('L5: the page still names /icon.svg for Accounting Body and the EthioTax icon for EthioTax', () => {
    expect(read('app/layout.tsx')).toContain("icon: [{ url: isEthioTax ? '/ethiotax-icon.svg' : '/icon.svg' + AB_ICON_QUERY, type: 'image/svg+xml' }],")
  })

  it('L6: a changed favicon has a changed address, so a browser that kept the old one fetches the new one', () => {
    // If this drawing changes, raise the number in AB_ICON_QUERY (app/layout.tsx) and re-pin both values here.
    const icon = readFileSync(join(root, 'app/icon.svg'))
    expect(createHash('sha256').update(icon).digest('hex').slice(0, 16)).toBe('32df5743439d4d17')
    const layout = read('app/layout.tsx')
    expect(layout.match(/^const AB_ICON_QUERY = '\?v=3'$/gm)).toHaveLength(1)
    expect(layout.match(/AB_ICON_QUERY/g)).toHaveLength(3)   // FR1: the team's frame has the same icon
  })
})

describe('LG-1: the approval e-mail promises only what exists', () => {
  const api = join(root, 'app/api')
  const dir = readdirSync(api).find((d) => existsSync(join(api, d, 'notify-firm/route.ts')))
  const src = readFileSync(join(api, String(dir), 'notify-firm/route.ts'), 'utf8')

  it('M1: no agreement, signature or onboarding paperwork is promised', () => {
    expect(dir).toBeTruthy()
    expect(src).not.toMatch(/Network Partner Agreement|signature|signed copy|complete your onboarding/i)
  })

  it('M2: the approved applicant is told one true thing about what comes next', () => {
    // A1-2 (D953): the agreement the sentence waited for exists and is on the site; the e-mail names it.
    expect(src).not.toContain('We will contact you by email with the next steps.')
    expect(src.match(/Your membership is free and starts when you confirm the points in our Membership Terms;/g)).toHaveLength(1)
    expect(src).toContain('Membership brings no promise of introductions, work or income.</p>')
    expect(src).toContain('Welcome to the network.')
    expect(src).toContain('has been approved.')
  })
})
