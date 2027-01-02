// TD1A: the owner's switch of the adviser's door: only the signed-in owner, only open or closed, and what the page shows.
import { readFileSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const D = vi.hoisted(() => ({ signedIn: true, door: { open: false, changed_at: '2027-01-01T02:00:00Z' } as Record<string, unknown> | null, acts: [] as Record<string, unknown>[], fail: '', changes: [] as Record<string, unknown>[], reports: [] as string[], approved: [] as Record<string, unknown>[], jobs: [] as Record<string, unknown>[] }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => D.signedIn, signedOutResponse: () => new Response(JSON.stringify({ error: 'signed out' }), { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string) => { D.reports.push(name) } }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: (table: string) => table === 'adviser_door'
      ? {
          select: () => ({ eq: () => ({ maybeSingle: async () => (D.fail === 'read' ? { data: null, error: { code: '57014' } } : { data: D.door, error: null }) }) }),
          update: (change: Record<string, unknown>) => ({ eq: () => ({ select: async () => { if (D.fail === 'write') return { data: null, error: { code: '57014' } }; D.changes.push(change); if (D.door) Object.assign(D.door, change); return { data: D.door ? [{ id: 1 }] : [], error: null } } }) }),
        }
      : table === 'jobs' ? { select: () => ({ in: async () => ({ data: D.jobs, error: null }) }) }
      : { select: () => ({ order: () => ({ limit: async () => (D.fail === 'acts' ? { data: null, error: { code: '57014' } } : { data: D.acts, error: null }) }), eq: () => ({ eq: () => ({ not: () => ({ order: () => ({ limit: async () => ({ data: D.approved, error: null }) }) }) }) }) }) },
  }),
}))
import { GET, POST } from '@/app/api/roodber8/adviser-door/route'
import { DOOR_ACTS_SHOWN } from './state'
import { DOOR_SCREEN as W } from './wording'

const post = async (body: unknown) => { const r = await POST(new NextRequest('http://localhost/x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })); return [r.status, await r.json()] as const }
beforeEach(() => { Object.assign(D, { signedIn: true, door: { open: false, changed_at: '2027-01-01T02:00:00Z' }, acts: [], fail: '', changes: [], reports: [], approved: [], jobs: [] }) })

describe('the owner\'s switch of the adviser\'s door', () => {
  it('signed out: nothing is read and nothing is changed', async () => {
    D.signedIn = false
    expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(401); expect((await post({ open: true }))[0]).toBe(401); expect(D.changes).toEqual([])
  })
  it('reads the door and the last acts; opens it and closes it, and says which', async () => {
    D.acts = [{ at: '2027-01-01T03:00:00Z', act: 'lessons.answer', lesson_key: 'l4', outcome: 'done', said: 'saved' }]
    const r = await GET(new NextRequest('http://localhost/x')); expect(await r.json()).toEqual({ open: false, changedAt: '2027-01-01T02:00:00Z', acts: [{ at: '2027-01-01T03:00:00Z', act: 'lessons.answer', lessonKey: 'l4', outcome: 'done', said: 'saved' }], approveJobs: false, approvals: [] }); expect(r.headers.get('cache-control')).toBe('no-store')
    const [s1, b1] = await post({ open: true }); expect([s1, b1.open, b1.message]).toEqual([200, true, W.opened]); expect(Object.keys(D.changes[0]).sort()).toEqual(['changed_at', 'open']); expect(D.changes[0].open).toBe(true)
    const [s2, b2] = await post({ open: false }); expect([s2, b2.open, b2.message]).toEqual([200, false, W.shut])
    expect(DOOR_ACTS_SHOWN).toBe(20)
  })
  it('DS1: the second switch: on only while the door is open; closing the door puts it off too; the door and the switch are never turned in one press', async () => {
    expect(await post({ approveJobs: true })).toEqual([409, { error: W.openFirst }]); expect(D.changes).toEqual([])
    await post({ open: true }); expect(D.changes[0]).not.toHaveProperty('may_approve_jobs')
    const [s, b] = await post({ approveJobs: true }); expect([s, b.open, b.approveJobs, b.message]).toEqual([200, true, true, W.jobsOn]); expect(Object.keys(D.changes[1]).sort()).toEqual(['may_approve_changed_at', 'may_approve_jobs'])
    const [, off] = await post({ approveJobs: false }); expect([off.open, off.approveJobs, off.message]).toEqual([true, false, W.jobsOff])
    await post({ approveJobs: true }); const [, shut] = await post({ open: false }); expect([shut.open, shut.approveJobs, D.door?.may_approve_jobs]).toEqual([false, false, false])
    D.door = { open: false, may_approve_jobs: true }; expect((await (await GET(new NextRequest('http://localhost/x'))).json()).approveJobs).toBe(false)
    D.door = { open: true, may_approve_jobs: false }; D.fail = 'read'; expect((await post({ approveJobs: true }))[0]).toBe(500); D.fail = 'write'; expect(await post({ approveJobs: true })).toEqual([500, { error: W.notChanged }]); D.fail = ''; D.signedIn = false; expect((await post({ approveJobs: true }))[0]).toBe(401); expect(D.door.may_approve_jobs).toBe(false)
  })
  it('DS1: what was approved stands below it, with the way to its page while it is public', async () => {
    D.approved = [{ at: 'a', item_id: 'j1' }, { at: 'b', item_id: 'j2' }, { at: 'c', item_id: 'gone' }]; D.jobs = [{ id: 'j1', title: 'One', slug: 'one-1', status: 'active' }, { id: 'j2', title: 'Two', slug: 'two-2', status: 'closed' }]
    expect((await (await GET(new NextRequest('http://localhost/x'))).json()).approvals).toEqual([{ at: 'a', title: 'One', page: '/jobs/one-1' }, { at: 'b', title: 'Two', page: null }])
  })
  it('only the one word "open" with true or false: anything else changes nothing', async () => {
    for (const bad of [{}, { open: true, approveJobs: true }, { approveJobs: 'yes' }, { approveJobs: 1 }, { may_approve_jobs: true }, { open: 'yes' }, { open: 1 }, { open: true, id: 2 }, { closed: true }, [true], 'not json', null]) expect([JSON.stringify(bad), (await post(bad))[0]]).toEqual([JSON.stringify(bad), 400])
    expect(D.changes).toEqual([])
  })
  it('a failed read or write is said in the page\'s own words and reported; a door with no row is not invented', async () => {
    D.fail = 'write'; expect(await post({ open: true })).toEqual([500, { error: W.notChanged }])
    D.fail = 'read'; const r = await GET(new NextRequest('http://localhost/x')); expect([r.status, await r.json()]).toEqual([500, { error: W.notRead }])
    D.fail = 'acts'; expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(500)
    D.fail = ''; D.door = null; expect((await post({ open: true }))[0]).toBe(500); expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(500)
    expect(D.reports).toEqual(['admin adviser door not changed', 'admin adviser door not read', 'admin adviser door not read', 'admin adviser door not changed', 'admin adviser door not read'])
  })
  it('the page: the switch stands on Settings, says what the door can and cannot do, and the door\'s own code cannot change the switch', () => {
    const page = readFileSync(join(process.cwd(), 'app/roodber8/settings/page.tsx'), 'utf8'), part = readFileSync(join(process.cwd(), 'app/roodber8/settings/AdviserDoor.tsx'), 'utf8')
    expect(page).toContain('<AdviserDoor first={door} />'); expect(page).toContain('const door = await readDoor()')
    for (const name of ['title', 'help', 'open', 'closed', 'toOpen', 'toClose', 'notRead', 'actsTitle', 'actsNone', 'jobsHelp', 'jobsToOn', 'jobsToOff', 'approvedTitle', 'seesTitle']) expect(part, name).toContain(`W.${name}`)
    expect(W.help).toContain('cannot publish, sign off, send anything to anyone, take anything away, use the paid AI or read a person\'s details, with one exception that has a switch of its own below')
    expect(W.jobsHelp).toContain('At most five within a day.'); expect(W.jobsHelp).toContain('refusing one is always yours')
    expect(part).not.toMatch(/localStorage|sessionStorage|document\.cookie|dangerouslySetInnerHTML/)
    expect(readFileSync(join(process.cwd(), 'lib/adviser-door/door.ts'), 'utf8')).not.toMatch(/from\('adviser_door'\)\.(update|insert|delete)/)
  })
})
