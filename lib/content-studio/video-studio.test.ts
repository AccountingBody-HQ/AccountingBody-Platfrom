// MV-1 (D419, D427): the "Video and podcast" tab's server side. The prompt is
// written from the published note itself; the check and the production prompt
// re-run the gate on the server and store nothing; EthioTax notes are parked.
import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { episodeOutput } from '@/lib/content-engine/fixtures/episode'
import { SCRIPT_SCENES, scriptOutput } from '@/lib/content-engine/fixtures/outputs'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'
import { MAX_OUTPUT_TOKENS_SCRIPT } from './config'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import {
  END_CARD,
  HONEST_LINE,
  aboutMinutes,
  fileStemOf,
  kitScript,
  episodeFile,
  episodePreview,
  guestOf,
  makerFile,
  parseVideoChoices,
  parseVoice,
  productionPrompt,
  SERIES_NAMES,
  seriesOf,
  spokenSeconds,
  taggedLink,
  videoBrief,
} from './video'
import { COVER_KIT_PY, COVER_KIT_SHA16, VIDEO_KIT_EXAMPLE, VIDEO_KIT_PY, VIDEO_KIT_SHA16 } from './video-kit'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, ai: [] as number[], aiOk: true }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('./ai', () => ({ askAi: async (_t: string, max: number) => { state.ai.push(max); return state.aiOk ? { ok: true, text: 'RAW' } : { ok: false } } }))

import { FIELDS, handleCheck, handleGenerate, handlePrompt } from './http'

const ET_ROW = { ...NOTE_ROW, content_id: 'AB-ART-00045', slug: 'invented-ethiopian-note', canonical_owner: 'ethiotax', show_on_sites: ['et'] }
const BASE = { noteId: NOTE_ROW.content_id, level: 'aat', videoLength: 'standard' }
const NOTE = noteOf(NOTE_ROW)

function compiledFor(choices = { level: 'aat' as const, videoLength: 'standard' as const }, note = NOTE): CompiledPrompt {
  const made = videoBrief(note, choices)
  if (!made.ok) throw new Error(made.message)
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

const answer = () => JSON.stringify(scriptOutput(compiledFor()))

async function call(handler: (r: NextRequest) => Promise<NextResponse>, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.ai = []
  state.aiOk = true
  db = fakeWriteDb({ articles: [{ ...NOTE_ROW }, { ...TAX_ROW }, { ...ET_ROW }], question_sets: [] })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the video choices and brief', () => {
  it('reads only a known level, length and voice', () => {
    expect(parseVideoChoices({ level: 'acca', videoLength: 'deep' })).toEqual({ level: 'acca', videoLength: 'deep' })
    expect(parseVideoChoices({ level: 'acca', videoLength: 'long' })).toBeNull()
    expect(parseVideoChoices({ level: 'x', videoLength: 'short' })).toBeNull()
    expect(parseVideoChoices({ level: 'acca', videoLength: 'short', validAsAt: 7 })).toBeNull()
    expect(parseVoice('bm_fable')).toBe('bm_fable')
    expect(parseVoice('am_adam')).toBeNull()
  })

  it('writes the lesson from the note itself, at the chosen length', () => {
    const made = videoBrief(NOTE, { level: 'aat', videoLength: 'short' })
    if (!made.ok) throw new Error(made.message)
    expect(made.brief).toEqual({
      contentType: 'lesson-script', topic: NOTE.title, level: 'aat', subject: 'financial-accounting', jurisdiction: 'uk-ifrs',
      source: { contentId: NOTE.contentId, title: NOTE.title, slug: NOTE.slug, html: NOTE.html }, videoLength: 'short',
    })
  })

  it('asks a tax note for its date, and parks EthioTax notes (D419)', () => {
    const tax = noteOf(TAX_ROW)
    expect(videoBrief(tax, { level: 'acca', videoLength: 'standard' })).toEqual({ ok: false, message: WORDING.validAsAtNeeded })
    const dated = videoBrief(tax, { level: 'acca', videoLength: 'standard', validAsAt: '2026-04-06' })
    expect(dated.ok && dated.brief.validAsAt).toBe('2026-04-06')
    expect(videoBrief({ ...NOTE, home: 'ethiotax.com' }, { level: 'acca', videoLength: 'standard' })).toEqual({ ok: false, message: WORDING.videoEthioTaxParked })
  })
})

describe('the production prompt (MV-1b, D428: the kit, the checked script and the fixed steps)', () => {
  const output = scriptOutput(compiledFor())
  const text = productionPrompt(output, NOTE, 'af_heart', 'standard')
  const between = (name: string) => text.slice(text.indexOf(`=====BEGIN ${name}=====\n`) + `=====BEGIN ${name}=====\n`.length, text.indexOf(`\n=====END ${name}=====`))

  it('names the lesson, the source note, the voice and the four deliverables', () => {
    expect(text).toContain('Title: How to record and reverse an accrual')
    expect(text).toContain('Written from the published study note "Accruals at a small manufacturer": https://accountingbody.com/study/financial-accounting/invented-accruals-note')
    expect(text).toContain(`Length: about 4 to 7 minutes. ${SCRIPT_SCENES.length} scenes, then the fixed end card.`)
    expect(text).toContain('Voice: American, woman (Heart) · for American exams (Kokoro voice "af_heart").')
    expect(text).toContain('- python3 abkit.py voice script.json af_heart')
    expect(text).toContain('DELIVERABLES: give me how-to-record-and-reverse-an-accrual.mp4, how-to-record-and-reverse-an-accrual.srt, how-to-record-and-reverse-an-accrual-thumbnail.png and how-to-record-and-reverse-an-accrual-upload-pack.txt.')
  })

  it('carries the tested kit byte for byte, with its pinned fingerprint', () => {
    expect(between('abkit.py')).toBe(VIDEO_KIT_PY.trimEnd())
    expect(createHash('sha256').update(VIDEO_KIT_PY).digest('hex').slice(0, 16)).toBe(VIDEO_KIT_SHA16)
    expect(VIDEO_KIT_SHA16).toBe('6f4a447fa826d9ab')
    expect(text).toContain(`the first 16 characters of its SHA-256 must be ${VIDEO_KIT_SHA16}`)
    expect(between('example-scenes.py')).toBe(VIDEO_KIT_EXAMPLE.trimEnd())
  })

  it('the style example calls only helpers that the kit or the example itself defines (MV-1c, L662)', () => {
    const names = (text: string, pattern: RegExp) => Array.from(text.matchAll(pattern), m => m[1])
    const defined = new Set(names(VIDEO_KIT_PY + '\n' + VIDEO_KIT_EXAMPLE, /^def ([a-z_]\w*)\(/gm))
    const called = names(VIDEO_KIT_EXAMPLE, /\b([a-z_]\w*)\(f, t\b/g).filter((name, i, all) => all.indexOf(name) === i)
    expect(called).toEqual(expect.arrayContaining(['header', 'callout', 'money_row']))
    expect(called.filter(name => !defined.has(name))).toEqual([])
    expect(defined.has('callout') && defined.has('card')).toBe(true)
  })

  it('the kit checks the downloads against the exact files of the approved lessons, then makes the fonts (MV-1c)', () => {
    for (const line of [
      "f'{MODELS}/kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',",
      "f'{MODELS}/voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',",
      "f'{FONTS}/dm-serif-display-latin-400-normal.woff2': 'fdf61e20fd2c0108e0ea28da4daca0035205b4b7fc031a3974b865b704de160a',",
      "f'{FONTS}/dm-sans-latin-opsz-normal.woff2': 'ca72d2bcea8f4daa783dbdfa2d9b46068c3ce38168e05918fb867aa453b4f890',",
    ]) expect(VIDEO_KIT_PY).toContain(line)
    expect(VIDEO_KIT_PY).toContain("if sys.argv[1] == 'setup': setup(); sys.exit(0)")
    expect(text).toContain('- python3 abkit.py setup  — it checks the four downloads against the exact files the approved lessons were made with, then makes the .ttf fonts. It must end with setup|done.')
    expect(text.indexOf('- python3 abkit.py setup')).toBeGreaterThan(text.indexOf('- Write abkit.py exactly as given at the end'))
    expect(text).not.toContain('fontTools: TTFont')
    expect(text).not.toContain('Platfrom/main/')
  })

  it('carries the checked script exactly, as the kit reads it', () => {
    const json = between('script.json')
    expect(json).toBe(kitScript(output, 'Financial Accounting'))
    const parsed = JSON.parse(json) as { title: string; fileStem: string; thumbnailText: string; series: string; script: { scenes: unknown[] } }
    expect(parsed.title).toBe(output.title)
    expect(parsed.fileStem).toBe('how-to-record-and-reverse-an-accrual')
    expect(parsed.thumbnailText).toBe(output.script.thumbnailText)
    expect(parsed.series).toBe('Financial Accounting')
    expect(parsed.script.scenes).toEqual(SCRIPT_SCENES)
  })

  it('keeps the fixed steps: the sites\' own fonts and the voice from public sources, drawing by hand, previews, quality checks and the human listen', () => {
    for (const line of [
      'https://raw.githubusercontent.com/AccountingBody-HQ/AccountingBody-Platfrom/9ddfa405605db0b685d9bdfe3c084de906d65800/app/_fonts/dm-serif-display-latin-400-normal.woff2',
      'https://raw.githubusercontent.com/AccountingBody-HQ/AccountingBody-Platfrom/9ddfa405605db0b685d9bdfe3c084de906d65800/app/_fonts/dm-sans-latin-opsz-normal.woff2',
      'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx',
      'Never use any other font',
      'Draw each scene BY HAND for what it says',
      'nothing is on screen before it is spoken, and once it lands it stays still',
      'Show every kicker, heading, subheading and element text exactly as written in script.json',
      'STEP 4 — CHECK BEFORE RENDERING',
      '(-14 LUFS within 0.5 LU, true peak no higher than -1.5 dB)',
      'Tell me plainly that you cannot listen to audio.',
      'Do not change the kit, the script or any spoken or on-screen word',
    ]) expect(text).toContain(line)
    expect(text).not.toMatch(/#D4A017|\bInter\b|teal/i)
  })

  it('the kit adds the same end card to every video; the honest lines appear once each; no company details', () => {
    expect(VIDEO_KIT_PY).toContain(`'${END_CARD.site}'`)
    expect(VIDEO_KIT_PY).toContain(`'${END_CARD.line}'`)
    expect(END_CARD.narration).toBe('That is the end of this lesson. The full study note, with free practice questions, is on accounting body dot com.')
    expect(VIDEO_KIT_PY).toContain("END_LINES = ['That is the end of this lesson.', 'The full study note, with free practice questions, is on accounting body dot com.']")
    expect(VIDEO_KIT_PY).toContain(`'${END_CARD.chapter}'`)
    expect(text.split(HONEST_LINE.video)).toHaveLength(2)
    expect(text.split(HONEST_LINE.podcast)).toHaveLength(2)
    expect(text).not.toMatch(/17014642|Shelton Street|registered office|company number/i)
  })

  it('the voice is given its own sound notation; abbreviations are said letter by letter, never spaced into "A I" (V-2, D432)', () => {
    expect(VIDEO_KIT_PY).toContain("'e^ɪ': 'A'")
    expect(VIDEO_KIT_PY).toContain("WORDS = {'GAAP': 'ɡˈæp', 'VAT': 'vˈæt',")
    expect(VIDEO_KIT_PY).toContain('audio, sr = k.create(phonemes(line, lang), voice=name, speed=SPEED, lang=lang, is_phonemes=True)')
    expect(VIDEO_KIT_PY).not.toContain('speakable(')
    expect(VIDEO_KIT_PY).not.toContain("' '.join(m.group(1))")
    expect(text).toContain('- pip install kokoro-onnx soundfile fonttools brotli pillow numpy (add --break-system-packages if pip asks).')
  })

  it('the brand lockup at the website\'s ratio, the web address top-right, even captions and exact loudness (V-2, D431)', () => {
    expect(VIDEO_KIT_PY).toContain("logo(f, 120, mid - 10.5, 1.05, col); f.text(150, mid, 'Accounting Body®', fo, col, 'lm')")
    expect(VIDEO_KIT_PY).toContain("if i < n - 1: f.text(1800, mid, 'accountingbody.com', font('Medium', 22), MUTED, 'rm')")
    expect(VIDEO_KIT_PY).not.toContain("f'{i:02d} / {n-2:02d}'")
    expect(VIDEO_KIT_PY).toContain('def _blocks(words):')
    expect(VIDEO_KIT_PY).toContain('alimiter=limit=0.6')
    expect(VIDEO_KIT_PY).toContain(':linear=true"')
    expect(text).toContain('The kit adds the logo, the web address, the fade between scenes and the end card.')
    expect(text).not.toContain('scene counter')
  })

  it('makes the cover with our own line\'s cover file, from the words and the subject alone: no picture is asked of the render chat (KT1)', () => {
    expect(VIDEO_KIT_PY).toContain("elif cmd == 'thumbnail': thumbnail(script)"); expect(VIDEO_KIT_PY).toContain('import abcover')
    expect(between('abcover.py')).toBe(COVER_KIT_PY.trimEnd()); expect(createHash('sha256').update(COVER_KIT_PY).digest('hex').slice(0, 16)).toBe(COVER_KIT_SHA16); expect(COVER_KIT_SHA16).toBe('8440f96fd2541439')
    expect(text).toContain(`the first 16 characters of its SHA-256 must be ${COVER_KIT_SHA16}`); expect(text).toContain('- python3 abkit.py thumbnail script.json → how-to-record-and-reverse-an-accrual-thumbnail.png (1280x720; abcover.py draws the whole cover')
    expect(text + VIDEO_KIT_EXAMPLE).not.toMatch(/def thumb\(|thumb picture/)
  })

  it('the last words of a lesson\'s film invite to its course, of a note\'s film to the note (KT1)', () => {
    expect(JSON.parse(kitScript(output, '', true))).toMatchObject({ fromLesson: true }); expect('fromLesson' in JSON.parse(kitScript(output, ''))).toBe(false)
    const lesson = productionPrompt(output, { ...NOTE, lesson: { id: 'x', course: 'An invented course', level: 'aat', path: '/free-courses/x/learn/y' } } as unknown as typeof NOTE, 'af_heart', 'standard')
    expect(lesson).toContain('"fromLesson": true'); expect(text).not.toContain('"fromLesson": true')
  })

  it('names the subject of a film by the study pages\' own names alone (V-2, D431)', () => {
    expect(seriesOf('taxation')).toBe('Tax')
    expect(seriesOf('audit-assurance')).toBe('Audit and Assurance')
    expect(seriesOf('mock-exams')).toBe('Mock Exams')
    expect(seriesOf('')).toBe('')
  })

  it('labels thumbnails with exactly the study pages\' subjects, so a new subject cannot be missed (V-2c, FINDINGS NZY)', () => {
    // S-1b: the study pages read the one subjects list; today's rows are BUILT_IN_SUBJECTS
    // (= migration 0042's seed). A built-in subject without its label here fails this test.
    // (S-1d moves the labels into the list itself.)
    const subjects = BUILT_IN_SUBJECTS.filter(s => s.kind === 'subject').map(s => [s.slug, s.name])
    const bodies = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body').map(s => [s.slug, s.name])
    expect(subjects.length).toBeGreaterThanOrEqual(11)
    expect(bodies.length).toBeGreaterThanOrEqual(4)
    expect(Object.entries(SERIES_NAMES).sort()).toEqual(subjects.sort())
    for (const [slug] of bodies) expect([slug, seriesOf(slug)]).toEqual([slug, ''])
  })

  it('never names an exam body or invents a subject on the thumbnail (V-2b, FINDINGS NZU)', () => {
    for (const category of ['acca', 'cima', 'aat', 'icaew', 'eticpa', 'eticpa-atq', 'eticpa-cpa', 'ifrs-updates', 'constructor', 'toString', '__proto__']) {
      expect([category, seriesOf(category)]).toEqual([category, ''])
    }
    const bodyNote = { ...NOTE, category: 'acca' }
    const bodyText = productionPrompt(output, bodyNote, 'af_heart', 'standard')
    expect(bodyText).toContain('(1280x720; abcover.py draws the whole cover from the words "')
    expect(bodyText).not.toContain('the subject "')
    expect(JSON.parse(kitScript(output, seriesOf('acca'))).series).toBe('')
  })

  it('writes the upload pack: chapters from the render, tagged links for each outlet', () => {
    expect(text).toContain('Chapters:\n<the lines of how-to-record-and-reverse-an-accrual-chapters.txt>')
    expect(text).toContain('Read the free study note: https://accountingbody.com/study/financial-accounting/invented-accruals-note?utm_source=youtube&utm_medium=video&utm_campaign=ab-art-00042')
    expect(text).toContain('Read the free study note: https://accountingbody.com/study/financial-accounting/invented-accruals-note?utm_source=podcast&utm_medium=audio&utm_campaign=ab-art-00042')
    expect(text).toContain(`YOUTUBE TAGS\n${output.script.tags.join(', ')}`)
    expect(text.split(output.script.description)).toHaveLength(3)
    expect(text).toContain(`PODCAST EPISODE TITLE\n${output.title}`)
  })

  it('makes file names, links and the spoken length the same way every time', () => {
    expect(fileStemOf('IFRS 16: leases — the lessee’s view!')).toBe('ifrs-16-leases-the-lessee-s-view')
    expect(fileStemOf('£££')).toBe('lesson')
    expect(taggedLink({ slug: 'a-note', category: '', contentId: 'AB-ART-00001' }, 'youtube')).toBe('https://accountingbody.com/articles/a-note?utm_source=youtube&utm_medium=video&utm_campaign=ab-art-00001')
    expect(spokenSeconds([])).toBe(10)
    const one = [{ ...SCRIPT_SCENES[0], layout: 'title_card', narration: [Array.from({ length: 150 }, () => 'word').join(' ')] }]
    expect(spokenSeconds(one)).toBeCloseTo(10 + 0.8 + 1.6 + 60, 5)
    expect(aboutMinutes(SCRIPT_SCENES)).toBe(Math.max(0.5, Math.round(spokenSeconds(SCRIPT_SCENES) / 30) / 2))
  })
})

describe('the video requests', () => {
  it('sign-in comes first', async () => {
    state.signedIn = false
    expect((await call(handlePrompt, { mode: 'video', ...BASE })).status).toBe(401)
    expect((await call(handleCheck, { mode: 'video', ...BASE, door: 'copy', answer: 'x' })).status).toBe(401)
    expect((await call(handleGenerate, { kind: 'video', ...BASE })).status).toBe(401)
  })

  it('the prompt is the engine prompt for the note, with its cost; nothing is written', async () => {
    const r = await call(handlePrompt, { mode: 'video', ...BASE })
    expect(r.status).toBe(200)
    expect(r.json.text).toBe(compiledFor().text)
    expect(r.json.promptId).toBe(compiledFor().promptId)
    expect(r.json.estimate).toMatch(/^\$\d+\.\d\d$/)
    expect([db.inserts, db.updates]).toEqual([[], []])
  })

  it('refuses unknown fields, a bad length, an unknown note and an EthioTax note', async () => {
    expect((await call(handlePrompt, { mode: 'video', ...BASE, topic: 'x' })).status).toBe(400)
    expect((await call(handlePrompt, { mode: 'video', ...BASE, videoLength: 'long' })).status).toBe(400)
    expect((await call(handlePrompt, { mode: 'video', ...BASE, noteId: 'AB-ART-09999' })).json).toEqual({ error: WORDING.notFound })
    expect((await call(handlePrompt, { mode: 'video', ...BASE, noteId: ET_ROW.content_id })).json).toEqual({ error: WORDING.videoEthioTaxParked })
    expect((await call(handlePrompt, { mode: 'video', ...BASE, noteId: TAX_ROW.content_id })).json).toEqual({ error: WORDING.validAsAtNeeded })
  })

  it('checks a script and shows it as data; stores nothing', async () => {
    const r = await call(handleCheck, { mode: 'video', ...BASE, door: 'copy', answer: answer() })
    expect(r.status).toBe(200)
    expect(r.json.ready).toBe(true)
    expect((r.json.card as { score: number }).score).toBe(100)
    const preview = r.json.preview as { title: string; scenes: unknown[]; minutes: number; tags: string[] }
    expect(preview.title).toBe('How to record and reverse an accrual')
    expect(preview.scenes).toEqual(SCRIPT_SCENES)
    expect(preview.minutes).toBe(aboutMinutes(SCRIPT_SCENES))
    expect(Object.keys(r.json).sort()).toEqual(['card', 'preview', 'ready'])
    expect([db.inserts, db.updates]).toEqual([[], []])
  })

  it('a script with a problem is not ready, and gets no production prompt', async () => {
    const bad = scriptOutput(compiledFor())
    bad.script.scenes[4].narration[1] = 'The amount is £2,317.'
    const r = await call(handleCheck, { mode: 'video', ...BASE, door: 'copy', answer: JSON.stringify(bad) })
    expect(r.json.ready).toBe(false)
    const p = await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_isabella', answer: JSON.stringify(bad) })
    expect(p).toEqual({ status: 400, json: { error: WORDING.notReady } })
  })

  it('a script made for another length or note is refused as made from a different prompt', async () => {
    const r = await call(handleCheck, { mode: 'video', ...BASE, videoLength: 'deep', door: 'copy', answer: answer() })
    expect(r.json.ready).toBe(false)
    expect((r.json.card as { problems: { message: string }[] }).problems.map(p => p.message)).toContain('This answer was made from a different prompt.')
  })

  it('the production prompt is made on the server from the checked script and the chosen voice', async () => {
    const r = await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bm_fable', answer: answer() })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: productionPrompt(scriptOutput(compiledFor()), NOTE, 'bm_fable', 'standard') })
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'nobody', answer: answer() })).status).toBe(400)
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_isabella', answer: '  ' })).json).toEqual({ error: WORDING.pasteFirst })
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_isabella', door: 'copy', answer: answer() })).status).toBe(400)
    expect([db.inserts, db.updates]).toEqual([[], []])
  })

  it('the video maker\'s one file is made on the server: the script, the voice and every text of the upload pack (A3)', async () => {
    const r = await call(handlePrompt, { mode: 'maker', ...BASE, voice: 'af_heart', answer: answer() })
    const file = JSON.parse(r.json.text as string) as Record<string, unknown> & { pack: Record<string, unknown>; script: { scenes: unknown[] } }
    expect(r.json.name).toBe('how-to-record-and-reverse-an-accrual.json')
    expect(Object.keys(file)).toEqual(['title', 'fileStem', 'thumbnailText', 'series', 'script', 'voice', 'madeFrom', 'pack'])
    expect([file.fileStem, file.voice, file.madeFrom, file.script.scenes]).toEqual(['how-to-record-and-reverse-an-accrual', 'af_heart', NOTE.contentId, SCRIPT_SCENES])
    const out = scriptOutput(compiledFor())
    expect(file.pack).toEqual({ description: out.script.description, tags: out.script.tags,
      youtube: { read: `Read the free study note: ${taggedLink(NOTE, 'youtube')}`, honest: HONEST_LINE.video }, podcast: { read: `Read the free study note: ${taggedLink(NOTE, 'podcast')}`, honest: HONEST_LINE.podcast } })
    // A short is told to the maker, is no podcast episode, and never takes the lesson's file name.
    const short = makerFile(out, NOTE, 'af_heart', 'upright'), told = JSON.parse(short.text) as { format: string; fileStem: string; pack: object }
    expect((told.pack as { youtube: { honest: string } }).youtube.honest).toBe(HONEST_LINE.short)
    expect([short.name, told.format, told.fileStem, 'podcast' in told.pack]).toEqual(['how-to-record-and-reverse-an-accrual-short.json', 'short', 'how-to-record-and-reverse-an-accrual-short', false])
    expect(makerFile({ ...out, title: 'A'.repeat(200) }, NOTE, 'af_heart', 'upright').name.length).toBeLessThanOrEqual(85)
    const bad = scriptOutput(compiledFor()); bad.script.scenes[4].narration[1] = 'The amount is £2,317.'
    expect(await call(handlePrompt, { mode: 'maker', ...BASE, voice: 'af_heart', answer: JSON.stringify(bad) })).toEqual({ status: 400, json: { error: WORDING.notReady } })
    expect((await call(handlePrompt, { mode: 'production', ...BASE, videoLength: 'upright', voice: 'af_heart', answer: answer() })).json).toEqual({ error: WORDING.somethingWrong })
    expect((await call(handlePrompt, { mode: 'maker', ...BASE, voice: 'nobody', answer: answer() })).status).toBe(400)
    expect((await call(handlePrompt, { mode: 'maker', ...BASE, voice: 'af_heart', door: 'copy', answer: answer() })).status).toBe(400)
    expect([db.inserts, db.updates]).toEqual([[], []])
  })

  it('a podcast episode goes the same road: its own prompt, a check shown as a conversation, one file with two voices (C4)', async () => {
    const ASK = { ...BASE, videoLength: 'episode' }, made = videoBrief(NOTE, { level: 'aat', videoLength: 'episode' })
    if (!made.ok) throw new Error(made.message)
    expect([made.brief.contentType, 'videoLength' in made.brief]).toEqual(['podcast-episode', false])
    const compiled = compilePrompt(made.brief); if (!isCompiled(compiled)) throw new Error('not compiled')
    const p = await call(handlePrompt, { mode: 'video', ...ASK }); expect([p.status, p.json.text]).toEqual([200, compiled.text])
    const out = episodeOutput(compiled), text = JSON.stringify(out), r = await call(handleCheck, { mode: 'video', ...ASK, door: 'copy', answer: text })
    expect(r.json.ready).toBe(true); expect(r.json.preview).toEqual(JSON.parse(JSON.stringify(episodePreview(out))))
    const view = episodePreview(out); expect([view.thumbnailText, view.scenes.length, view.scenes[0].layout, view.scenes[0].narration.slice(1, 3), view.minutes]).toEqual(['', 7, 'Conversation', ['Host: It is the last day of the year, and a small pottery has used electricity all month.', 'Guest: And the bill for it has not arrived yet.'], 4.5])
    const f = await call(handlePrompt, { mode: 'maker', ...ASK, voice: 'bm_fable', answer: text }); expect(f.json).toEqual(episodeFile(out, NOTE, 'bm_fable'))
    const file = JSON.parse(f.json.text as string) as { format: string; voices: object; script: { parts: { title: string; lines: string[][] }[] }; pack: { podcast: { honest: string } }; fileStem: string }
    expect([f.json.name, file.fileStem, file.format, file.voices, file.script.parts[0].lines[2], file.pack.podcast.honest]).toEqual(['no-bill-yet-is-it-a-cost-this-year-episode.json', 'no-bill-yet-is-it-a-cost-this-year-episode', 'podcast', { A: 'bm_fable', B: 'bf_isabella' }, ['B', 'And the bill for it has not arrived yet.'], HONEST_LINE.episode])
    expect(episodeFile({ ...out, title: `${'Very '.repeat(18)}long?` }, NOTE, 'af_heart').name).toMatch(/^.{1,72}-episode\.json$/); expect(f.json.text as string).toContain('utm_source=podcast&utm_medium=audio')
    expect([guestOf('af_heart'), guestOf('bf_isabella')]).toEqual(['bm_fable', 'bm_fable'])
    expect((await call(handlePrompt, { mode: 'production', ...ASK, voice: 'af_heart', answer: text })).json).toEqual({ error: WORDING.somethingWrong })
    // A lesson's answer is no episode's.
    expect((await call(handleCheck, { mode: 'video', ...ASK, door: 'copy', answer: answer() })).json.ready).toBe(false)
  })

  it('an order is checked like the file itself, and without a key it is refused in plain words (C2)', async () => {
    vi.stubEnv('AB_VIDEO_KEY', '')
    const bad = scriptOutput(compiledFor()); bad.script.scenes[4].narration[1] = 'The amount is £2,317.'
    expect(await call(handlePrompt, { mode: 'order', ...BASE, voice: 'af_heart', answer: JSON.stringify(bad) })).toEqual({ status: 400, json: { error: WORDING.notReady } })
    expect((await call(handlePrompt, { mode: 'order', ...BASE, voice: 'nobody', answer: answer() })).json).toEqual({ error: WORDING.somethingWrong })
    expect(await call(handlePrompt, { mode: 'order', ...BASE, voice: 'af_heart', answer: answer() })).toEqual({ status: 400, json: { error: WORDING.lineNotReached } })
    vi.stubEnv('AB_VIDEO_KEY', 'invented_key_for_these_tests'); const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { if (init.method === 'PUT') sent.push(url, Buffer.from((JSON.parse(String(init.body)) as { content: string }).content, 'base64').toString('utf8')); return new Response('{}', { status: url.includes('/contents/') && init.method !== 'PUT' ? 404 : 200 }) }))
    expect((await call(handlePrompt, { mode: 'order', ...BASE, voice: 'bf_isabella', answer: answer() })).json).toEqual({ ordered: 'how-to-record-and-reverse-an-accrual' })
    expect(sent[0]).toMatch(/\/contents\/video\/how-to-record-and-reverse-an-accrual\/script\.json$/); expect((JSON.parse(sent[1]) as { voice: string }).voice).toBe('bf_isabella')
    vi.unstubAllGlobals(); vi.unstubAllEnvs()
  })

  it('generate asks the AI once with the script limit; a failed call says so', async () => {
    const r = await call(handleGenerate, { kind: 'video', ...BASE })
    expect(r.json).toEqual({ raw: 'RAW' })
    expect(state.ai).toEqual([MAX_OUTPUT_TOKENS_SCRIPT])
    state.aiOk = false
    expect(await call(handleGenerate, { kind: 'video', ...BASE })).toEqual({ status: 502, json: { error: WORDING.aiFailed } })
  })

  it('lists exactly the fields each video request takes', () => {
    expect(FIELDS.promptVideo).toEqual(['mode', 'noteId', 'level', 'videoLength', 'validAsAt'])
    expect(FIELDS.checkVideo).toEqual(['mode', 'noteId', 'level', 'videoLength', 'validAsAt', 'door', 'answer'])
    expect(FIELDS.generateVideo).toEqual(['kind', 'noteId', 'level', 'videoLength', 'validAsAt'])
    expect(FIELDS.productionVideo).toEqual(['mode', 'noteId', 'level', 'videoLength', 'validAsAt', 'voice', 'answer'])
    expect(FIELDS.makerVideo).toEqual(FIELDS.productionVideo)
  })
})
