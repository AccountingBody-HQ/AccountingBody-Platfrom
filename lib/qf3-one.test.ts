import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { REGION_WORDING, cleanRegions, noteSuitsMarket, toggleRegion } from './article-regions'
import { MARKETS } from './subjects-rules'
import { SUBJECTS_WORDING as W } from './subjects-wording'

// QF-3 (D532–D536): a study note's regions, and the admin word "qualification".
const ROOT = process.cwd()
// The admin folder is the one whose layout checks the session (its name is not written here).
const ADMIN = readdirSync(path.join(ROOT, 'app')).find(d =>
  existsSync(path.join(ROOT, 'app', d, 'layout.tsx')) && readFileSync(path.join(ROOT, 'app', d, 'layout.tsx'), 'utf8').includes('requireAdmin'))
function adminFile(...parts: string[]): string {
  if (!ADMIN) throw new Error('admin folder not found')
  return readFileSync(path.join(ROOT, ...parts.map(p => p.replace('<admin>', ADMIN))), 'utf8')
}

describe('regions', () => {
  it('keeps only known regions, once each, in the market order; anything else is all regions', () => {
    expect(cleanRegions(['us', 'UK-International', 'us', 'mars', 3, null])).toEqual(['uk-international', 'us'])
    expect(cleanRegions('us')).toEqual([])
    expect(cleanRegions(undefined)).toEqual([])
    expect(cleanRegions([...MARKETS].reverse())).toEqual([...MARKETS])
  })
  it('a note with no regions suits every market; a note with regions suits only those', () => {
    for (const m of MARKETS) expect(noteSuitsMarket([], m)).toBe(true)
    expect(noteSuitsMarket(null, 'us')).toBe(true)
    expect(noteSuitsMarket(['us'], 'us')).toBe(true)
    expect(noteSuitsMarket(['us'], 'uk-international')).toBe(false)
    expect(noteSuitsMarket(['uk-international', 'canada', 'australia-nz'], 'canada')).toBe(true)
  })
  it('one click: "All regions" clears; a region is added or removed', () => {
    expect(toggleRegion(['us'], 'all')).toEqual([])
    expect(toggleRegion([], 'us')).toEqual(['us'])
    expect(toggleRegion(['us'], 'us')).toEqual([])
    expect(toggleRegion(['us'], 'uk-international')).toEqual(['uk-international', 'us'])
  })
  it('names every market', () => {
    expect(Object.keys(REGION_WORDING.names)).toEqual([...MARKETS])
    expect(REGION_WORDING.all).toBe('All regions')
  })
})

describe('the admin', () => {
  it('the note editor offers the regions and saves them; the route stores only known regions', () => {
    const page = adminFile('app', '<admin>', 'articles', '[articleId]', 'page.tsx')
    expect(page).toContain("toggleRegion(d.regions, choice)")
    // TP-1 (D602): 'topics' follows the regions in both lists.
    expect(page).toContain("'labels', 'regions', 'topics',\n]")
    expect(page).toContain('>Qualification</p>')
    const route = adminFile('app', 'api', '<admin>', 'articles', '[articleId]', 'route.ts')
    expect(route).toContain("if ('regions' in sanitised) sanitised.regions = cleanRegions(sanitised.regions)")
    expect(route).toContain("'labels', 'regions', 'topics',\n]")
  })
  it('says "qualification", never "exam body", to the owner', () => {
    expect(JSON.stringify(W).toLowerCase()).not.toContain('exam bod')
    expect(W.addExamBodyButton).toBe('Add a qualification')
    expect(W.examBodiesHeading(4)).toBe('Qualifications (4)')
    for (const f of [['articles', 'import', 'page.tsx'], ['questions', 'import', 'page.tsx'], ['articles', '[articleId]', 'page.tsx'], ['AdminShell.tsx']])
      expect(adminFile('app', '<admin>', ...f)).not.toMatch(/>Exam Body<|"Exam Bodies"|exam bodies'/)
  })
})
