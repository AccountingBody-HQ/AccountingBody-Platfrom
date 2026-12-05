// MV-1 (D419, D427): the "Video and podcast" tab's server side. The prompt is
// written from the published note itself; the check and the production prompt
// re-run the gate on the server and store nothing; EthioTax notes are parked.
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { SCRIPT_SCENES, scriptOutput } from '@/lib/content-engine/fixtures/outputs'
import { MAX_OUTPUT_TOKENS_SCRIPT } from './config'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import {
  END_CARD,
  HONEST_LINE,
  aboutMinutes,
  fileStemOf,
  parseVideoChoices,
  parseVoice,
  productionPrompt,
  spokenSeconds,
  taggedLink,
  videoBrief,
} from './video'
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
    expect(parseVoice('bm_george')).toBe('bm_george')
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

describe('the production prompt (fixed standard, filled from the checked script)', () => {
  const output = scriptOutput(compiledFor())
  const text = productionPrompt(output, NOTE, 'bf_emma', 'standard')

  it('names the lesson, the source note, the voice and the four deliverables', () => {
    expect(text).toContain('Title: How to record and reverse an accrual')
    expect(text).toContain('Written from the published study note "Accruals at a small manufacturer": https://accountingbody.com/study/financial-accounting/invented-accruals-note')
    expect(text).toContain(`Length: about 4 to 7 minutes. ${SCRIPT_SCENES.length} scenes, then the fixed end card.`)
    expect(text).toContain('Voice: British English, female (Emma).')
    expect(text).toContain('voice "bf_emma"')
    for (const file of ['how-to-record-and-reverse-an-accrual.mp4', 'how-to-record-and-reverse-an-accrual.srt', 'how-to-record-and-reverse-an-accrual-thumbnail.png', 'how-to-record-and-reverse-an-accrual-upload-pack.txt']) {
      expect(text).toContain(`"${file}"`)
    }
  })

  it('keeps the fixed standard: the real brand, the timing, no music, the quality checks and the human listen', () => {
    for (const line of [
      '- Video: 1920x1080, 30 fps, H.264 (libx264), CRF 18, yuv420p, +faststart.',
      '- Audio: AAC 192 kbps, 48 kHz, loudness -14 LUFS integrated, true peak -1.5 dB.',
      '- No music and no sound effects.',
      'Background navy #0C1A3D. Text white #FFFFFF. Accent gold #C9982A',
      'Headings in DM Serif Display; every other text in DM Sans.',
      'github.com/AccountingBody-HQ/AccountingBody-Platfrom, folder app/_fonts',
      '"Accounting Body®" in DM Sans semibold, white',
      '0.7 s lead-in, then each line with a 0.45 s gap between lines, then a 1.4 s tail',
      '- In the quick_check scene, leave a 3 s pause after line 1, before line 2',
      'Tell me plainly that you cannot listen to audio.',
      'Do not add facts, figures or words.',
    ]) expect(text).toContain(line)
    expect(text).not.toMatch(/#D4A017|Inter\b|music: on|teal/i)
  })

  it('adds the same end card and honest lines to every video, and no company details', () => {
    expect(text).toContain(`"${END_CARD.site}" below it in gold, and under that, in white: "${END_CARD.line}".`)
    expect(text).toContain(`- Narration: "${END_CARD.narration}"`)
    expect(text.split(HONEST_LINE.video)).toHaveLength(2)
    expect(text.split(HONEST_LINE.podcast)).toHaveLength(2)
    expect(text).not.toMatch(/17014642|Shelton Street|registered office|company number/i)
  })

  it('carries every scene, element and narration line exactly, in order', () => {
    let at = 0
    for (const scene of SCRIPT_SCENES) {
      const head = `Scene ${scene.id} of ${SCRIPT_SCENES.length} — ${scene.purpose} — layout: ${scene.layout}`
      const found = text.indexOf(head, at)
      expect(found, head).toBeGreaterThan(at - 1)
      at = found
      for (const el of scene.elements) expect(text).toContain(`    ${el.cue}: ${el.type} — ${el.title} — ${el.text}`)
      scene.narration.forEach((line, k) => {
        const next = text.indexOf(`    [${k}] ${line}`, at)
        expect(next, line).toBeGreaterThan(at)
        at = next
      })
    }
  })

  it('writes the upload pack: chapters for every scene and the end card, tagged links for each outlet', () => {
    const chapters = text.slice(text.indexOf('Chapters:'), text.indexOf('Read the free study note:'))
    expect(chapters.trim().split('\n').slice(1)).toEqual([...SCRIPT_SCENES.map(s => `[time] ${s.heading}`), `[time] ${END_CARD.chapter}`])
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
    expect(spokenSeconds([])).toBe(9)
    const one = [{ ...SCRIPT_SCENES[0], narration: [Array.from({ length: 150 }, () => 'word').join(' ')] }]
    expect(spokenSeconds(one)).toBeCloseTo(9 + 0.7 + 1.4 + 60, 5)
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
    const p = await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_emma', answer: JSON.stringify(bad) })
    expect(p).toEqual({ status: 400, json: { error: WORDING.notReady } })
  })

  it('a script made for another length or note is refused as made from a different prompt', async () => {
    const r = await call(handleCheck, { mode: 'video', ...BASE, videoLength: 'deep', door: 'copy', answer: answer() })
    expect(r.json.ready).toBe(false)
    expect((r.json.card as { problems: { message: string }[] }).problems.map(p => p.message)).toContain('This answer was made from a different prompt.')
  })

  it('the production prompt is made on the server from the checked script and the chosen voice', async () => {
    const r = await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bm_george', answer: answer() })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: productionPrompt(scriptOutput(compiledFor()), NOTE, 'bm_george', 'standard') })
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'nobody', answer: answer() })).status).toBe(400)
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_emma', answer: '  ' })).json).toEqual({ error: WORDING.pasteFirst })
    expect((await call(handlePrompt, { mode: 'production', ...BASE, voice: 'bf_emma', door: 'copy', answer: answer() })).status).toBe(400)
    expect([db.inserts, db.updates]).toEqual([[], []])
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
  })
})
