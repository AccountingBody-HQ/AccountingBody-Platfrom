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
const pages = [...files(folder).filter(f => !f.includes('ab-press')), ...files(join(process.cwd(), 'components/content-studio')), ...files(join(process.cwd(), 'components/course-planner'))]
const named = (f: string) => relative(folder, f)
const classes = (text: string) => Array.from(text.matchAll(/className="([^"]*)"/g), m => m[1].split(/\s+/))

describe('the admin menu on a phone', () => {
  it('is out of the way and out of reach until it is opened, and stands beside the page on a laptop as before', () => {
    expect(shell).toContain("`${menuOpen ? 'flex fixed inset-y-0 left-0 z-50 max-w-[85vw]' : 'hidden'} lg:flex lg:static")
    expect(shell).toContain('aria-expanded={menuOpen} aria-controls="admin-menu"')
    expect(shell).toMatch(/aria-label="Open the menu"[^>]*>[\s\S]*?<Menu size/)
    expect(shell.split('lg:hidden').length - 1).toBe(3)
  })
  it('closes by its button, by Escape, by a press beside it, on a link or on "Log out", when another page opens and when the window grows', () => {
    expect(shell).toContain("if (event.key === 'Escape') closeMenu()")
    expect(shell).toContain('closeButton.current?.focus()')
    expect(shell).toContain("event.target.closest('a[href],[data-leaves-page]')")
    expect(shell).toContain("window.addEventListener('click', onPress, true)")
    expect(shell).toContain('const onWidth = () => { if (!narrow.matches) closeMenu() }')
    expect(shell).toContain('useEffect(() => { setMenuOpen(false) }, [pathname])')
    expect(shell.split('onClick={closeMenu}').length - 1).toBe(2)
  })
  it('is a named dialog while it is open; the page behind is out of use and stands still, and the focus comes back however it closes', () => {
    expect(shell).toContain("role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen ? true : undefined} aria-label=\"Admin menu\"")
    expect(shell).toContain('<div inert={menuOpen} className="flex-1 flex flex-col min-w-0">')
    expect(shell).toContain("document.body.style.overflow = 'hidden'")
    expect(shell).toContain("      document.body.style.overflow = scroll\n      opener?.focus()\n    }\n  }, [menuOpen])")
    expect(shell.split('w-11 h-11').length - 1).toBe(2)
  })
})

describe('every admin page on a phone', () => {
  it('finds the pages', () => { expect(pages.length).toBeGreaterThan(45) })
  it('has a narrow edge there, and no row of more than three columns that does not say what it is on a narrow screen', () => {
    for (const f of pages) for (const c of classes(readFileSync(f, 'utf8'))) {
      if (c[0] === 'p-8') expect([named(f), c.join(' ')]).toEqual([named(f), 'a page edge that is p-4 below sm'])
      if (c.includes('grid') && c.some(x => /^grid-cols-([4-9]|1[0-2])$/.test(x))) expect([named(f), c.join(' ')]).toEqual([named(f), 'columns for a narrow screen'])
    }
  })
  it('keeps a table inside a box that moves by itself', () => {
    // The preview of a note is drawn by the site's own style, where every table of a note moves inside its box.
    for (const f of pages.filter(p => !p.endsWith('NotePreview.tsx'))) {
      const text = readFileSync(f, 'utf8'), tables = text.split('<table').length - 1
      expect([named(f), tables <= text.split('overflow-x-auto').length - 1]).toEqual([named(f), true])
    }
  })
  it('puts a header row in two lines on a narrow screen only', () => {
    for (const f of pages) for (const c of classes(readFileSync(f, 'utf8'))) if (c.includes('justify-between') && c.includes('flex-wrap') && c.includes('mb-8')) expect([named(f), c.includes('lg:flex-nowrap')]).toEqual([named(f), true])
  })
  it('writes no words in a grey that cannot be read on the dark ground, inside a condition either', () => {
    for (const f of pages) expect([named(f), readFileSync(f, 'utf8').split('\n').filter(l => !l.includes('item.icon') && /[^-]color: [^,}\n]*['"]#(?:334155|475569|64748b)['"]/.test(l))]).toEqual([named(f), []])
  })
  it('writes no words in those greys as they stand alone', () => {
    for (const f of pages) expect([named(f), readFileSync(f, 'utf8').match(/[^-]color: ?['"]#(?:334155|475569|64748b)['"]/g) ?? []]).toEqual([named(f), []])
  })
})
