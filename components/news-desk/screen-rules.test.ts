// Rules for the News desk's screen source (releases D1c, ND2), the same as the Course Planner's: every visible text comes from
// the desk's wording, nothing is kept on the device, and the server is called only through adminFetch.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { studioTools } from '@/components/content-studio/tools'
import { DESK_WORDING as W } from '@/lib/news-desk/wording'
import NewsDesk from './NewsDesk'

// As components/AdminSignedOutNotice.test.ts does: the test build uses the classic JSX form.
vi.stubGlobal('React', React)

const SCREEN = readFileSync(path.join(process.cwd(), 'components', 'news-desk', 'NewsDesk.tsx'), 'utf8')
const SERVER = readFileSync(path.join(process.cwd(), 'lib', 'news-desk', 'http.ts'), 'utf8')

/** Every JSX text with a letter, and every string of words, outside imports, class names and styles. */
function strayTexts(text: string): string[] {
  const file = ts.createSourceFile('x.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), found: string[] = []
  const styled = (node: ts.Node): boolean => {
    for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
      if (ts.isImportDeclaration(at)) return true
      if (ts.isJsxAttribute(at)) return ['className', 'style', 'rel'].includes(at.name.getText())
    }
    return ts.isExpressionStatement(node.parent) && node.parent.parent === file
  }
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) { if (/[A-Za-z]/.test(node.text)) found.push(node.text.trim()) }
    else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) { if (/[A-Za-z]\s+[A-Za-z]/.test(node.text) && !styled(node)) found.push(node.text) }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('the News desk\'s screen source', () => {
  it('holds no visible text of its own, and the scanner catches one', () => {
    expect(strayTexts(SCREEN)).toEqual([])
    expect(strayTexts("const a = 'Hello there'; const b = <p className=\"text-xs mb-2\">Typed here</p>")).toEqual(['Hello there', 'Typed here'])
  })
  it('keeps nothing on the device, puts no HTML in by itself, calls the server only through adminFetch and brings no server code into the browser', () => {
    expect(SCREEN).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|dangerouslySetInnerHTML|window\.confirm/)
    expect(/(^|[^a-zA-Z])fetch\(/.test(SCREEN)).toBe(false)
    expect((SCREEN.match(/adminFetch\(/g) ?? []).length).toBe(1)
    expect(SCREEN).not.toMatch(/from '@\/lib\/(news-desk\/http|news-public|content-engine|supabase[^']*)'|process\.env/)
  })
  it('uses every sentence of its wording, on the screen or on the server', () => {
    expect(Object.keys(W).filter(k => !new RegExp(`\\bW\\.${k}\\b`).test(SCREEN + SERVER))).toEqual([])
  })
  it('asks the AI only from a press: the three calls stand in the two handlers of their buttons, each beside its cost', () => {
    for (const action of ['generate', 'facts-generate', 'proposed-generate']) expect([action, SCREEN.split(`action: '${action}'`).length - 1]).toEqual([action, 1])
    expect(SCREEN).toContain('{W.generateCost(prompt.cost)}')
    expect(SCREEN).toContain('{W.factsCost(checkCost)}')
    // The price of a check stands before its button, and for proposed words it is that of their own prompt.
    expect(SCREEN.indexOf('{W.factsCost(checkCost)}')).toBeLessThan(SCREEN.indexOf('{W.factsGenerate}</button>')); expect(SCREEN).toContain("const checkCost = ahead ? factsPrompt?.cost ?? '' : item?.factsCost ?? ''")
    // The only thing the page does by itself is to read the list; the two others move the focus.
    expect((SCREEN.match(/useEffect\(/g) ?? []).length).toBe(3)
    expect(SCREEN).toContain('useEffect(() => { void loadList() }, [loadList])')
  })
  it('renders its first view: one top heading, the tool row with this tool marked, the list, and nothing of an item', () => {
    const html = renderToStaticMarkup(createElement(NewsDesk, { apiBase: '/api/test/news', toolsBase: '/test' }))
    for (const text of [W.title, W.intro, W.listTitle, W.newOne]) expect(html).toContain(text)
    for (const text of [W.briefTitle, W.textTitle, W.editTitle, W.factsTitle, W.publishTitle]) expect(html).not.toContain(text)
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect((nav.match(/href="([^"]*)"/g) ?? []).map(h => h.slice(6, -1))).toEqual(studioTools('/test').map(t => t.href))
    expect(nav.match(/<a [^>]*aria-current="page"[^>]*>/g)?.map(a => a.includes('/test/news-desk'))).toEqual([true])
    expect([(html.match(/<h1/g) ?? []).length, html.indexOf('</nav>') < html.indexOf(`>${W.title}</h2>`)]).toEqual([1, true])
  })
})
