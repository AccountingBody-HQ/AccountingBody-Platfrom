// Rules for the Course Planner screen's source, the same as the Content
// Studio's: every visible text comes from the planner's wording, content is
// never rendered as HTML, nothing is kept on the device, and the server is
// called only through adminFetch.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { PLANNER_WORDING as W } from '@/lib/course-planner/wording'
import CoursePlanner from './CoursePlanner'

// As components/AdminSignedOutNotice.test.ts does: the test build uses the classic JSX form.
vi.stubGlobal('React', React)

const FOLDER = path.join(process.cwd(), 'components', 'course-planner')
const FILES = readdirSync(FOLDER).filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
/** Attributes whose values are class names, styles or a link's rel (never shown). */
const STYLE_ATTRIBUTES = ['className', 'style', 'rel']

function wordingTexts(value: unknown, into: Set<string>): Set<string> {
  if (typeof value === 'string') into.add(value)
  else if (Array.isArray(value)) value.forEach(v => wordingTexts(v, into))
  else if (typeof value === 'object' && value !== null) Object.values(value).forEach(v => wordingTexts(v, into))
  return into
}
const WORDING_TEXTS = wordingTexts(W, new Set<string>())

function source(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(path.join(FOLDER, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

function insideStyle(node: ts.Node): boolean {
  // The 'use client' directive at the top of the file.
  if (ts.isExpressionStatement(node.parent) && node.parent.parent === node.getSourceFile()) return true
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isImportDeclaration(at)) return true
    if (ts.isJsxAttribute(at)) return STYLE_ATTRIBUTES.includes(at.name.getText())
  }
  return false
}

/** Every string or template piece longer than 3 characters with a space, and every JSX text with a letter, outside imports and style attributes, must be a wording text. */
function strayTexts(file: ts.SourceFile): string[] {
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      const text = node.text.trim()
      if (/[A-Za-z]/.test(text)) found.push(text)
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const text = node.text
      if (text.length > 3 && /\s/.test(text) && !insideStyle(node) && !WORDING_TEXTS.has(text)) found.push(text)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('the Course Planner screen source', () => {
  it('finds the screen files', () => {
    expect(FILES.sort()).toEqual(['CoursePlanner.tsx', 'LessonsStage.tsx', 'lessons-view.ts', 'planner-view.ts'])
  })

  it('holds no visible text of its own', () => {
    for (const file of FILES) expect([file, strayTexts(source(file))]).toEqual([file, []])
  })

  it('the scanner catches a stray text', () => {
    const bad = ts.createSourceFile('x.tsx', "const a = 'Hello there'; const b = <p>Typed here</p>; const c = <p className=\"text-xs mb-2\">{W.pageTitle}</p>", ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    expect(strayTexts(bad)).toEqual(['Hello there', 'Typed here'])
  })

  it('never renders HTML and never keeps anything on the device', () => {
    for (const file of FILES) {
      const text = readFileSync(path.join(FOLDER, file), 'utf8')
      expect(text, file).not.toContain('dangerouslySetInnerHTML')
      expect(text, file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/)
    }
  })

  it('calls the server only through adminFetch, and only from the screen file', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    expect(screen).toContain("from '@/lib/admin-fetch'")
    expect(screen).not.toMatch(/(^|[^a-zA-Z])fetch\(/)
    expect(readFileSync(path.join(FOLDER, 'planner-view.ts'), 'utf8')).not.toMatch(/(^|[^a-zA-Z])fetch\(|adminFetch\(/)
  })

  it('opens an outside address in a new tab without handing the page over, and only an https one', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    const links = screen.match(/<a [^>]*>/g) ?? []
    expect(links.length).toBe(2)
    for (const link of links) expect(link).toContain('target="_blank" rel="noopener noreferrer"')
    expect(readFileSync(path.join(FOLDER, 'planner-view.ts'), 'utf8').match(/\/\^https:\\\/\\\/\//g)?.length).toBe(2)
  })

  it('brings no server code into the browser', () => {
    for (const file of FILES) {
      const text = readFileSync(path.join(FOLDER, file), 'utf8')
      expect(text, file).not.toMatch(/from '@\/lib\/course-planner\/(http|making|research|plan)'/)
      expect(text, file).not.toMatch(/from '@\/lib\/content-engine'/)
      expect(text, file).not.toMatch(/supabase|process\.env/)
    }
  })

  it('renders the first view with its texts, and nothing of a course before one is opened', () => {
    const html = renderToStaticMarkup(createElement(CoursePlanner, { apiBase: '/api/test/course-planner', subjectsUrl: '/api/test/subjects', toolsBase: '/test' }))
    for (const text of [W.pageTitle, W.pageIntro, W.listTitle, W.listLoading, W.newCourse]) expect(html).toContain(text)
    // The hub (D1048): the Content Studio's heading and tool row stand above the planner's own heading; every tool is a link here, and this one is marked.
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect(nav.match(/href="([^"]*)"/g)).toEqual(['href="/test/content-studio"', 'href="/test/content-studio?tool=make"', 'href="/test/content-studio?tool=notes"', 'href="/test/content-studio?tool=explain"', 'href="/test/content-studio?tool=video"', 'href="/test/content-studio?tool=social"', 'href="/test/course-planner"', 'href="/test/course-factory"'])
    expect(nav).not.toContain('<button')
    expect(nav).toMatch(/<a [^>]*href="\/test\/course-planner"[^>]*aria-current="page"|<a [^>]*aria-current="page"[^>]*href="\/test\/course-planner"/)
    expect((nav.match(/aria-current="page"/g) ?? []).length).toBe(1)
    expect([(html.match(/<h1/g) ?? []).length, html.indexOf('<h1'), html.indexOf('</nav>') < html.indexOf(`>${W.pageTitle}</h2>`)]).toEqual([1, html.indexOf('<h1'), true])
    expect(html.indexOf('<h1')).toBeLessThan(html.indexOf('<nav'))
    // MH2: the Studio's intro (about questions and notes) is not shown on a course tool's page; the planner's own is.
    expect(html).not.toContain('Every output is checked before it is used.')
    for (const text of [W.stage1Title, W.stage2Title, W.stage3Title, W.makeDesign, W.deleteCourse, W.approveDesign]) expect(html).not.toContain(text)
  })

  // The owner's rule D1047: every AI button of the screen has the second way beside it.
  it('offers the second way beside each of the two AI tasks: the prompt to copy and the answer to paste', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    for (const name of ['showFindPrompt', 'readAnswer', 'showStepPrompt', 'checkAnswer', 'outsideFindHelp', 'outsideDesignHelp']) expect(screen, name).toContain(`W.${name}`)
    expect(screen.match(/W\.copyPrompt/g)?.length).toBe(2)
    expect(screen.match(/W\.outsideTitle/g)?.length).toBe(2)
    expect(screen).toContain('bodies.prompt(')
    expect(screen).toContain('bodies.answer(')
    expect(screen).toContain('bodies.researchPrompt(')
    expect(screen).toContain('bodies.researchAnswer(')
    expect(screen).toContain('navigator.clipboard.writeText(')
  })

  // FINDINGS NZZZZZZR C2: the second way never asks the platform's AI by itself.
  it('the second way ends with the join call, never with the loop that asks the platform\'s AI', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    const from = screen.indexOf('const showStepPrompt = async')
    const to = screen.indexOf('const onCancelDesign = async')
    expect(from).toBeGreaterThan(0)
    expect(to).toBeGreaterThan(from)
    // Everything the second way runs: showing a step's prompt and checking a pasted answer.
    const second = screen.slice(from, to)
    expect(second.match(/runDesign\(/g)).toEqual(['runDesign('])
    expect(second).toContain('runDesign(courseId, job, true)')
    expect(second).not.toContain('bodies.step(')
    // The one place that names the two calls: `step` only when the caller did not ask for the join alone.
    expect(screen.match(/bodies\.step\(/g)?.length).toBe(1)
    expect(screen).toContain('joinOnly ? bodies.join(courseId, job) : bodies.step(courseId, job)')
    // After a refused whole design the join-only call stops: it says so and gives the choice back.
    expect(screen).toMatch(/if \(joinOnly\) \{\s+fail\(W\.joinRedo\)\s+return true\s+\}/)
    expect(screen).toContain('W.designStale')
    // MB2E: the outside box says which step is due, above its prompt.
    expect(screen.indexOf('W.stepDue(detail.making.done + 1, detail.making.total)')).toBeGreaterThan(0)
    expect(screen.indexOf('W.stepDue(')).toBeLessThan(screen.indexOf("field('cp-step-prompt'"))
  })

  it('every sentence of the wording ends as a sentence or is a label, and none names a database or a code', () => {
    for (const text of Array.from(WORDING_TEXTS)) {
      expect(text, text).not.toMatch(/\b(RPC|SQL|JSON|uuid|CS00[0-9]|production_jobs|Supabase)\b/)
      expect(text.trim(), text).toBe(text)
    }
  })

  // MB2G (FINDINGS NZZZZZZV): a waiting design holds paid and pasted work; no change discards it without a word.
  it('asks before each change that would discard a part-made design, and keeps a paste that came too early', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    const body = (name: string) => { const at = screen.indexOf(`const ${name} = async`); return screen.slice(at, screen.indexOf("setBusy('", at)) }
    expect(body('onSavePlan')).toContain('if (!mayDiscard(discardedBy(detail, form))) return')
    expect(body('keepSource')).toContain('!mayDiscard(discardedBy(detail))) return false')
    expect(body('onRemoveSource')).toContain('!mayDiscard(discardedBy(detail))) return')
    expect(screen).toContain('done === 0 || window.confirm(W.discardMaking(done))')
    expect(screen).toContain('if (!pasteStays(answer.message)) setOutside(null)')
  })
})
