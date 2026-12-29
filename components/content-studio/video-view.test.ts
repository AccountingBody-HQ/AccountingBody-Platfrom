// MV-1: the video tab sends exactly the bodies the server reads, and copies a
// production prompt only for the script that was checked and is still in the box.
import { describe, expect, it } from 'vitest'
import { canMakeProduction, canMakeVideo, hasProduction, narrationFor, playersOf, videoBodies, videoChoicesOf, voiceFor } from './video-view'
import type { NoteInfo } from './view'

const NOTE: NoteInfo = {
  contentId: 'AB-ART-00042', title: 'T', subjectTitle: 'S', moduleLabel: 'M', defaultLevel: 'acca',
  needsValidAsAt: false, setTitle: null, setMessage: null, home: 'accountingbody.com',
}

describe('the video bodies', () => {
  it('sends the date only when the note needs it, and nothing for an EthioTax note', () => {
    expect(videoChoicesOf(NOTE, 'acca', 'standard', '2026-12-05')).toEqual({ noteId: 'AB-ART-00042', level: 'acca', videoLength: 'standard' })
    const tax = { ...NOTE, needsValidAsAt: true }
    expect(videoChoicesOf(tax, 'acca', 'deep', '2026-12-05')).toEqual({ noteId: 'AB-ART-00042', level: 'acca', videoLength: 'deep', validAsAt: '2026-12-05' })
    expect(videoChoicesOf(tax, 'acca', 'deep', '')).toBeNull()
    expect(videoChoicesOf({ ...NOTE, home: 'ethiotax.com' }, 'acca', 'short', '')).toBeNull()
    expect([canMakeVideo(NOTE), canMakeVideo({ ...NOTE, home: 'ethiotax.com' }), canMakeVideo(null)]).toEqual([true, false, false])
  })

  it('builds the prompt, check, generate and production bodies', () => {
    const c = { noteId: 'AB-ART-00042', level: 'acca' as const, videoLength: 'short' as const }
    expect(videoBodies.prompt(c)).toEqual({ mode: 'video', ...c })
    expect(videoBodies.check(c, { door: 'copy', answer: 'A' })).toEqual({ mode: 'video', ...c, door: 'copy', answer: 'A' })
    expect(videoBodies.generate(c)).toEqual({ kind: 'video', ...c })
    expect(videoBodies.production(c, 'bm_fable', { door: 'generate', answer: 'RAW' })).toEqual({ mode: 'production', ...c, voice: 'bm_fable', answer: 'RAW' })
  })

  it('copies a production prompt only for the checked, ready script still in the box', () => {
    const checked = { door: 'copy' as const, answer: 'A' }
    expect(canMakeProduction({ busy: false, answer: 'A', ready: true, checked })).toBe(true)
    expect(canMakeProduction({ busy: false, answer: 'A changed', ready: true, checked })).toBe(false)
    expect(canMakeProduction({ busy: false, answer: '', ready: true, checked: { door: 'generate', answer: 'RAW' } })).toBe(true)
    expect(canMakeProduction({ busy: true, answer: 'A', ready: true, checked })).toBe(false)
    expect(canMakeProduction({ busy: false, answer: 'A', ready: false, checked })).toBe(false)
    expect(canMakeProduction({ busy: false, answer: 'A', ready: true, checked: null })).toBe(false)
  })
})

describe('what an episode is, and is not (C4)', () => {
  it('its talk is never offered as the words of the note’s video, and it has no production prompt', () => {
    const scenes = [{ narration: ['One.', 'Two.'] }, { narration: ['Three.'] }]
    expect([narrationFor('standard', scenes), narrationFor('upright', scenes), narrationFor('episode', scenes), narrationFor('short', undefined)]).toEqual(['One. Two.\n\nThree.', 'One. Two.\n\nThree.', '', ''])
    expect((['short', 'standard', 'deep', 'upright', 'episode'] as const).map(hasProduction)).toEqual([true, true, true, false, false])
  })
  it('the film is played where there is one, else the sound', () => {
    const film = { kind: 'video', id: 1 }, sound = { kind: 'sound', id: 2 }, cover = { kind: 'cover', id: 3 }
    expect([playersOf([sound, film, cover]), playersOf([cover, sound]), playersOf([cover])]).toEqual([{ film }, { sound }, {}])
  })
})
describe('the voice of a level (D1250)', () => {
  it('is British, and American only for an exam of the American market', () => {
    const subjects = [{ slug: 'us-cpa', kind: 'exam-body', market: 'us' }, { slug: 'cpa-australia', kind: 'exam-body', market: 'australia-nz' }] as unknown as Parameters<typeof voiceFor>[1]
    expect([voiceFor('acca', subjects), voiceFor('us-cpa', subjects), voiceFor('cpa-australia', subjects), voiceFor('us-cpa', null)]).toEqual(['bf_isabella', 'af_heart', 'bf_isabella', 'bf_isabella'])
  })
})
