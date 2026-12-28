import { readFileSync, readdirSync } from 'fs'
import { join, relative } from 'path'
import { describe, expect, it } from 'vitest'

// The admin area on a phone: at 390 pixels every page was wider than the screen, because the menu took 256 of them and
// each page laid its cards out for a desk. The folder is found by its shell and never named here.
const app = join(process.cwd(), 'app')
const folder = readdirSync(app, { withFileTypes: true }).filter(d => d.isDirectory() && readdirSync(join(app, d.name)).includes('AdminShell.tsx')).map(d => join(app, d.name))[0]
const shell = readFileSync(join(folder, 'AdminShell.tsx'), 'utf8')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.tsx') ? [join(dir, d.name)] : []))
// The book factory is closed to changes, so it is left out.
const pages = [...files(folder).filter(f => !f.includes('ab-press')), join(process.cwd(), 'components/content-studio/ContentStudio.tsx'), join(process.cwd(), 'components/course-planner/CoursePlanner.tsx')]
const named = (f: string) => relative(folder, f)
const classes = (text: string) => Array.from(text.matchAll(/className="([^"]*)"/g), m => m[1].split(/\s+/))

describe('the admin menu on a phone', () => {
  it('is out of the way and out of reach until it is opened, and stands beside the page on a laptop as before', () => {
    expect(shell).toContain("`${menuOpen ? 'flex fixed inset-y-0 left-0 z-50 max-w-[85vw]' : 'hidden'} lg:flex lg:static")
    expect(shell).toContain('aria-expanded={menuOpen} aria-controls="admin-menu"')
    expect(shell).toMatch(/aria-label="Open the menu"[^>]*>[\s\S]*?<Menu size/)
    expect(shell.split('lg:hidden').length - 1).toBe(3)
  })
  it('closes by its button, by Escape, by a press beside it and when another page opens; the focus goes in and comes back', () => {
    expect(shell).toContain("if (event.key === 'Escape') closeMenu()")
    expect(shell).toContain('closeButton.current?.focus()')
    expect(shell).toContain('const closeMenu = () => { setMenuOpen(false); menuButton.current?.focus() }')
    expect(shell).toContain('useEffect(() => { setMenuOpen(false) }, [pathname])')
    expect(shell.split('onClick={closeMenu}').length - 1).toBe(2)
  })
})

describe('every admin page on a phone', () => {
  it('finds the pages', () => { expect(pages.length).toBeGreaterThan(25) })
  it('has a narrow edge there, and no row of more than three columns that does not say what it is on a narrow screen', () => {
    for (const f of pages) for (const c of classes(readFileSync(f, 'utf8'))) {
      if (c[0] === 'p-8') expect([named(f), c.join(' ')]).toEqual([named(f), 'a page edge that is p-4 below sm'])
      if (c.includes('grid') && c.some(x => /^grid-cols-([4-9]|1[0-2])$/.test(x))) expect([named(f), c.join(' ')]).toEqual([named(f), 'columns for a narrow screen'])
    }
  })
  it('keeps a table inside a box that moves by itself', () => {
    for (const f of pages) {
      const text = readFileSync(f, 'utf8'), tables = text.split('<table').length - 1
      expect([named(f), tables <= text.split('overflow-x-auto').length - 1]).toEqual([named(f), true])
    }
  })
  it('writes no words in a grey that cannot be read on the dark ground', () => {
    for (const f of pages) expect([named(f), readFileSync(f, 'utf8').match(/[^-]color: ?['"]#(?:334155|475569|64748b)['"]/g) ?? []]).toEqual([named(f), []])
  })
})
