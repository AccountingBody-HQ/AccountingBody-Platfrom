import { describe, expect, it } from 'vitest'
import { PACKS, PACKS_FINGERPRINT } from './index'

function texts(value: unknown, path: string, out: [string, string][]): [string, string][] {
  if (typeof value === 'string') out.push([path, value])
  else if (Array.isArray(value)) value.forEach((item, i) => texts(item, `${path}[${i}]`, out))
  else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) texts(item, `${path}.${key}`, out)
  }
  return out
}

describe('packs', () => {
  it('every pack text is non-empty', () => {
    const all = texts(PACKS, 'PACKS', [])
    expect(all.length).toBeGreaterThan(50)
    for (const [, text] of all) expect(text.trim().length).toBeGreaterThan(0)
  })

  it('the fingerprint is pinned: any change to a pack or blueprint text must change this line on purpose', () => {
    expect(PACKS_FINGERPRINT).toMatch(/^[0-9a-f]{16}$/)
    // QF-4c: the 'qualification' level pack, the us-gaap and local-gaap packs, AICPA and NASBA in the body names.
    // A2 (the course system): the course-design and course-lesson blueprints; no pack text changed.
    // MB2F: the course-design blueprint says a lesson's example is ONE sentence; no pack text changed.
    // B3b: the course-assessment blueprint; no pack text changed.
    // E1: the podcast-episode blueprint no longer speaks of the voices; no pack text changed.
    // TD3: three purposes of films no longer ask for sources on the screen (FS1's reading); no pack text changed.
    // ED1: the course-lesson blueprint: its parts' names, headings that name the topics, neighbours introduced before they are named; no pack text changed.
    expect(PACKS_FINGERPRINT).toBe('5bd18845042fc870')
  })
})
