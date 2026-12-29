import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ADMIN_COLORS, DATA_QUALITY_COLORS, HEALTH_COLORS, RUN_STATUS_COLORS } from './admin-theme'

// AD1: the admin can be read and used without a mouse. Measured on a full local copy: 517 words were too weak, the badge
// that says from which site a person came could not be seen at all, and 338 fields and buttons had no name.
const root = process.cwd()
const admin = readdirSync(join(root, 'app')).filter((d) => { try { return readFileSync(join(root, 'app', d, 'layout.tsx'), 'utf8').includes('requireAdmin') } catch { return false } })
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(`${dir}/${d.name}`) : d.name.endsWith('.tsx') && !d.name.includes('.test.') ? [`${dir}/${d.name}`] : []))
// AB Press is locked: its tool is not changed here.
const all = admin.flatMap((d) => [...files(`app/${d}`), ...files(`components/${d}`)]).filter((f) => !f.includes('/ab-press/'))
const read = (f: string) => readFileSync(join(root, f), 'utf8')
// A place is named by its number in the list, never by its path (the folder's name stays out of every output).
const where = (bad: string[]) => bad.map((f) => all.indexOf(f))
const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('AD1 the admin', () => {
  it('is found, with its pages and its parts', () => { expect(admin.length).toBe(1); expect(all.length).toBeGreaterThan(30) })
  it('every word colour of the theme can be read on every ground of the theme', () => {
    const words = [ADMIN_COLORS.text, ADMIN_COLORS.textMuted, ADMIN_COLORS.textDim, ADMIN_COLORS.gold, ADMIN_COLORS.danger, ADMIN_COLORS.success, ADMIN_COLORS.warning, ADMIN_COLORS.info, '#a78bfa', '#93c5fd', '#4ade80', ...Object.values(HEALTH_COLORS).map((x) => x.color), ...Object.values(DATA_QUALITY_COLORS).map((x) => x.color), ...Object.values(RUN_STATUS_COLORS).map((x) => x.color)]
    for (const w of words) for (const g of ['#080d1a', ADMIN_COLORS.bg, ADMIN_COLORS.card, '#111827']) expect(ratio(w, g), `${w} on ${g}`).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#ffffff', '#047857')).toBeGreaterThanOrEqual(4.5)
  })
  it('no word takes one of the colours that were too weak', () => {
    const weak = /(?<![\w-])color:\s*(?:[^,;}\n]*\?\s*)?['"`]#(?:64748b|475569|334155|2563eb|8b5cf6|3b82f6|ef4444|1A4731)/i
    expect(where(all.filter((f) => weak.test(read(f))))).toEqual([])
    // The second half of a choice too, and the shared part that stands on the note and question set pages.
    const second = /(?<![\w-])color:[^,;}\n]*\?[^,;}\n]*:\s*['"`]#(?:64748b|475569|334155)/i
    expect(where(all.filter((f) => second.test(read(f))))).toEqual([])
    expect(read('components/subjects/TopicPicker.tsx')).not.toMatch(/#(?:64748b|475569|334155)/i)
    expect(where(all.filter((f) => read(f).includes("background: '#059669'")))).toEqual([])
  })
  it('the site badges can be told apart and read', () => {
    const withBadge = all.filter((f) => read(f).includes('AB_BADGE_STYLE = '))
    expect(withBadge.length).toBe(3)
    for (const f of withBadge) { expect(read(f)).toMatch(/AB_BADGE_STYLE = \{[^}]*color: '#93c5fd'/); expect(read(f)).toMatch(/ET_BADGE_STYLE = \{[^}]*color: '#4ade80'/) }
  })
  it('the frame gives the lines and the soft greys the admin\'s own colours', () => {
    expect(read('app/globals.css')).toContain('.admin-shell { --border: #1a2238; background: #080d1a; }')
    expect(read('app/globals.css')).toContain('.admin-shell :is(.text-slate-400, .text-slate-500):not(.bg-white, .bg-white *) { color: #94a3b8; }')
    expect(all.filter((f) => read(f).includes('<div className="admin-shell min-h-screen flex">')).length).toBe(1)
  })
  it('no name for a screen reader is a scrap of code', () => {
    expect(where(all.filter((f) => /aria-label="[^"]*[<>{}][^"]*"/.test(read(f))))).toEqual([])
  })
  it('every list to choose from has a name', () => {
    const nameless = (s: string) => Array.from(s.matchAll(/<select\b([\s\S]*?)(?:onChange|defaultValue|className|style)=/g)).filter((m) => !/aria-label|aria-labelledby|\bid=/.test(m[1]))
    expect(where(all.filter((f) => nameless(read(f)).length > 0))).toEqual([])
  })
  it('the News desk stands in the frame like the other tools', () => { expect(read('components/news-desk/NewsDesk.tsx')).toContain('<div className="p-4 sm:p-8 max-w-5xl">\n      <StudioTools base') })
  it('a person without any name does not break the list of applications', () => {
    expect(all.filter((f) => read(f).includes("(item.firm_name || item.contact_name || '?')[0].toUpperCase()")).length).toBe(1)
  })
})
