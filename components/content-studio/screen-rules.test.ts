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
import { stillAsks, LEAVE_WAIT_MS } from './useAsk'
import StudioTools, { asksBeforeLeaving } from './StudioTools'
import ExplainMaker from './ExplainMaker'
import NotesMaker from './NotesMaker'
import SocialPoster from './SocialPoster'
import FilmMaker from './FilmMaker'
import VideoTab from './VideoTab'
import VideoMaker from './VideoMaker'

// As components/AdminSignedOutNotice.test.ts does: the test build uses the classic JSX form.
vi.stubGlobal('React', React)

const FOLDER = path.join(process.cwd(), 'components', 'content-studio')
const FILES = readdirSync(FOLDER).filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))

/** Constants that hold class names and styles only. */
const STYLE_CONSTANTS = ['C', 'FOCUS', 'BUTTON', 'FIELD', 'CARD', 'HEADING', 'HELP', 'NOTE']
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

const SCREEN_FILES_FOR_LEAVE = ['StudioTools.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'FilmMaker.tsx', 'VideoTab.tsx', 'SocialPoster.tsx']

describe('the Content Studio screen source', () => {
  it('finds the screen files', () => {
    expect(FILES.sort()).toEqual(['ContentSearch.tsx', 'ContentStudio.tsx', 'ExplainMaker.tsx', 'FilmMaker.tsx', 'KeptLine.tsx', 'LeaveQuestion.tsx', 'NotePreview.tsx', 'NotesMaker.tsx', 'PodcastDesk.tsx', 'Say.tsx', 'ShelfDesk.tsx', 'SocialPoster.tsx', 'StudioTools.tsx', 'UpgradeMaker.tsx', 'VideoLine.tsx', 'VideoMaker.tsx', 'VideoRecord.tsx', 'VideoTab.tsx', 'WaitingSteps.tsx', 'explain-view.ts', 'film-view.ts', 'kept.ts', 'leave.ts', 'notes-view.ts', 'podcast-view.ts', 'shelf-view.ts', 'styles.ts', 'tools.ts', 'upgrade-view.ts', 'useAsk.tsx', 'usePrompt.tsx', 'video-view.ts', 'view.ts'])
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
    for (const file of ['ContentSearch.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'ExplainMaker.tsx', 'UpgradeMaker.tsx', 'VideoLine.tsx', 'VideoMaker.tsx', 'VideoRecord.tsx', 'SocialPoster.tsx', 'FilmMaker.tsx', 'PodcastDesk.tsx', 'ShelfDesk.tsx', 'usePrompt.tsx']) {
      const text = readFileSync(path.join(FOLDER, file), 'utf8')
      expect(text, file).toContain("from '@/lib/admin-fetch'")
      expect(text, file).not.toMatch(/(^|[^a-zA-Z])fetch\(/)
    }
    for (const file of FILES.filter(f => !['ContentSearch.tsx', 'ContentStudio.tsx', 'NotesMaker.tsx', 'ExplainMaker.tsx', 'UpgradeMaker.tsx', 'VideoLine.tsx', 'VideoMaker.tsx', 'VideoRecord.tsx', 'SocialPoster.tsx', 'FilmMaker.tsx', 'PodcastDesk.tsx', 'ShelfDesk.tsx', 'usePrompt.tsx'].includes(f))) {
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

  it('the video tab begins with one question: from a study note, or a film from published texts; both stay once opened (C6, D2)', () => {
    const html = renderToStaticMarkup(createElement(VideoTab, { apiBase: '/api/test/content-studio' }))
    for (const text of [WORDING.videoFrom, ...WORDING.videoFromOptions.map(o => o.label), WORDING.noteBoxTitle]) expect(html).toContain(text)
    expect(html).not.toContain(WORDING.filmKindLabel)
    const tab = readFileSync(path.join(FOLDER, 'VideoTab.tsx'), 'utf8')
    for (const part of ["<div hidden={from !== 'note'}><VideoMaker ask={ask} askAct={askAct} ", "{opened && <div hidden={from !== 'film'}><FilmMaker ask={ask} ", 'onUnsaved?.(held.note || held.film || podcast)', 'onSays?.(says.note || says.film)']) expect([part, tab.includes(part)]).toEqual([part, true])
    const film = renderToStaticMarkup(createElement(FilmMaker, { apiBase: '/api/test/content-studio' }))
    for (const text of [WORDING.filmKindLabel, ...WORDING.filmKindOptions.map(o => o.label), WORDING.filmTopicLabel, WORDING.filmTextsHelp, WORDING.filmNoteLabel, WORDING.filmNewsLabel]) expect(film).toContain(text)
    // Nothing to copy, paste or make before the film and its texts are chosen.
    for (const text of [WORDING.copyPrompt, WORDING.pasteLabel, WORDING.checkAnswer, WORDING.makerTitle]) expect(film).not.toContain(text)
  })
  it('a film made for other choices than the ones now chosen is never given to the maker, and one the AI made here is asked about', () => {
    const film = readFileSync(path.join(FOLDER, 'FilmMaker.tsx'), 'utf8')
    for (const part of ['stale = checked !== null && madeFor !== key', "const usable = !running && busy === null && result?.ready === true && checked !== null && choices !== null && !stale", 'onClick={e => orAsk(() => void onGenerate(), e.currentTarget)}', "else orAsk(() => void onCheckPasted(), e.currentTarget)", 'if (live) setPrompt({ ...made, key })']) expect([part, film.includes(part)]).toEqual([part, true])
    expect((film.match(/if \(!usable \|\| !choices \|\| !checked\) return/g) ?? []).length).toBe(2)
  })

  // The hub (D1048, D1051): ONE tool row, in the owner's order, on the Studio and on each course tool's page.
  it('shows the eight tools in the owner\'s order: six tabs of the page, then Courses and the News desk as links', () => {
    const props = { apiBase: '/api/test/content-studio', publishUrl: '/api/test/publish', socialUrl: '/api/test/post-social', subjectsUrl: '/api/test/subjects', toolsBase: '/test' }
    const html = renderToStaticMarkup(createElement(ContentStudio, props))
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
    expect(nav).toContain(`aria-label="${WORDING.toolsLabel}"`)
    const labels = [WORDING.tabPlan, WORDING.tabMake, WORDING.tabNotes, WORDING.tabExplain, WORDING.tabVideo, WORDING.tabSocial, WORDING.tabCourses, WORDING.tabNewsDesk]
    const at = labels.map(l => nav.indexOf(`>${l}<`))
    expect(at.every(i => i > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect((nav.match(/<button /g) ?? []).length).toBe(6)
    expect(nav.match(/<a [^>]*href="[^"]*"/g)?.map(a => /href="([^"]*)"/.exec(a)?.[1])).toEqual(['/test/courses', '/test/news-desk'])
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
    // One divider, before Courses; an arrow in each of the two links, in none of the six buttons.
    expect((studio.match(/<span aria-hidden="true"/g) ?? []).length).toBe(1)
    expect(studio.indexOf('<span aria-hidden="true"')).toBeGreaterThan(studio.indexOf(`>${WORDING.tabSocial}<`))
    expect(studio.indexOf('<span aria-hidden="true"')).toBeLessThan(studio.indexOf(WORDING.tabCourses))
    expect((studio.match(/<svg/g) ?? []).length).toBe(2)
    expect((studio.match(/<a [^>]*>[^<]*<svg[^>]*aria-hidden="true"/g) ?? []).length).toBe(2)
    expect(studio).not.toMatch(/<button [^>]*>[^<]*<svg/)
    for (const current of ['courses', 'news-desk'] as const) {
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
    // files below). The planner still uses it once (`mayDiscard`: leaving a course with unsaved work), on purpose.
    expect(row).toContain('if (!asksBeforeLeaving(unsaved, event)) return\n    event.preventDefault()\n    const from = event.currentTarget\n    if (ask) ask(() => window.location.assign(href), from)\n    else setLeaveTo(was => ({ href, from, n: (was?.n ?? 0) + 1 }))')
    expect(row).toContain('onClick={active ? undefined : leave(tool.href)}')
    expect(row).toContain('{leaveTo !== null && unsaved && <LeaveQuestion key={leaveTo.n} from={leaveTo.from} onStay={() => setLeaveTo(null)} onLeave={() => window.location.assign(leaveTo.href)} />}')
    // The question itself: "stay" first and focused, both texts from WORDING, said to a screen reader as a question.
    const asked = renderToStaticMarkup(createElement(LeaveQuestion, { onStay: () => {}, onLeave: () => {} }))
    expect(asked).toContain('role="group"')
    expect(asked).not.toMatch(/alertdialog|aria-modal/)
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
    expect(studio).toContain('const makeHeld = holdsWork({ answer, checked: checked !== null, running: isRunning(busy) })\n  const partHeld = paid.any || opinion !== null\n  const unsaved = makeHeld || partHeld || Object.values(held).some(Boolean)\n')
    expect(studio).toContain('unsaved={unsaved} ask={askLeave} marks={marks} />\n      {question}\n')
    // MH3: the makers stay on the page once opened, and each reports what it holds.
    for (const part of ["{seen.includes('explain') && <div hidden={tab !== 'explain'}><ExplainMaker", "{seen.includes('video') && <div hidden={tab !== 'video'}><VideoTab", "{seen.includes('social') && <div hidden={tab !== 'social'}><SocialPoster", "{seen.includes('notes') && (", "<div hidden={notesMode !== 'new'}><NotesMaker", "{seen.includes('notes:upgrade') && <div hidden={notesMode !== 'upgrade'}><UpgradeMaker", 'if (!held.notes) setNotesPreset(']) expect([part, studio.includes(part)]).toEqual([part, true])
    expect(studio).not.toMatch(/\{tab === '(notes|explain|video|social)' && /)
    for (const file of ['NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'FilmMaker.tsx']) expect([file, readFileSync(path.join(FOLDER, file), 'utf8').includes('const holdsPaid = held || paid.any\n  useEffect(() => { onUnsaved?.(holdsPaid) }, [holdsPaid, onUnsaved])')]).toEqual([file, true])
    expect(readFileSync(path.join(FOLDER, 'SocialPoster.tsx'), 'utf8')).toContain('useEffect(() => { onUnsaved?.(held) }, [held, onUnsaved])')
    const planner = readFileSync(path.join(process.cwd(), 'components', 'course-planner', 'CoursePlanner.tsx'), 'utf8')
    for (const part of ['unsaved={holds} ask={askLeave} />\n      {question}\n', 'const holds = unsaved || ', "(detail === null && selected === 'new' && (formChanged(form, EMPTY_FORM) || form.slug.trim() !== ''))", 'disabled={locked} onClick={e => orAskPaid(() => setProposals(null), e.currentTarget)}>{W.proposalsDismiss}</button>', " || busy === 'finding' || lessonsHeld || assessmentsHeld || qualityHeld || filesHeld\n", 'if (!found) { setSelected(null); setForm(EMPTY_FORM); setMessage(', 'const { askLeave, askAct, forget, question, questionAt } = useAsk(holds)\n', "Object.values(source).some(v => v.trim() !== '')", "named.trim() !== ''", 'proposals.length > 0', "outside.answer.trim() !== ''", "findOutside.answer.trim() !== ''"]) expect([part, planner.includes(part)]).toEqual([part, true])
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
    expect(ask).toContain('const box = asked !== null && live ? (\n    <LeaveQuestion key={asked.n} from={asked.from} text={asked.words?.text ?? (asked.leave ? WORDING.leaveUnsaved : WORDING.replaceUnsaved)} go={asked.words?.go ?? (asked.leave ? WORDING.leaveGo : WORDING.replaceGo)}')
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
    // The frame on the server: one group named by its paragraph, the children inside it.
    const box = renderToStaticMarkup(createElement(QuestionBox, { text: WORDING.leaveStay, small: true, onStay: () => {} }, createElement('b', null, 'x')))
    expect(box).toMatch(/^<div role="group" aria-labelledby="([^"]+)" class="rounded-xl p-3"[^>]*><p id="\1" class="text-xs mb-2 text-white">Stay on this page<\/p><b>x<\/b><\/div>$/)
    // ML1 (the MH4 report, point 9): stage 4 and the planner's inline confirms ask through the page's ONE question — no box and no state of their own.
    const stage = read('components/course-planner/LessonsStage.tsx')
    const planner = read('components/course-planner/CoursePlanner.tsx')
    for (const [name, text] of [['stage', stage], ['planner', planner]] as const) expect([name, /QuestionBox|LeaveQuestion|role="(alertdialog|group)"|[cC]onfirming|window\.confirm\(W\.(delete|replace|approve)/.test(text)]).toEqual([name, false])
    expect((stage.match(/askAct\(/g) ?? []).length).toBe(5)
    expect((planner.match(/askAct\(/g) ?? []).length).toBe(6)
    // A question about an act stands whatever the page holds; one about work follows the work.
    expect([stillAsks({ part: null, act: true }, false), stillAsks({ part: null, act: false }, false), stillAsks({ part: null }, false)]).toEqual([true, false, false])
    // The same one question, drawn where the page puts it: under the tool row (no place) or at the act (its place).
    const ask = read('components/content-studio/useAsk.tsx')
    expect(ask).toContain('const question = asked !== null && asked.place === null ? box : null')
    expect(ask).toContain('const questionAt = (place: string): ReactNode => { if (asked === null || asked.place !== place) return null; shown.current = true; return box }')
    expect(ask).toContain('const forget = useCallback((places?: readonly string[]) => setAsked(a => (a !== null && a.act && (places === undefined || (a.place !== null && places.includes(a.place))) ? null : a)), [])')
    // Its own words: the keeping button first and focused with ITS label; a deleting "go" is shown as one; never off (no `disabled` in the frame).
    const own = renderToStaticMarkup(createElement(LeaveQuestion, { text: 'T?', go: 'Yes, delete', stay: 'Keep it', danger: true, small: true, onStay: () => {}, onLeave: () => {} }))
    expect(own).toMatch(/^<div role="group" aria-labelledby="[^"]+" class="rounded-xl p-3"[^>]*><p [^>]*>T\?<\/p><div class="flex items-center gap-2 flex-wrap"><button type="button" autofocus=""[^>]*>Keep it<\/button><button type="button"[^>]*>Yes, delete<\/button><\/div><\/div>$/)
    expect(read('components/content-studio/LeaveQuestion.tsx')).not.toMatch(/disabled=/)
    // After a CONFIRMED act the focus goes to a named place when the pressed control is off or gone.
    expect(read('components/content-studio/LeaveQuestion.tsx')).toContain("else if (after && (document.activeElement === null || document.activeElement === document.body)) document.getElementById(after)?.focus()")
  })
  it('MH4 and ML1: inside a tool — a change of choice keeps the paste and a result the AI made; a press that opens something else asks; the line and the stale note are worked out when the page is drawn', () => {
    const read = (f: string) => readFileSync(path.join(FOLDER, f), 'utf8')
    const makers = ['ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx']
    for (const file of makers) {
      const text = read(file)
      // (a) No change of a choice calls the whole clear; the line that says a result went is on the page.
      expect([file, /onChange=\{[^\n]*(?<![.\w])(clear|clearMade)\(\)/.test(text)]).toEqual([file, false])
      expect([file, text.includes("{droppedNow(dropped, answer) && <p className=\"rounded-xl p-3 mt-4 text-xs\" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}")]).toEqual([file, true])
      expect([file, text.includes('{stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}')]).toEqual([file, true])
      // (c) Once "Generate here" RUNS it takes the old check away with its result, so nothing is "held" with an empty page. ML1: over a result the AI made, the press asks before it runs (the test below).
      expect([file, text.includes('    setMessage(null)\n    setResult(null)\n    setChecked(null)\n    setDropped(null)\n')]).toEqual([file, true])
      // A finished check takes the line away.
      expect([file, /setChecked\(from\)\n    setDropped\(null\)\n    setMadeFor\(choiceNow\)\n/.test(text)]).toEqual([file, true])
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
    // (b) No handler that starts a search for ANOTHER note or set, opens one, or empties a tool does so without asking first. (Notes' own Find only changes a choice: it is asked about nowhere and loses nothing.)
    for (const file of [...makers, 'SocialPoster.tsx']) {
      const lines = read(file).split('\n').filter(l => /on(Click|Pick|KeyDown)=/.test(l) && /\b(find|findSet|findOrSearch|clear|clearMade|choose|setCaption)\(/.test(l))
      const unasked = lines.filter(l => !/orAsk(Make)?\(/.test(l) && !l.includes('onPick={m => choose(m.contentId, m.title)}') && !l.includes('finder.clear(); setChosen(null); change('))
      expect([file, unasked]).toEqual([file, []])
    }
    const studio = read('ContentStudio.tsx')
    expect(studio).toContain('const startFromPlan = (row: PlanRow, from: HTMLElement) => orAskMake(() => {')
    expect(studio).toContain("const orAskMake = (run: () => void, from?: HTMLElement | null) => { if (opinion !== null && from) askAct(run, from, answer.trim() === '' ? opinionWords() : { text: `${partWords('make').text} ${WORDING.opinionGoesToo}`, go: WORDING.replaceGo }); else if (makeHeld) askOf('make')(run, from); else run() }")
    expect(studio).toContain("useAsk(unsaved, part => (part === 'make' ? makeHeld : held[part] === true))")
    for (const [tag, part] of [['ExplainMaker', 'explain'], ['VideoTab', 'video'], ['SocialPoster', 'social'], ['UpgradeMaker', 'upgrade']]) expect([tag, studio.includes(`<${tag} ask={askOf('${part}')} `)]).toEqual([tag, true])
    for (const file of ['UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx', 'SocialPoster.tsx']) expect([file, read(file).includes('const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }')]).toEqual([file, true])
    // Social: one keystroke in the ID box, "Clear" and "Regenerate" ask before a caption goes.
    const social = read('SocialPoster.tsx')
    expect(social).toContain('onChange={e => { const typedNow = e.target.value; orAsk(() => {')
    expect(social).toContain("onClick={e => orAsk(() => { setCaption(''); setPosted(false); setError(null) }, e.currentTarget)}")
    // (d) A search by title words empties what it takes off the page (a paste nobody can see is not counted).
    for (const [file, call] of [['ContentStudio.tsx', 'clear()'], ['UpgradeMaker.tsx', 'clearMade()'], ['VideoMaker.tsx', 'clearMade()']]) expect([file, read(file).includes(`    if (isNoteId(what)) return find(what)\n    ${call}\n    setNote(null)\n`)]).toEqual([file, true])
    // Enter in a note or set box: its own default is stopped first — else the same key press lands on "Stay", which has just taken the focus, and the question is gone before it is read (found by the browser walk).
    for (const file of ['ContentStudio.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'ExplainMaker.tsx']) expect([file, /onKeyDown=\{e => \{ if \(e\.key === 'Enter' && [^{]*\) \{ e\.preventDefault\(\); orAsk(Make)?\(/.test(read(file))]).toEqual([file, true])
    // Explain: pressing the question already chosen does nothing (it used to empty the work).
    expect(read('ExplainMaker.tsx')).toContain('onClick={e => { if (q.id !== questionId) orAsk(() => choose(q), e.currentTarget) }}')
  })
  it('ML1: a result the AI made here is asked about before it goes, stays (unpublishable) at a change of choice, and nothing can change under a running call', () => {
    const read = (f: string) => readFileSync(path.join(FOLDER, f), 'utf8')
    const makers = ['ContentStudio.tsx', 'NotesMaker.tsx', 'UpgradeMaker.tsx', 'ExplainMaker.tsx', 'VideoMaker.tsx']
    for (const file of makers) {
      const text = read(file)
      // The MH4 report's first line: "Generate here" (and a check of a paste) over a result the AI made asks first.
      expect([file, text.includes('onClick={e => orAskMade(() => void onGenerate(), e.currentTarget)}>')]).toEqual([file, true])
      expect([file, text.includes("onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>")]).toEqual([file, true])
      expect([file, /onClick=\{\(\) => void on(Generate|CheckPasted)\(\)\}/.test(text)]).toEqual([file, false])
      expect([file, text.includes('{ text: WORDING.replaceMade, go: WORDING.replaceMadeGo }')]).toEqual([file, true])
      // A change of choice keeps it; the page then says it is stale and Publish (or the production copy) is off.
      expect([file, text.includes(file === 'VideoMaker.tsx' ? "    if (madeHere(checked)) { setMessage(null); setCopyState('idle'); dropMade(); return }\n" : "    if (madeHere(checked)) { setMessage(null); setCopyState('idle'); return }\n")]).toEqual([file, true])
      expect([file, text.includes('  const stale = isStale(checked, madeFor, choiceNow)\n')]).toEqual([file, true])
      expect([file, /disabled=\{stale \|\| !can(Publish\w*|MakeProduction)\(state\)\}/.test(text), /    if \(stale \|\| /.test(text)]).toEqual([file, true, true])
      // No choice can change under a call that makes something: every control that changes one is off while it runs.
      const choiceLines = text.split('\n').filter(l => /onChange=/.test(l) && /choiceChanged\(\)|(?<![.\w])change\(\{/.test(l))
      expect([file, choiceLines.length > 0, choiceLines.filter(l => !/disabled=\{[^}]*running[^}]*\}/.test(l))]).toEqual([file, true, []])
    }
    // Enter or "Find" with an EMPTY box asks nothing and starts nothing.
    for (const [file, box] of [['ContentStudio.tsx', 'noteInput'], ['UpgradeMaker.tsx', 'typed'], ['VideoMaker.tsx', 'typed'], ['ExplainMaker.tsx', 'typed']]) {
      const text = read(file)
      expect([file, text.includes(`${box}.trim() !== '') { e.preventDefault(); orAsk`)]).toEqual([file, true])
      expect([file, new RegExp(`disabled=\\{busy !== null \\|\\| (finder\\.searching \\|\\| )?${box}\\.trim\\(\\) === ''\\}`).test(text)]).toEqual([file, true])
    }
    // A pick from the matches hands its pressed button to the question, so the focus can go back to it.
    expect(read('ContentSearch.tsx')).toContain('onClick={e => onPick(m, e.currentTarget)}>')
    for (const file of ['ContentStudio.tsx', 'UpgradeMaker.tsx', 'VideoMaker.tsx', 'ExplainMaker.tsx']) expect([file, /onPick=\{\(m, from\) => orAsk(Make)?\(\(\) => \{[^\n]*\}, from\)\} \/>/.test(read(file))]).toEqual([file, true])
    // Make: the second-opinion paste is the owner's own text and stays at a change of choice.
    const studio = read('ContentStudio.tsx')
    expect(studio).toContain('    const keptReview = reviewPaste\n')
    expect(studio).toContain('    setAnswer(kept)\n    setReviewPaste(keptReview)\n')
    // A question asked by ONE tool names it; Notes asks through the page's one question too.
    expect(studio).toContain("const partWords = (part: string): AskWords => ({ text: WORDING.replacePart(toolLabel(part === 'upgrade' ? 'notes' : (part as StudioTab))), go: WORDING.replaceGo })")
    expect(studio).toContain('const askOf = (part: string): Ask => (run, from, words) => askPart(part, run, from, words ?? partWords(part))')
    expect(studio).toContain("ask={askOf('notes')} onUnsaved={heldNotes} onSays={saysNotes} />")
    // The frame of the question is the only thing called QuestionBox.
    expect(read('ExplainMaker.tsx')).not.toMatch(/\bQuestionBox\b/)
    // After "Leave" the browser's question is armed again if the page is still there.
    expect(LEAVE_WAIT_MS).toBeGreaterThanOrEqual(2000)
    expect(LEAVE_WAIT_MS).toBeLessThanOrEqual(10000)
  })
  it('ML1: a control that leaves the page by code (the admin shell\'s "Log out") asks too while work is held', () => {
    const ask = readFileSync(path.join(FOLDER, 'useAsk.tsx'), 'utf8')
    // The press is stopped before the page's own handler sees it, and made again when "Leave" is pressed.
    expect(ask).toContain("const act = event.target instanceof Element ? event.target.closest('[data-leaves-page]') : null")
    expect(ask).toContain('if (act instanceof HTMLElement) {\n        if (passing.current || event.button !== 0) return\n        event.preventDefault()\n        event.stopPropagation()\n        ask(() => { passing.current = true; try { act.click() } finally { passing.current = false } }, act, true, null)\n        return\n      }')
    const admin = readdirSync(path.join(process.cwd(), 'app'), { withFileTypes: true }).filter(d => d.isDirectory() && readdirSync(path.join(process.cwd(), 'app', d.name)).includes('AdminShell.tsx')).map(d => d.name)
    expect(admin.length).toBe(1)
    const shell = readFileSync(path.join(process.cwd(), 'app', admin[0], 'AdminShell.tsx'), 'utf8')
    expect(shell).toContain('<button data-leaves-page="" onClick={handleLogout}')
    // It is the shell's only step made by code.
    expect((shell.match(/router\.(push|replace|back)\(|location\.(assign|replace|href)/g) ?? []).length).toBe(1)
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
    expect(ask).toContain('if (asked.leave) { leaving.current = true; window.setTimeout(() => { leaving.current = false }, LEAVE_WAIT_MS) } setAsked(null); run()')
    expect(ask).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(/)
    const row = read('StudioTools.tsx')
    expect(row).toContain('<nav aria-label={WORDING.toolsLabel} data-asks-itself="" className=')
    // The mark: a sign for the eye and, AFTER A COMMA, words for a screen reader (ML1: the name used to run into the words), on a tab button only.
    const marked = renderToStaticMarkup(createElement(StudioTools, { base: '/test', current: 'plan', onTab: () => {}, marks: { notes: 'work', video: 'message', social: 'both' } }))
    expect(marked).toContain(`${WORDING.tabNotes}<span aria-hidden="true">•</span><span class="sr-only">, ${WORDING.tabHolds}</span></button>`)
    expect(marked).toContain(`${WORDING.tabVideo}<span aria-hidden="true">!</span><span class="sr-only">, ${WORDING.tabMessage}</span></button>`)
    expect(marked).toContain(`${WORDING.tabSocial}<span aria-hidden="true">•!</span><span class="sr-only">, ${WORDING.tabBoth}</span></button>`)
    expect((marked.match(/class="sr-only"/g) ?? []).length).toBe(3)
    expect(renderToStaticMarkup(createElement(StudioTools, { base: '/test', current: 'plan', onTab: () => {} }))).not.toContain('sr-only')
    // The Studio: what a tool said while its tab was not open stays "unseen" until the tab is opened.
    const studio = read('ContentStudio.tsx')
    // ML1: kept per PART (the Notes tab's two forms have their own keys); what the part on screen has said is seen.
    expect(studio).toContain("const shown = tab === 'notes' ? (notesMode === 'upgrade' ? 'upgrade' : 'notes') : tab")
    expect(studio).toContain('const next = value ? (shownNow.current === part ? u[part] === true : true) : false')
    expect(studio).toContain('useEffect(() => { setUnseen(u => (u[shown] ? { ...u, [shown]: false } : u)) }, [shown])')
    expect(studio).toContain("{notesMode !== m && <Mark mark={markOf(held[m === 'new' ? 'notes' : 'upgrade'], unseen[m === 'new' ? 'notes' : 'upgrade'])} />}")
    expect(studio).toContain('const marks = tabMarks(tab, { make: makeHeld || partHeld, notes: held.notes === true || held.upgrade === true, explain: held.explain, video: held.video, social: held.social }, { ...unseen, notes: unseen.notes === true || unseen.upgrade === true })')
    for (const [file, says] of [['NotesMaker.tsx', 'message !== null || promptError !== null || published !== null'], ['UpgradeMaker.tsx', 'message !== null || promptError !== null || noteError !== null || published !== null'], ['ExplainMaker.tsx', 'message !== null || promptError !== null || setError !== null || published !== null'], ['VideoMaker.tsx', 'message !== null || promptError !== null || orderError !== null || noteError !== null || production !== null || saved || ordered'], ['SocialPoster.tsx', 'error !== null || idError !== null || posted']]) {
      expect([file, read(file).includes(`  const says = ${says}\n  useEffect(() => { onSays?.(says) }, [says, onSays])\n`)]).toEqual([file, true])
    }
    for (const part of ['onUnsaved={heldNotes} onSays={saysNotes}', 'onUnsaved={heldUpgrade} onSays={saysUpgrade}', 'onUnsaved={heldExplain} onSays={saysExplain}', 'onUnsaved={heldVideo} onSays={saysVideo}', 'onUnsaved={heldSocial} onSays={saysSocial}']) expect([part, studio.includes(part)]).toEqual([part, true])
  })
})
