import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// ET-7 (side batch after BOARD #16): the /about exam captions meet the 4.5:1 contrast minimum, the unused
// NewsTicker component is retired and the release docs point to the dated proxy-check exception.

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

// WCAG relative luminance and contrast ratio.
const lin = (v: number) => {
  const x = v / 255
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const contrast = (a: number[], b: number[]) => {
  const la = lum(a)
  const lb = lum(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const tw = read('tailwind.config.ts')
const palette = (token: string) => {
  const [fam, shade] = token.split('-')
  const block = tw.match(new RegExp(fam + ':\\s*\\{([^}]*)\\}'))
  const hex = block && block[1].match(new RegExp(shade + ":\\s*'(#[0-9a-fA-F]{6})'"))
  if (!hex) throw new Error('no palette value for ' + token)
  return hex[1]
}

describe('G2: the /about exam captions are readable', () => {
  // QF-4a part 2 (D525): the Coverage cards follow the admin list — white cards
  // with the qualification's accent bar, the name in its badge text colour and
  // the caption in slate-600 (lib/study-styles.ts). The 4.5:1 rule still holds.
  const src = read('app/about/page.tsx')
  // Tailwind's own values for the badge colours the project palette does not define.
  const DEFAULTS: Record<string, string> = { 'teal-700': '#0f766e', 'red-800': '#991b1b', 'emerald-800': '#065f46', 'violet-800': '#5b21b6', 'amber-800': '#92400e', 'slate-600': '#475569' }
  const hexOf = (tok: string) => {
    const m = tok.match(/^\[(#[0-9a-fA-F]{6})\]$/)
    if (m) return m[1]
    try { return palette(tok) } catch { return DEFAULTS[tok] }
  }
  it('the caption has no reduced opacity', () => {
    expect(src).toContain('<span className="block text-xs leading-snug text-slate-600">{aboutDetail(q)}</span>')
    expect(src).not.toMatch(/opacity-\d+">\{aboutDetail/)
  })
  it('the name takes the badge text colour (the palette text-safe teal for AAT)', async () => {
    expect(src).toContain('className={`font-display text-2xl block mb-1 ${style.badgeText}`}')
    const { BADGE_COLOUR_STYLES } = await import('@/lib/study-styles')
    expect(BADGE_COLOUR_STYLES.teal.badgeText).toBe('text-teal-700')
  })
  it('every name and caption colour reaches 4.5:1 on the white card', async () => {
    const { BADGE_COLOUR_STYLES } = await import('@/lib/study-styles')
    const white = [255, 255, 255]
    const tokens = [...Object.values(BADGE_COLOUR_STYLES).map(st => st.badgeText.replace(/^text-/, '')), 'slate-600']
    expect(tokens).toHaveLength(8)
    for (const t of tokens) {
      const hex = hexOf(t)
      expect(hex, t).toMatch(/^#[0-9a-fA-F]{6}$/)
      expect(contrast(rgbOf(hex), white), t).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('G5: the unused NewsTicker component is retired', () => {
  it('the component file is gone', () => {
    expect(existsSync(join(root, 'components/layout/NewsTicker.tsx'))).toBe(false)
  })
  it('nothing in app, components or lib names it', () => {
    const files = execFileSync('git', ['ls-files', 'app', 'components', 'lib'], { encoding: 'utf8' })
      .split('\n')
      .filter((f) => /\.(tsx?|mjs|js)$/.test(f) && f !== 'lib/et-seven.test.ts' && existsSync(join(root, f)))
    expect(files.filter((f) => read(f).includes('NewsTicker')).length).toBe(0)
  })
})

describe('G6: the release docs point to the dated exception', () => {
  it('one pointer line sits directly after the "scripts never request" line', () => {
    const lines = read('docs/RELEASE.md').split('\n')
    const i = lines.findIndex((l) => l.startsWith('- Scripts never request accountingbody.com or ethiotax.com directly.'))
    expect(i).toBeGreaterThan(-1)
    expect(lines[i + 1]).toBe(
      '- One dated exception: a brief for the EthioTax proxy tidy-up may allow GET-only checks of public `ethiotax.com` addresses, as `docs/AGENT-RULES.md` (Secrets) describes. In practice the bot protection challenges those scripts too, so proofs of proxy changes come from the owner\'s browser.',
    )
  })
})
