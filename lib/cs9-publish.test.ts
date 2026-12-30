// CS9: what the Studio says when a press of Publish brought no success.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { AdminResponse } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { publishFailure } from '@/components/content-studio/view'

const res = (body: unknown, said?: true): AdminResponse => ({ ok: false, status: 502, signedOut: false, error: 'x', ...(said ? { said } : {}), json: async () => body, blob: async () => new Blob() })

it("the server's own sentence, or that nobody knows", async () => {
  expect(await publishFailure(res({ error: WORDING.titleTaken }, true))).toBe(WORDING.titleTaken)
  expect(await publishFailure(res({ error: 'Request failed (502)' }))).toBe(WORDING.publishUnsure)
  expect(WORDING.publishUnsure).not.toContain('Nothing was')
})
it.each(['ContentStudio', 'NotesMaker', 'ExplainMaker', 'UpgradeMaker'])('%s never says "nothing was saved" of a publish without an answer', f => {
  const s = readFileSync(`components/content-studio/${f}.tsx`, 'utf8'), i = s.indexOf("setBusy('publishing')"), part = s.slice(i, s.indexOf('finally', i))
  expect(i).toBeGreaterThan(0); expect(part).not.toContain('somethingWrong'); expect(part.match(/publishUnsure/g)).toHaveLength(2); expect(part).toContain('await publishFailure(res)')
})
