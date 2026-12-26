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
import LeaveQuestion, { QuestionBox } from './LeaveQuestion'
import { focusGoesBack } from './leave'
import { stillAsks } from './useAsk'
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
    expect(FILES.sort()).toEqual(['ContentSearch.tsx', 'ContentStudio.tsx', 'ExplainMaker.tsx', 'LeaveQuestion.tsx', 'NotePreview.tsx', 'NotesMaker.tsx', 'SocialPoster.tsx', 'StudioTools.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'explain-view.ts', 'leave.ts', 'notes-view.ts', 'styles.ts', 'tools.ts', 'upgrade-view.ts', 'useAsk.tsx', 'video-view.ts', 'view.ts'])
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

  it('asks before leaving only when there is unsaved work and the press would leave this page; the makers stay on the page and say what they hold; the planner counts everything it would lose', () => {
    const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
    expect(asksBeforeLeaving(true, plain)).toBe(true)
    expect(asksBeforeLeaving(false, plain)).toBe(false)
    for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) expect(asksBeforeLeaving(true, { ...plain, ...other })).toBe(false)
    const row = readFileSync(path.join(FOLDER, 'StudioTools.tsx'), 'utf8')
    // MH3: the question stands on the page; the browser's own dialog is not used in the Studio's own folder (the seven
    // files below). The planner and the factory still use it once each, for a delete, on purpose.
    expect(row).toContain('if (!asksBeforeLeaving(unsaved, event)) return\n    event.preventDefault()\n    const from = event.currentTarget\n    if (ask) ask(() => window.location.assign(href), from)\n    else setLeaveTo(was => ({ href, from, n: (was?.n ?? 0) + 1 }))')
    expect(row).toContain('onClick={active ? undefined : leave(tool.href)}')
    expect(row).toContain('{leaveTo !== null && unsaved && <LeaveQuestion key={leaveTo.n} from={leaveTo.from} onStay={() => setLeaveTo(null)} onLeave={() => window.location.assign(leaveTo.href)} />}')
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
    expect(studio).toContain('const makeHeld = holdsWork({ answer, checked: checked !== null, running: isRunning(busy) })\n  const unsaved = makeHeld || Object.values(held).some(Boolean)\n')
    expect(studio).toContain('unsaved={unsaved} ask={askLeave} marks={marks} />\n      {question}\n')
    // MH3: the makers stay on the page once opened, and each reports what it holds.
    for (const part of ["{seen.includes('explain') && <div hidden={tab !== 'explain'}><ExplainMaker", "{seen.includes('video') && <div hidden={tab !== 'video'}><VideoMaker", "{seen.includes('social') && <div hidden={tab !== 'social'}><SocialPoster", "{seen.includes('notes') && (", "<div hidden={notesMode !== 'new'}><NotesMaker", "{seen.includes('notes:upgrade') && <div hidden={notesMode !== 'upgrade'}><UpgradeMaker", 'if (!held.notes) setNotesPreset(']) expect([part, studio.includes(part)]).toEqual([part, true])
    expect(studio).not.toMatch(/\{tab === '(notes|explain|video|social)' && /)
    for (const file of ['NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']) expect([file, readFileSync(path.join(FOLDER, file), 'utf8').includes('useEffect(() => { onUnsaved?.(held) }, [held, onUnsaved])')]).toEqual([file, true])
    const planner = readFileSync(path.join(process.cwd(), 'components', 'course-planner', 'CoursePlanner.tsx'), 'utf8')
    for (const part of ['unsaved={holds} ask={askLeave} />\n      {question}\n', 'const holds = unsaved || ', "(detail === null && selected === 'new' && (formChanged(form, EMPTY_FORM) || form.slug.trim() !== ''))", 'disabled={locked} onClick={() => setProposals(null)}>{W.proposalsDismiss}</button>', " || busy === 'finding' || lessonsHeld\n", 'onClick={e => orAsk(startNew, e.currentTarget)}', 'onClick={e => orAsk(() => void open(course.id), e.currentTarget)}', 'if (!found) { setSelected(null); setForm(EMPTY_FORM) }', 'const { orAsk, askLeave, question } = useAsk(holds)\n', "Object.values(source).some(v => v.trim() !== '')", "named.trim() !== ''", 'proposals.length > 0', "outside.answer.trim() !== ''", "findOutside.answer.trim() !== ''"]) expect([part, planner.includes(part)]).toEqual([part, true])
  })

  it('keeps the tool row in ONE place: the screens name no tool list of their own', () => {
    const studio = readFileSync(path.join(FOLDER, 'ContentStudio.tsx'), 'utf8')
    expect(studio).toContain('<StudioTools base={toolsBase} current={tab} onTab={openTab} unsaved={')
    expect(studio).not.toMatch(/role="tablist"|WORDING\.tab(Plan|Make|Notes|Explain|Video|Social)\b/)
    const row = readFileSync(path.join(FOLDER, 'StudioTools.tsx'), 'utf8')
    expect(row).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(|use client/)
  })
  it('MH4: the question is forgotten when nothing is unsaved any more, closes on Escape and is named by its own paragraph', () => {
    const read = (f: string) => readFileSync(f, 'utf8')
    expect(read('components/content-studio/StudioTools.tsx')).toContain('useEffect(() => { if (!unsaved) setLeaveTo(null) }, [unsaved])')
    const ask = read('components/content-studio/useAsk.tsx')
    expect(ask).toContain('useEffect(() => { if (asked !== null && !live) setAsked(null) }, [asked, live])')
    expect(ask).toContain('const question = asked !== null && live ? (\n    <LeaveQuestion key={asked.n} from={asked.from} text={asked.leave ? WORDING.leaveUnsaved : WORDING.replaceUnsaved} go={asked.leave ? WORDING.leaveGo : WORDING.replaceGo}')
    expect(read('components/course-planner/CoursePlanner.tsx')).not.toMatch(/setReplace|<LeaveQuestion/)
    const q = read('components/content-studio/LeaveQuestion.tsx')
    expect(q).toContain("if (e.key === 'Escape') { e.stopPropagation(); onStay() }")
    expect([q.includes('aria-labelledby={id}'), q.includes('<p id={id}'), q.includes('aria-label={text}')]).toEqual([true, true, false])
  })
  it('MH4: ONE question at a time, it stands only while its work is held, and the focus goes back to the pressed control', () => {
    const read = (f: string) => readFileSync(f, 'utf8')
    // The rule of "still asks": the page's own question follows the page, a part's question follows that part only.
    expect(stillAsks(null, true)).toBe(false)
    expect([stillAsks({ part: null }, true), stillAsks({ part: null }, false)]).toEqual([true, false])
    const part = (who: string) => who === 'notes'
    expect([stillAsks({ part: 'notes' }, false, part), stillAsks({ part: 'video' }, true, part), stillAsks({ part: 'video' }, true)]).toEqual([true, false, true])
    // The focus goes back only to a control that is still on the page and usable, and only when nothing else took the focus.
    const body = {}
    const on = { isConnected: true }
    expect([focusGoesBack(on, body, body), focusGoesBack(on, null, body)]).toEqual([true, true])
    expect([focusGoesBack(null, body, body), focusGoesBack({ isConnected: false }, body, body), focusGoesBack({ isConnected: true, disabled: true }, body, body), focusGoesBack(on, {}, body), focusGoesBack(body as { isConnected: boolean }, body, body)]).toEqual([false, false, false, false, false])
    const q = read('components/content-studio/LeaveQuestion.tsx')
    expect(q).toContain('const [back] = useState<Element | null>(() => from ?? (typeof document === \'undefined\' ? null : document.activeElement))')
    expect(q).toContain('if (back instanceof HTMLElement && focusGoesBack(back as HTMLElement & { disabled?: boolean }, document.activeElement, document.body)) back.focus()')
    // The frame on the server: one alertdialog named by its paragraph, the children inside it.
    const box = renderToStaticMarkup(createElement(QuestionBox, { text: WORDING.leaveStay, small: true, onStay: () => {} }, createElement('b', null, 'x')))
    expect(box).toMatch(/^<div role="alertdialog" aria-labelledby="([^"]+)" class="rounded-xl p-3"[^>]*><p id="\1" class="text-xs mb-2 text-white">Stay on this page<\/p><b>x<\/b><\/div>$/)
    // The pages: the row hands its question to the page's own; stage 4 uses the same frame, with the pressed button.
    const stage = read('components/course-planner/LessonsStage.tsx')
    expect(stage).toContain('<QuestionBox key={confirming} small from={pressed.current} onStay={() => setConfirming(null)}')
    expect(stage).not.toContain('role="alertdialog"')
    for (const act of ['again', 'remove', 'clear']) expect([act, stage.includes(`onClick={e => { pressed.current = e.currentTarget; setConfirming('${act}') }}`)]).toEqual([act, true])
  })
  it('MH4: inside a tool no work goes with no question — a choice keeps the paste, a press that replaces work asks, a new generation drops the old check', () => {
    const read = (f: string) => readFileSync(path.join(FOLDER, f), 'utf8')
    const makers = ['ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx']
    for (const file of makers) {
      const text = read(file)
      // (a) No change of a choice calls the whole clear; the line that says a result went is on the page.
      expect([file, /onChange=\{[^\n]*(?<![.\w])(clear|clearMade)\(\)/.test(text)]).toEqual([file, false])
      expect([file, text.includes("{dropped && <p className=\"rounded-xl p-3 mt-4 text-xs\" style={C.warning}>{dropped === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}")]).toEqual([file, true])
      // (c) "Generate here" takes the old check away with its result, so nothing is "held" with an empty page.
      expect([file, text.includes('    setMessage(null)\n    setResult(null)\n    setChecked(null)\n    setDropped(null)\n')]).toEqual([file, true])
      // A finished check takes the line away.
      expect([file, /setChecked\(from\)\n    setDropped\(null\)\n/.test(text)]).toEqual([file, true])
    }
    // (a) The makers with a note or a set: the choice handlers, by name.
    for (const [file, n] of [['UpgradeMaker.tsx', 2], ['ExplainMaker.tsx', 2], ['VideoMaker.tsx', 3], ['ContentStudio.tsx', 3]] as const) {
      expect([file, read(file).split(/onChange=\{[^\n]*choiceChanged\(\)/).length - 1]).toEqual([file, n])
      expect([file, read(file).includes('    const kept = answer\n    const line = droppedLine(result !== null || checked !== null, kept, dropped)\n')]).toEqual([file, true])
    }
    // Notes: every change there is a change of a choice, and it never empties the box.
    const notes = read('NotesMaker.tsx')
    const change = notes.slice(notes.indexOf('  const change = '), notes.indexOf('  // P-2 (D434)'))
    expect([change.includes('setAnswer('), change.includes('setDropped(droppedLine(result !== null || checked !== null, answer, dropped))')]).toEqual([false, true])
    // (b) No handler starts a search, opens another note or set, or empties a tool without asking first.
    for (const file of [...makers, 'SocialPoster.tsx']) {
      const lines = read(file).split('\n').filter(l => /on(Click|Pick|KeyDown)=/.test(l) && /\b(find|findSet|findOrSearch|clear|clearMade|choose|setCaption)\(/.test(l))
      const unasked = lines.filter(l => !/orAsk(Make)?\(/.test(l) && !l.includes('onPick={m => choose(m.contentId, m.title)}') && !l.includes('finder.clear(); setChosen(null); change('))
      expect([file, unasked]).toEqual([file, []])
    }
    const studio = read('ContentStudio.tsx')
    expect(studio).toContain('const startFromPlan = (row: PlanRow, from: HTMLElement) => orAskMake(() => {')
    expect(studio).toContain("const orAskMake = (run: () => void, from?: HTMLElement | null) => { if (makeHeld) askPart('make', run, from); else run() }")
    expect(studio).toContain("useAsk(unsaved, part => (part === 'make' ? makeHeld : held[part] === true))")
    for (const [tag, part] of [['ExplainMaker', 'explain'], ['VideoMaker', 'video'], ['SocialPoster', 'social'], ['UpgradeMaker', 'upgrade']]) expect([tag, studio.includes(`<${tag} ask={askOf('${part}')} `)]).toEqual([tag, true])
    for (const file of ['UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']) expect([file, read(file).includes('const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }')]).toEqual([file, true])
    // Social: one keystroke in the ID box, "Clear" and "Regenerate" ask before a caption goes.
    const social = read('SocialPoster.tsx')
    expect(social).toContain('onChange={e => { const typedNow = e.target.value; orAsk(() => {')
    expect(social).toContain("onClick={e => orAsk(() => { setCaption(''); setPosted(false); setError(null) }, e.currentTarget)}")
    // (d) A search by title words empties what it takes off the page (a paste nobody can see is not counted).
    for (const [file, call] of [['ContentStudio.tsx', 'clear()'], ['UpgradeMaker.tsx', 'clearMade()'], ['VideoMaker.tsx', 'clearMade()']]) expect([file, read(file).includes(`    if (isNoteId(what)) return find(what)\n    ${call}\n    setNote(null)\n`)]).toEqual([file, true])
    // Enter in a note or set box: its own default is stopped first — else the same key press lands on "Stay", which has just taken the focus, and the question is gone before it is read (found by the browser walk).
    for (const file of ['ContentStudio.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'ExplainMaker.tsx']) expect([file, /onKeyDown=\{e => \{ if \(e\.key === 'Enter' && [^)]*\) \{ e\.preventDefault\(\); orAsk(Make)?\(/.test(read(file))]).toEqual([file, true])
    // Explain: pressing the question already chosen does nothing (it used to empty the work).
    expect(read('ExplainMaker.tsx')).toContain('onClick={e => { if (q.id !== questionId) orAsk(() => choose(q), e.currentTarget) }}')
  })
  it('MH4: while work is held, reload and closing the tab ask in the browser, every link that leaves asks on the page, and a hidden tab is marked', () => {
    const read = (f: string) => readFileSync(path.join(FOLDER, f), 'utf8')
    const ask = read('useAsk.tsx')
    // Both listeners live only while the page holds work, and are taken away with it.
    expect(ask).toContain("  useEffect(() => {\n    if (!holds) return\n    const warn = (event: BeforeUnloadEvent) => {\n      if (leaving.current) return\n      event.preventDefault()\n      event.returnValue = ''\n    }")
    expect(ask).toContain("    window.addEventListener('beforeunload', warn)\n    document.addEventListener('click', press, true)\n    return () => {\n      window.removeEventListener('beforeunload', warn)\n      document.removeEventListener('click', press, true)\n    }\n  }, [holds, ask])")
    // A link is asked about once: the tool row asks for itself; a new tab, a download and a jump inside the page are left alone.
    expect(ask).toContain("if (!(link instanceof HTMLAnchorElement) || link.closest('[data-asks-itself]')) return")
    expect(ask).toContain("if (event.defaultPrevented || !asksBeforeLeaving(true, event) || !leavesPage(link.href, link.target, link.hasAttribute('download'), window.location.href)) return\n      event.preventDefault()\n      ask(() => window.location.assign(link.href), link, true, null)")
    // "Leave" on our own question is not asked a second time by the browser.
    expect(ask).toContain('if (asked.leave) leaving.current = true; setAsked(null); run()')
    expect(ask).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(/)
    const row = read('StudioTools.tsx')
    expect(row).toContain('<nav aria-label={WORDING.toolsLabel} data-asks-itself="" className=')
    // The mark: a dot for the eye, words for a screen reader, on a tab button only.
    const marked = renderToStaticMarkup(createElement(StudioTools, { base: '/test', current: 'plan', onTab: () => {}, marks: { notes: 'work', video: 'message' } }))
    expect(marked).toContain(`${WORDING.tabNotes}<span aria-hidden="true">•</span><span class="sr-only">${WORDING.tabHolds}</span></button>`)
    expect(marked).toContain(`${WORDING.tabVideo}<span aria-hidden="true">•</span><span class="sr-only">${WORDING.tabMessage}</span></button>`)
    expect((marked.match(/class="sr-only"/g) ?? []).length).toBe(2)
    expect(renderToStaticMarkup(createElement(StudioTools, { base: '/test', current: 'plan', onTab: () => {} }))).not.toContain('sr-only')
    // The Studio: what a tool said while its tab was not open stays "unseen" until the tab is opened.
    const studio = read('ContentStudio.tsx')
    expect(studio).toContain('const openTab = (next: StudioTab) => { see(next); setTab(next); setUnseen(u => (u[next] ? { ...u, [next]: false } : u)) }')
    expect(studio).toContain('const next = value ? (tabNow.current === where ? u[where] === true : true) : false')
    expect(studio).toContain('const marks = tabMarks(tab, { make: makeHeld, notes: held.notes === true || held.upgrade === true, explain: held.explain, video: held.video, social: held.social }, unseen)')
    for (const [file, says] of [['NotesMaker.tsx', 'message !== null || published !== null'], ['UpgradeMaker.tsx', 'message !== null || noteError !== null || published !== null'], ['ExplainMaker.tsx', 'message !== null || setError !== null || published !== null'], ['VideoMaker.tsx', 'message !== null || noteError !== null || production !== null'], ['SocialPoster.tsx', 'error !== null || idError !== null || posted']]) {
      expect([file, read(file).includes(`  const says = ${says}\n  useEffect(() => { onSays?.(says) }, [says, onSays])\n`)]).toEqual([file, true])
    }
    for (const part of ['onUnsaved={heldNotes} onSays={saysNotes}', 'onUnsaved={heldUpgrade} onSays={saysNotes}', 'onUnsaved={heldExplain} onSays={saysExplain}', 'onUnsaved={heldVideo} onSays={saysVideo}', 'onUnsaved={heldSocial} onSays={saysSocial}']) expect([part, studio.includes(part)]).toEqual([part, true])
  })
})
