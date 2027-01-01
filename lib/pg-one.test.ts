// The pages behind a personal link (a listing, a profile, a brief): one main heading in every state; the holder of a
// listing's link is shown the fields of the page alone; the folder of a sharing picture is not a page.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { byToken, closeIt } = vi.hoisted(() => ({ byToken: vi.fn(), closeIt: vi.fn() }))
vi.mock('@/lib/jobs', () => ({ getJobByManageToken: byToken, closeJobByManageToken: closeIt }))
vi.mock('@/lib/report-error', () => ({ reportServerError: vi.fn() }))
import { GET, POST } from '@/app/api/jobs/manage/route'

const PAGES = ['app/jobs/manage-listing/ManageListingClient.tsx', 'app/jobs/find-work/manage/FindWorkManageClient.tsx', 'app/jobs/hire-talent/manage/HireTalentManageClient.tsx']
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const SHOWN = ['title', 'company_name', 'location_text', 'employment_type', 'salary_text', 'qualifications_required', 'apply_method', 'status', 'rejection_reason', 'created_at', 'expires_at']
const row = { id: 'inside', ...Object.fromEntries(SHOWN.map(f => [f, `v-${f}`])), status: 'closed', platform: ['accountingbody'], manage_token: 'tok', quality_score: 3, source_score: 4, admin_notes: 'inside', employer_email: 'a@example.invalid', a_column_of_tomorrow: 'inside' }

describe('the pages behind a personal link', () => {
  it.each(PAGES)('%s: every state it returns has exactly one main heading', file => {
    const src = read(file), states = src.slice(src.indexOf('\n  if (loading) return (')).split(/\n {2}(?:if \([^\n]*\) )?return \(/).slice(1)
    expect(states.length).toBe(file.includes('manage-listing') ? 4 : 5)
    for (const s of states) expect(s.match(/<h1[ >]/g)).toHaveLength(1)
  })
  it.each(PAGES)('%s: a message that replaces the page takes the focus', file => {
    const src = read(file)
    expect(src).toContain("const heading = useFocusOnShow<HTMLHeadingElement>(")
    const when = src.match(/const heading = useFocusOnShow<HTMLHeadingElement>\((.*)\)\n/)![1]
    expect(when).toContain('!loading && (')
    for (const word of ['invalid', 'linkRetry']) expect(when).toContain(word)
    expect(src.match(/<h1 ref=\{heading\} tabIndex=\{-1\}/g)!.length).toBe(file.includes('manage-listing') ? 2 : 3)
    expect(src).not.toContain('<h1 role='); expect(src).toMatch(/if \(loading\) return \(\n {4}<div role="status" [^\n]*\n {6}<h1 /)
  })
  it('the key of the link goes into the address encoded', () => {
    for (const f of PAGES) expect(read(f)).toMatch(/token=' \+ encodeURIComponent\((t|token)\)/)
  })
})

describe('what the holder of a listing\'s link is sent', () => {
  beforeEach(() => { byToken.mockReset(); closeIt.mockReset() })
  const at = 'https://example.invalid/api/jobs/manage'
  it('the fields of the page, and no other column', async () => {
    byToken.mockResolvedValue(row)
    const r = await GET(new NextRequest(`${at}?token=tok`))
    expect(Object.keys((await r.json()).job).sort()).toEqual([...SHOWN].sort())
  })
  it('the same after a withdrawal', async () => {
    byToken.mockResolvedValue(row); closeIt.mockResolvedValue(row)
    const r = await POST(new NextRequest(at, { method: 'POST', body: JSON.stringify({ token: 'tok', action: 'close' }) }))
    expect(r.status).toBe(200)
    expect(Object.keys((await r.json()).job).sort()).toEqual([...SHOWN].sort())
  })
  it('every field the page reads is among them', () => {
    const used = [...read(PAGES[0]).matchAll(/\bjob\.([a-z_]+)/g)].map(m => m[1])
    expect(used.filter(f => !SHOWN.includes(f))).toEqual([])
  })
})

describe('what the holder of a profile\'s or a brief\'s link is sent', () => {
  const lists = [...read('app/api/recruitment/get-profile/route.ts').matchAll(/\.select\("([^"]+)"\)/g)].map(m => m[1].split(', ').sort())
  it.each([[0, PAGES[1]], [1, PAGES[2]]] as const)('list %i is exactly the fields its page reads', (i, page) => {
    const used = [...new Set([...read(page).matchAll(/\bdata\.([a-z_]+)/g)].map(m => m[1]))].sort()
    expect(lists).toHaveLength(2)
    expect(lists[i]).toEqual(used)
    for (const personal of ['full_name', 'email', 'contact_name', 'contact_email', 'update_token']) expect(lists[i]).not.toContain(personal)
  })
})

it('the folder of the sharing picture answers "not found"', async () => {
  const { default: Page } = await import('@/app/ethiotax-og/page')
  expect(() => Page()).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/)
  expect(read('app/ethiotax-og/opengraph-image.tsx').length).toBeGreaterThan(200)
})
