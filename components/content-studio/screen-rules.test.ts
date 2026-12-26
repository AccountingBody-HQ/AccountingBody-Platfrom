// Rules for the Content Studio screen's source: every visible text comes from
// WORDING, content is never rendered as HTML, and nothing is kept on the device.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { LEVEL_OPTIONS, WORDING } from '@/lib/content-studio/wording'
import ContentStudio from './ContentStudio'
import LeaveQuestion from './LeaveQuestion'
import StudioTools, { asksBeforeLeaving } from './StudioTools'
import ExplainMaker from './ExplainMaker'
import NotesMaker from './NotesMaker'
import SocialPoster from './SocialPoster'
import VideoMaker from './VideoMaker'

// As components/AdminSignedOutNotice.test.ts does: the test build uses the classic JSX form.
vi.stubGlobal('React', React)

const FOLDER = path.join(process.cwd(), 'components', 'content-studio')
const FILES = readdirSync(FOLDER).filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))

/** Constants that hold class names and styles only. */
const STYLE_CONSTANTS = ['C', 'FOCUS', 'BUTTON', 'FIELD', 'CARD', 'HEADING', 'HELP']
/** Attributes whose values are class names, styles or a link's rel (never shown). */
const STYLE_ATTRIBUTES = ['className', 'style', 'rel']

const WORDING_TEXTS = new Set<string>([
  ...(Object.values(WORDING) as unknown[]).filter((v): v is string => typeof v === 'string'),
  ...LEVEL_OPTIONS.map(o => o.label),
])

function source(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(path.join(FOLDER, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

function insideStyle(node: ts.Node): boolean {
  // The 'use client' directive at the top of the file.
  if (ts.isExpressionStatement(node.parent) && node.parent.parent === node.getSourceFile()) return true
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isImportDeclaration(at)) return true
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name) && STYLE_CONSTANTS.includes(at.name.text)) return true
    if (ts.isJsxAttribute(at)) return STYLE_ATTRIBUTES.includes(at.name.getText())
  }
  return false
}

/**
 * The scanner: every string or template piece longer than 3 characters with a
 * space, and every JSX text with a letter, outside imports, style constants
 * and className/style attributes, must be a WORDING text.
 */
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

const SCREEN_FILES_FOR_LEAVE = ['StudioTools.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']

describe('the Content Studio screen source', () => {
  it('finds the screen files', () => {
    expect(FILES.sort()).toEqual(['ContentSearch.tsx', 'ContentStudio.tsx', 'ExplainMaker.tsx', 'LeaveQuestion.tsx', 'NotePreview.tsx', 'NotesMaker.tsx', 'SocialPoster.tsx', 'StudioTools.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'explain-view.ts', 'leave.ts', 'notes-view.ts', 'styles.ts', 'tools.ts', 'upgrade-view.ts', 'video-view.ts', 'view.ts'])
  })

  it('holds no visible text of its own', () => {
    for (const file of FILES) expect([file, strayTexts(source(file))]).toEqual([file, []])
  })

  it('the scanner catches a stray text', () => {
    const bad = ts.createSourceFile('x.tsx', "const a = 'Hello there'; const b = <p>Typed here</p>; const c = <p className=\"text-xs mb-2\">{WORDING.ready}</p>", ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    expect(strayTexts(bad)).toEqual(['Hello there', 'Typed here'])
  })

  it('never renders HTML and never keeps anything on the device', () => {
    for (const file of FILES) {
      const text = readFileSync(path.join(FOLDER, file), 'utf8')
      expect(text, file).not.toContain('dangerouslySetInnerHTML')
      expect(text, file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/)
    }
  })

  it('calls the server only through adminFetch', () => {
    for (const file of ['ContentSearch.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'ExplainMaker.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']) {
      const text = readFileSync(path.join(FOLDER, file), 'utf8')
      expect(text, file).toContain("from '@/lib/admin-fetch'")
      expect(text, file).not.toMatch(/(^|[^a-zA-Z])fetch\(/)
    }
    for (const file of FILES.filter(f => !['ContentSearch.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'ExplainMaker.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx'].includes(f))) {
      expect(readFileSync(path.join(FOLDER, file), 'utf8'), file).not.toMatch(/(^|[^a-zA-Z])fetch\(|adminFetch\(/)
    }
  })

  it('renders the first view with the approved texts', () => {
    const html = renderToStaticMarkup(createElement(ContentStudio, { apiBase: '/api/test/content-studio', publishUrl: '/api/test/publish', socialUrl: '/api/test/post-social', subjectsUrl: '/api/test/subjects', toolsBase: '/test' }))
    for (const text of [WORDING.pageTitle, WORDING.pageIntro, WORDING.tabPlan, WORDING.tabMake, WORDING.tabNotes, WORDING.tabExplain, WORDING.tabVideo, WORDING.tabSocial, WORDING.planTitle,
      WORDING.planSearchLabel, WORDING.planSearchHelp, WORDING.planSearchButton]) {
      expect(html).toContain(text)
    }
    // P-1: the search box, and nothing about results before a search
    expect(html).toContain('placeholder="Study note title or ID (AB-ART-…)"')
    expect(html).not.toContain(WORDING.planSearchClear)
    expect(html).not.toContain(WORDING.planNoResults)
  })

  it('renders the notes tab with the approved texts', () => {
    const html = renderToStaticMarkup(createElement(NotesMaker, { apiBase: '/api/test/content-studio', subjectsUrl: '/api/test/subjects' }))
    for (const text of [WORDING.whatToMake, WORDING.typeLabel, WORDING.topicLabel, WORDING.topicHelp, WORDING.subjectLabel, WORDING.subjectHelp,
      WORDING.levelLabel, WORDING.noteLevelHelp, WORDING.moduleLabel, WORDING.moduleNone, WORDING.sourceLabel, WORDING.sourceHelp,
      WORDING.copyPrompt, WORDING.generateHere, WORDING.pasteLabel, WORDING.checkAnswer]) {
      expect(html).toContain(text.replace(/'/g, '&#x27;'))
    }
    for (const o of WORDING.typeOptions) expect(html).toContain(`>${o.label}</option>`)
    expect(html).not.toContain(WORDING.validAsAtLabel)
  })

  it('renders the social posting tab with the approved texts (D414), and nothing to post before a caption exists', () => {
    const html = renderToStaticMarkup(createElement(SocialPoster, { socialUrl: '/api/test/post-social', apiBase: '/api/test/content-studio' }))
    for (const text of [WORDING.tabSocial, WORDING.socialHelp, WORDING.socialIdPlaceholder, WORDING.socialIdHint, WORDING.socialFacebookTitle,
      WORDING.socialIncludeLink, WORDING.socialIncludeLinkHelp, WORDING.socialGenerate, WORDING.socialLinkedInTitle, WORDING.socialLinkedInBadge,
      WORDING.socialLinkedInHelp, WORDING.socialLinkedInWait, WORDING.findButton]) {
      expect(html).toContain(text.replace(/&/g, '&amp;').replace(/'/g, '&#x27;'))
    }
    for (const text of [WORDING.socialPost, WORDING.socialRegenerate, WORDING.socialCopyLinkedIn, WORDING.socialPostAnother]) {
      expect(html).not.toContain(text.replace(/&/g, '&amp;'))
    }
  })

  it('renders the explain tab with the approved texts, and nothing to make before a set is found', () => {
    const html = renderToStaticMarkup(createElement(ExplainMaker, { apiBase: '/api/test/content-studio' }))
    for (const text of [WORDING.setBoxTitle, WORDING.setHelp, WORDING.findSet]) expect(html).toContain(text.replace(/'/g, '&#x27;'))
    for (const text of [WORDING.questionsTitle, WORDING.copyPrompt, WORDING.pasteLabel, WORDING.checkAnswer]) expect(html).not.toContain(text.replace(/'/g, '&#x27;'))
  })

  it('renders the video tab with its approved texts, and nothing to make before a note is found (MV-1)', () => {
    const html = renderToStaticMarkup(createElement(VideoMaker, { apiBase: '/api/test/content-studio' }))
    for (const text of [WORDING.noteBoxTitle, WORDING.videoHelp, WORDING.findNote]) expect(html).toContain(text.replace(/'/g, '&#x27;'))
    for (const text of [WORDING.videoLengthLabel, WORDING.copyPrompt, WORDING.pasteLabel, WORDING.checkAnswer, WORDING.productionTitle, WORDING.copyProduction]) {
      expect(html).not.toContain(`>${text.replace(/'/g, '&#x27;')}<`)
    }
  })

  // The hub (D1048, D1051): ONE tool row, in the owner's order, on the Studio and on each course tool's page.
  it('shows the eight tools in the owner\'s order: six tabs of the page, then the two course tools as links', () => {
    const props = { apiBase: '/api/test/content-studio', publishUrl: '/api/test/publish', socialUrl: '/api/test/post-social', subjectsUrl: '/api/test/subjects', toolsBase: '/test' }
    const html = renderToStaticMarkup(createElement(ContentStudio, props))
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect(nav).toContain(`aria-label="${WORDING.toolsLabel}"`)
    const labels = [WORDING.tabPlan, WORDING.tabMake, WORDING.tabNotes, WORDING.tabExplain, WORDING.tabVideo, WORDING.tabSocial, WORDING.tabCoursePlanner, WORDING.tabCourseFactory]
    const at = labels.map(l => nav.indexOf(`>${l}<`))
    expect(at.every(i => i > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect((nav.match(/<button /g) ?? []).length).toBe(6)
    expect(nav.match(/<a [^>]*href="[^"]*"/g)?.map(a => /href="([^"]*)"/.exec(a)?.[1])).toEqual(['/test/course-planner', '/test/course-factory'])
    // The open tab is marked, and only it; the page has ONE top heading.
    expect((nav.match(/aria-current="page"/g) ?? []).length).toBe(1)
    expect(nav).toMatch(new RegExp(`<button [^>]*aria-current="page"[^>]*>${WORDING.tabPlan}<`))
    expect((html.match(/<h1/g) ?? []).length).toBe(1)
    const video = renderToStaticMarkup(createElement(ContentStudio, { ...props, initialTab: 'video' }))
    expect(video).toMatch(new RegExp(`<button [^>]*aria-current="page"[^>]*>${WORDING.tabVideo}<`))
    expect((video.match(/aria-current="page"/g) ?? []).length).toBe(1)
  })

  // MH2 (FINDINGS NZZZZZZU): the entries that leave the page are told apart, and unsaved work is asked about first.
  it('sets the course tools apart, marks in the Studio the entries that leave, and shows the intro only in the Studio', () => {
    const props = { apiBase: '/api/test/content-studio', publishUrl: '/api/test/publish', socialUrl: '/api/test/post-social', subjectsUrl: '/api/test/subjects', toolsBase: '/test' }
    const nav = (html: string) => html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    const studio = nav(renderToStaticMarkup(createElement(ContentStudio, props)))
    // One divider, before the Course Planner; an arrow in each of the two links, in none of the six buttons.
    expect((studio.match(/<span aria-hidden="true"/g) ?? []).length).toBe(1)
    expect(studio.indexOf('<span aria-hidden="true"')).toBeGreaterThan(studio.indexOf(`>${WORDING.tabSocial}<`))
    expect(studio.indexOf('<span aria-hidden="true"')).toBeLessThan(studio.indexOf(WORDING.tabCoursePlanner))
    expect((studio.match(/<svg/g) ?? []).length).toBe(2)
    expect((studio.match(/<a [^>]*>[^<]*<svg[^>]*aria-hidden="true"/g) ?? []).length).toBe(2)
    expect(studio).not.toMatch(/<button [^>]*>[^<]*<svg/)
    for (const current of ['course-planner', 'course-factory'] as const) {
      const html = renderToStaticMarkup(createElement(StudioTools, { base: '/test', current }))
      expect([current, html.includes(WORDING.pageIntro), html.includes(`>${WORDING.pageTitle}</h1>`), (nav(html).match(/<svg/g) ?? []).length, (nav(html).match(/<span aria-hidden="true"/g) ?? []).length]).toEqual([current, false, true, 0, 1])
    }
    expect(renderToStaticMarkup(createElement(StudioTools, { base: '/test', current: 'video', onTab: () => {} }))).toContain(WORDING.pageIntro)
  })

  it('asks before leaving only when there is unsaved work and the press would leave this page', () => {
    const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
    expect(asksBeforeLeaving(true, plain)).toBe(true)
    expect(asksBeforeLeaving(false, plain)).toBe(false)
    for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) expect(asksBeforeLeaving(true, { ...plain, ...other })).toBe(false)
    const row = readFileSync(path.join(FOLDER, 'StudioTools.tsx'), 'utf8')
    // MH3: the question stands on the page; the browser's own dialog is not used anywhere in the Studio.
    expect(row).toContain('if (!asksBeforeLeaving(unsaved, event)) return\n    event.preventDefault()\n    setLeaveTo(href)')
    expect(row).toContain('onClick={active ? undefined : leave(tool.href)}')
    expect(row).toContain('{leaveTo !== null && unsaved && <LeaveQuestion onStay={() => setLeaveTo(null)} onLeave={() => window.location.assign(leaveTo)} />}')
    // The question itself: "stay" first and focused, both texts from WORDING, said to a screen reader as a question.
    const asked = renderToStaticMarkup(createElement(LeaveQuestion, { onStay: () => {}, onLeave: () => {} }))
    expect(asked).toContain('role="alertdialog"')
    expect(asked).toContain(WORDING.leaveUnsaved.replace(/'/g, '&#x27;'))
    expect(asked.indexOf(WORDING.leaveStay)).toBeGreaterThan(0)
    expect(asked.indexOf(WORDING.leaveStay)).toBeLessThan(asked.indexOf('>' + WORDING.leaveGo + '<'))
    expect(asked).toMatch(/<button type="button" autofocus=""[^>]*>Stay on this page<\/button>/)
    const other = renderToStaticMarkup(createElement(LeaveQuestion, { text: WORDING.replaceUnsaved, go: WORDING.replaceGo, onStay: () => {}, onLeave: () => {} }))
    expect(other).toContain(WORDING.replaceGo)
    expect(other).not.toContain('>' + WORDING.leaveGo + '<')
    for (const file of SCREEN_FILES_FOR_LEAVE) expect([file, readFileSync(path.join(FOLDER, file), 'utf8').includes('window.confirm')]).toEqual([file, false])
    // Each page says what it holds in memory only.
    const studio = readFileSync(path.join(FOLDER, 'ContentStudio.tsx'), 'utf8')
    expect(studio).toContain('unsaved={holdsWork({ answer, checked: checked !== null, running: isRunning(busy) }) || Object.values(held).some(Boolean)}')
    // MH3: the makers stay on the page once opened, and each reports what it holds.
    for (const part of ["{seen.includes('explain') && <div hidden={tab !== 'explain'}><ExplainMaker", "{seen.includes('video') && <div hidden={tab !== 'video'}><VideoMaker", "{seen.includes('social') && <div hidden={tab !== 'social'}><SocialPoster", "{seen.includes('notes') && (", "<div hidden={notesMode !== 'new'}><NotesMaker", "{seen.includes('notes:upgrade') && <div hidden={notesMode !== 'upgrade'}><UpgradeMaker", 'if (!held.notes) setNotesPreset(']) expect([part, studio.includes(part)]).toEqual([part, true])
    expect(studio).not.toMatch(/\{tab === '(notes|explain|video|social)' && /)
    for (const file of ['NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']) expect([file, readFileSync(path.join(FOLDER, file), 'utf8').includes('useEffect(() => { onUnsaved?.(held) }, [held, onUnsaved])')]).toEqual([file, true])
    const planner = readFileSync(path.join(process.cwd(), 'components', 'course-planner', 'CoursePlanner.tsx'), 'utf8')
    for (const part of ['unsaved={holds} />', 'const holds = unsaved || ', "(detail === null && selected === 'new' && formChanged(form, EMPTY_FORM))", " || busy === 'finding' || lessonsHeld\n", 'onClick={() => orAsk(startNew)}', 'onClick={() => orAsk(() => void open(course.id))}', 'if (!found) { setSelected(null); setForm(EMPTY_FORM) }', '{replace !== null && holds && <LeaveQuestion text={WORDING.replaceUnsaved} go={WORDING.replaceGo}', "Object.values(source).some(v => v.trim() !== '')", "named.trim() !== ''", 'proposals.length > 0', "outside.answer.trim() !== ''", "findOutside.answer.trim() !== ''"]) expect([part, planner.includes(part)]).toEqual([part, true])
  })

  it('keeps the tool row in ONE place: the screens name no tool list of their own', () => {
    const studio = readFileSync(path.join(FOLDER, 'ContentStudio.tsx'), 'utf8')
    expect(studio).toContain('<StudioTools base={toolsBase} current={tab} onTab={openTab} unsaved={')
    expect(studio).not.toMatch(/role="tablist"|WORDING\.tab(Plan|Make|Notes|Explain|Video|Social)\b/)
    const row = readFileSync(path.join(FOLDER, 'StudioTools.tsx'), 'utf8')
    expect(row).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(|use client/)
  })
})
