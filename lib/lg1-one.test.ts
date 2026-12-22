import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// LG-1 (owner, 22 Dec 2026): the Accounting Body logo and favicon have sharp, square edges;
// EthioTax is left exactly as it is; the approval e-mail promises only what exists.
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

  it('L3: the favicon is a navy square with the three white blocks: no circle, no curve', () => {
    const icon = read('app/icon.svg')
    expect(icon).toContain('<rect width="32" height="32" fill="#1e3a7a"/>')
    expect(icon.match(/<rect /g)).toHaveLength(4)
    expect(icon.match(/fill="#ffffff"/g)).toHaveLength(3)
    expect(icon).not.toMatch(/<circle|<path|<ellipse|\brx=|\bry=/)
    expect(icon).toContain('viewBox="0 0 32 32"')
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
    expect(createHash('sha256').update(icon).digest('hex').slice(0, 16)).toBe('5724c0b2f6087e16')
    const layout = read('app/layout.tsx')
    expect(layout.match(/^const AB_ICON_QUERY = '\?v=2'$/gm)).toHaveLength(1)
    expect(layout.match(/AB_ICON_QUERY/g)).toHaveLength(2)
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
    expect(src.match(/We will contact you by email with the next steps\./g)).toHaveLength(1)
    expect(src).toContain('Welcome to the network.')
    expect(src).toContain('has been approved.')
  })
})
