// @vitest-environment node
import { join } from 'node:path'
import * as React from 'react'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminPath } from './middleware-logic'
import { VERIFICATION_WORDS as W } from './network-verification'

// VP-1 (D761, D762): what the admin card shows - the badge on the row and the
// Verification block, as first rendered (no click is made here).

;(globalThis as unknown as { React: typeof React }).React = React

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }))
vi.mock('@/lib/admin-fetch', () => ({ adminFetch: async () => { throw new Error('no request is made while rendering') } }))

vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Mod = { FirmApplicationCard: ComponentType<{ item: Record<string, unknown> }>; VerificationBlock: ComponentType<{ id: string; value: { on: string | null; body: string; evidence: string }; onChange: () => void }> }
const load = (): Promise<Mod> => import(/* @vite-ignore */ join(process.cwd(), `components/${ADMIN}/AdminActions.tsx`))

const item = (extra: Record<string, unknown>) => ({ id: 'a1', firm_name: 'Stand-in Firm', contact_name: 'A One', contact_email: 'one@example.invalid', platform: 'ab', status: 'approved', created_at: '2026-12-01T10:00:00Z', ...extra })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-21T12:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('VP-1: the badge on the application row', () => {
  it('shows nothing for an application that is not verified or not approved', async () => {
    const { FirmApplicationCard } = await load()
    for (const extra of [{}, { verified_on: null }, { status: 'pending', verified_on: '2026-12-01' }, { status: 'rejected', verified_on: '2026-12-01' }]) {
      const html = renderToStaticMarkup(createElement(FirmApplicationCard, { item: item(extra) }))
      expect(html).not.toContain(`>${W.badgeVerified}<`)
      expect(html).not.toContain(`>${W.badgeDue}<`)
    }
  })

  it('shows Verified, and Re-check due once a year has passed', async () => {
    const { FirmApplicationCard } = await load()
    const fresh = renderToStaticMarkup(createElement(FirmApplicationCard, { item: item({ verified_on: '2026-06-01', verified_body: 'ICAEW' }) }))
    expect(fresh).toContain(`>${W.badgeVerified}<`)
    expect(fresh).not.toContain(`>${W.badgeDue}<`)
    const old = renderToStaticMarkup(createElement(FirmApplicationCard, { item: item({ verified_on: '2025-12-21', verified_body: 'ICAEW' }) }))
    expect(old).toContain(`>${W.badgeDue}<`)
    expect(old).not.toContain(`>${W.badgeVerified}<`)
  })

  it('keeps the details closed until the owner opens them', async () => {
    const { FirmApplicationCard } = await load()
    const html = renderToStaticMarkup(createElement(FirmApplicationCard, { item: item({ verified_on: '2026-06-01', verified_body: 'ICAEW' }) }))
    expect(html).not.toContain(W.heading)
    expect(html).not.toContain(W.mark)
  })
})

describe('VP-1: the Verification block', () => {
  const block = async (value: { on: string | null; body: string; evidence: string }) =>
    renderToStaticMarkup(createElement((await load()).VerificationBlock, { id: 'a1', value, onChange: () => {} }))

  it('not verified: the line, two labelled boxes and one button', async () => {
    const html = await block({ on: null, body: '', evidence: '' })
    for (const text of [W.heading, W.none, W.bodyLabel, W.evidenceLabel, W.mark]) expect(html).toContain(text)
    expect(html).not.toContain(W.remove)
    expect(html).not.toContain(W.recheck)
    expect(html.match(/<input /g)).toHaveLength(2)
    expect(html).toContain('for="vb-a1"')
    expect(html).toContain('id="vb-a1"')
    expect(html).toContain('maxLength="120"')
    expect(html).toContain('maxLength="300"')
  })

  it('verified: the day, the body, what was checked, the re-check day and both buttons', async () => {
    const html = await block({ on: '2026-06-01', body: 'ICAEW', evidence: 'Public register checked' })
    expect(html).toContain('Verified on 1 Jun 2026 · ICAEW')
    expect(html).toContain('Public register checked')
    expect(html).toContain('Re-check due 1 Jun 2027')
    expect(html).toContain(W.recheck)
    expect(html).toContain(W.remove)
    expect(html).not.toContain(W.none)
    expect(html).not.toContain(`>${W.mark}<`)
  })

  it('shows what was typed as text, never as markup', async () => {
    const html = await block({ on: '2026-06-01', body: '<b>ICAEW</b>', evidence: '<script>x</script>' })
    expect(html).not.toContain('<b>ICAEW</b>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;b&gt;ICAEW&lt;/b&gt;')
  })
})
