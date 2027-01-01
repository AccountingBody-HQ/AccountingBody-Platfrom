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
import { LESSONS_WORDING } from '@/lib/course-lessons/wording'
import { ASSESSMENTS_WORDING } from '@/lib/course-assessments/wording'
import { QUALITY_WORDING } from '@/lib/course-quality/wording'
import AssessmentsStage from './AssessmentsStage'
import CoursePlanner from './CoursePlanner'
import QualityStage from './QualityStage'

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
    expect(FILES.sort()).toEqual(['AssessmentsStage.tsx', 'CorrectBox.tsx', 'CoursePlanner.tsx', 'FilesStage.tsx', 'ItemReading.tsx', 'LessonsStage.tsx', 'OwnerStep.tsx', 'QualityStage.tsx', 'assessments-view.ts', 'correct-view.ts', 'lessons-view.ts', 'owner-view.ts', 'planner-view.ts', 'quality-view.ts'])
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

  it('calls the server only through adminFetch, and only from the screen files (the planner, its stages 4, 5 and 6, and the owner\'s box)', () => {
    for (const file of ['CoursePlanner.tsx', 'LessonsStage.tsx', 'AssessmentsStage.tsx', 'QualityStage.tsx', 'OwnerStep.tsx']) {
      const screen = readFileSync(path.join(FOLDER, file), 'utf8')
      expect([file, screen.includes("from '@/lib/admin-fetch'"), /(^|[^a-zA-Z])fetch\(/.test(screen)]).toEqual([file, true, false])
    }
    for (const file of ['planner-view.ts', 'lessons-view.ts', 'assessments-view.ts', 'quality-view.ts', 'owner-view.ts', 'ItemReading.tsx']) expect([file, /(^|[^a-zA-Z])fetch\(|adminFetch\(/.test(readFileSync(path.join(FOLDER, file), 'utf8'))]).toEqual([file, false])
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
    for (const text of [W.pageTitle, W.pageIntro, W.backToCourses, W.stage1Title, W.makeCourse]) expect(html).toContain(text)
    // The hub (D1048): the Content Studio's heading and tool row stand above the planner's own heading; every tool is a link here, and this one is marked.
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect(nav.match(/href="([^"]*)"/g)).toEqual(['href="/test/content-studio"', 'href="/test/content-studio?tool=make"', 'href="/test/content-studio?tool=notes"', 'href="/test/content-studio?tool=explain"', 'href="/test/content-studio?tool=video"', 'href="/test/content-studio?tool=social"', 'href="/test/courses"', 'href="/test/news-desk"'])
    expect(nav).not.toContain('<button')
    expect(nav).toMatch(/<a [^>]*href="\/test\/courses"[^>]*aria-current="page"|<a [^>]*aria-current="page"[^>]*href="\/test\/courses"/)
    expect((nav.match(/aria-current="page"/g) ?? []).length).toBe(1)
    expect([(html.match(/<h1/g) ?? []).length, html.indexOf('<h1'), html.indexOf('</nav>') < html.indexOf(`>${W.pageTitle}</h2>`)]).toEqual([1, html.indexOf('<h1'), true])
    expect(html.indexOf('<h1')).toBeLessThan(html.indexOf('<nav'))
    // MH2: the Studio's intro (about questions and notes) is not shown on a course tool's page; the planner's own is.
    expect(html).not.toContain('Every output is checked before it is used.')
    for (const text of [W.stage2Title, W.stage3Title, W.makeDesign, W.deleteCourse, W.approveDesign]) expect(html).not.toContain(text)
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

  // ML1 (the MB3 report, list (iii) 11): the lessons tool's sentences stand under the same rule, the ones made by a function too.
  it('the lessons tool\'s wording: every text is trimmed, names no database or code, and a sentence ends as one', () => {
    const texts = Object.entries(LESSONS_WORDING).map(([key, value]) => [key, typeof value === 'function' ? (value as (...args: unknown[]) => string)('$0.15', '$0.60', 4, '$2.40', 12) : value] as [string, string])
    expect(texts.length).toBeGreaterThan(60)
    for (const [key, text] of texts) {
      expect([key, /\b(RPC|SQL|JSON|uuid|CS00[0-9]|production_jobs|Supabase|sha|fingerprint|claim)\b/.test(text), text.trim() === text]).toEqual([key, false, true])
      // A text of more than eight words is a sentence (or a heading that ends with a colon): it ends as one.
      if (text.split(' ').length > 8) expect([key, /[.?:…]$/.test(text)]).toEqual([key, true])
    }
  })

  // MB2G (FINDINGS NZZZZZZV): a waiting design holds paid and pasted work; no change discards it without a word.
  // B3b: the assessments tool's sentences stand under the same rule, the ones made by a function too.
  it('the assessments tool\'s wording: every text is trimmed, names no database or code, and a sentence ends as one', () => {
    const made: Record<string, unknown[]> = {
      lessonsMissing: [['Lesson 3: Inventory days', 'Lesson 4: Receivable days']], blockedLessons: [['Lesson 3: Inventory days']], spentAll: [21], stateOld: [true], showPromptOf: ['Terms'], waitsDesign: [9], stageHelp: ['$0.15', '$0.75', 5], designSpent: [9], unreadRecords: [2], requestsUsed: [4, 9], taxDate: ['30 November 2026'],
      staleMaking: ['$0.12'], otherVersions: [2], listTitle: [1, 3], stateMade: [9, 92], stateWaiting: [['Lesson 3: Inventory days']], makeItem: ['Terms'], makeAgain: ['Terms'], makeAgainAsk: ['Terms'], readItem: ['Terms'],
      takeAway: ['Terms'], takeAwayAsk: ['Terms'], clearAsk: [3], saved: ['Terms', 9, 92], tests: ['l1', 'o1'], working: ['Terms'], itemWaiting: ['Terms'], itemRemoved: ['Terms'], cleared: [3], question: [2], marks: [3],
    }
    const texts: [string, string][] = []
    for (const [key, value] of Object.entries(ASSESSMENTS_WORDING)) {
      if (typeof value === 'function') { expect(Object.keys(made), key).toContain(key); texts.push([key, (value as (...args: unknown[]) => string)(...made[key])]) }
      else if (typeof value === 'string') texts.push([key, value])
      else for (const [k, v] of Object.entries(value as Record<string, string>)) texts.push([`${key}.${k}`, v])
    }
    expect(texts.length).toBeGreaterThan(80)
    for (const [key, text] of texts) {
      expect([key, /\b(RPC|SQL|JSON|uuid|CS00[0-9]|production_jobs|question_sets|Supabase|sha|fingerprint|claim|undefined|null|NaN)\b/.test(text), text.trim() === text]).toEqual([key, false, true])
      if (text.split(' ').length > 8) expect([key, /[.?:…]$/.test(text)]).toEqual([key, true])
    }
  })

  it('stage 5 stands under stage 4, is told when a lesson changed, and its unsaved work holds the page', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    expect(screen).toContain("import AssessmentsStage from './AssessmentsStage'")
    expect(screen.indexOf('<AssessmentsStage ')).toBeGreaterThan(screen.indexOf('<LessonsStage '))
    expect(screen).toContain("<AssessmentsStage live={live} apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={lessonsTick + correctedTick} onHeld={setAssessmentsHeld} onChanged={() => { void loadDetail(detail.id); setItemsTick(t => t + 1) }} askAct={askAct} forget={forget} questionAt={questionAt} />")
    expect(screen).toContain('onChanged={() => { void loadDetail(detail.id); setLessonsTick(t => t + 1) }}')
    expect(screen).toContain("|| busy === 'finding' || lessonsHeld || assessmentsHeld || qualityHeld")
    const stage = readFileSync(path.join(FOLDER, 'AssessmentsStage.tsx'), 'utf8')
    expect(stage).toContain('const res = await adminFetch(`${apiBase}/assessments${query}`, init)')
    expect(stage).toContain("const held = holdsWork({ answer: outside?.answer, running: busy === 'making' })")
    // Every act that discards asks first, through the page's one question; none acts on a bare click.
    for (const act of ['assessmentBodies.cancel(', 'assessmentBodies.remove(', 'assessmentBodies.clear(', 'make(item, true)']) expect([act, stage.split(act).length - 1, stage.split(`askAct(() => void ${act.startsWith('make') ? act : `change(${act}`}`).length - 1]).toEqual([act, 1, 1])
  })

  it('stage 5 renders its title and what it waits for before a design is approved, and nothing else', () => {
    const none = () => undefined
    const html = renderToStaticMarkup(createElement(AssessmentsStage, { live: false, apiBase: '/api/x/course-planner', courseId: 'c', approved: false, locked: false, keepLocked: false, tick: 0, onHeld: none, onChanged: none, askAct: none, forget: none, questionAt: () => null }))
    expect(html).toContain(ASSESSMENTS_WORDING.stageTitle)
    expect(html).toContain('Approve a design (stage 3) and write its lessons (stage 4) to make the assessments.')
    expect(html).not.toContain('<button')
  })

  // B4: the quality review's sentences stand under the same rule, the ones made by a function too.
  it('the quality review\'s wording: every text is trimmed, names no database or code, and a sentence ends as one', () => {
    const made: Record<string, unknown[]> = {
      partWhole: [8], partLive: ['Chapters 1 to 2', 8], partAsk: ['chapter 1'], reviewPart: ['Chapters 1 to 2'],
      cannotCheck: ['Why.'], waitsDesign: [18], costs: [14], upTo: ['$0.68'], putRight: ['No source'], designSpent: [18], unreadRecords: [2], requestsUsed: [4, 18], staleMaking: ['$0.12'], lessonsTitle: [2, 5], stateFresh: ['1 May 2026'], counts: [{ supported: 4, notSupported: 1, noSource: 1, calculationWrong: 2, missed: 1, aside: 1 }], asideTitle: [2], moreFindings: [2], lowest: [3],
      checkOf: ['T'], againOf: ['T'], againAsk: ['T'], readOf: ['T'], showPromptOf: ['T'], inHand: ['T'], working: ['T'], savedClaims: ['T', 2, 1], savedReview: [3], panelTitle: ['T'], panelBy: ['m', '1 May 2026'], missedTitle: [2], unlisted: [2], borneOut: [2], sources: [['s1', 's2']], sourceLine: ['s1', 'T', 'P'], score: [3], places: [['l1', 'course']],
      openLesson: ['2', 'T'], openItem: ['a1', 'T'], signSummary: [{ notSupported: 1, noSource: 2, calculationWrong: 0, missed: 1, aside: 1, lowestScore: 3, uncited: 1 }], signAsk: ['A Person'], signedBy: ['A Person', '1 May 2026'],
      ownReady: ['Chapter 2: T'], ownPlace: [1, 9], ownNext: ['T'], ownNotOpened: [2], ownAsk: ['Chapter 2: T', 'A Person'], ownSigned: ['Chapter 2: T'], ownPublishAsk: ['Chapter 2: T'], ownDone: ['Chapter 2: T'], ownRest: ['Chapters 1 to 2', 4],
    }
    const texts: [string, string][] = []
    for (const [key, value] of Object.entries(QUALITY_WORDING)) {
      if (typeof value === 'function') { expect(Object.keys(made), key).toContain(key); texts.push([key, (value as (...args: unknown[]) => string)(...made[key])]) }
      else if (typeof value === 'string') texts.push([key, value])
      else for (const [k, v] of Object.entries(value as Record<string, string>)) texts.push([`${key}.${k}`, v])
    }
    expect(texts.length).toBeGreaterThan(100)
    for (const [key, text] of texts) {
      expect([key, /\b(RPC|SQL|JSON|uuid|CS00[0-9]|production_jobs|question_sets|Supabase|sha|fingerprint|stamp|undefined|null|NaN)\b/.test(text), text.trim() === text]).toEqual([key, false, true])
      // What stands inside a row, or names an input, is no sentence.
      if (text.split(' ').length > 8 && !['counts', 'stateUncited', 'missedTitle', 'asideTitle', 'lessonsTitle', 'borneOut'].includes(key)) expect([key, /[.?:…]$/.test(text)]).toEqual([key, true])
    }
  })

  it('stage 6 stands under stage 5, is told when a lesson or an assessment changed, and its unsaved work holds the page', () => {
    const screen = readFileSync(path.join(FOLDER, 'CoursePlanner.tsx'), 'utf8')
    expect(screen.indexOf('<QualityStage ')).toBeGreaterThan(screen.indexOf('<AssessmentsStage '))
    expect(screen).toContain("<QualityStage apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={lessonsTick + itemsTick} onHeld={setQualityHeld} onCorrected={() => setCorrectedTick(t => t + 1)} onChanged={() => { void loadDetail(detail.id) }} onView={onView} askAct={askAct} forget={forget} questionAt={questionAt} />")
    const stage = readFileSync(path.join(FOLDER, 'QualityStage.tsx'), 'utf8')
    expect(stage).toContain('const res = await adminFetch(`${apiBase}/quality${query}`, init)')
    expect(stage).toContain("const held = holdsWork({ answer: outside?.answer, running: busy === 'checking', checked: typed })")
    // Every act that replaces, ends or signs asks first, through the page's one question; none acts on a bare click.
    for (const act of ['change(qualityBodies.cancel(', 'change(qualityBodies.sign(', 'change(qualityBodies.withdraw(', 'run(s, true)', 'onShowPrompt(s, true)']) expect([act, stage.split(act).length - 1, stage.split(`askAct(() => void ${act}`).length - 1]).toEqual([act, 1, 1])
  })

  it('stage 6 renders its title and what it waits for before a design is approved, and nothing else', () => {
    const none = () => undefined
    const html = renderToStaticMarkup(createElement(QualityStage, { apiBase: '/api/x/course-planner', courseId: 'c', approved: false, locked: false, keepLocked: false, tick: 0, onHeld: none, onCorrected: none, onChanged: none, onView: none, askAct: none, forget: none, questionAt: () => null }))
    expect(html).toContain(QUALITY_WORDING.stageTitle)
    expect(html).toContain(QUALITY_WORDING.waitForDesign)
    expect(html).not.toContain('<button')
  })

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
