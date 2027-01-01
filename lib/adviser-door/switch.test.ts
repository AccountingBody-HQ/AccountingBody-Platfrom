// TD1A: the owner's switch of the adviser's door: only the signed-in owner, only open or closed, and what the page shows.
import { readFileSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const D = vi.hoisted(() => ({ signedIn: true, door: { open: false, changed_at: '2027-01-01T02:00:00Z' } as Record<string, unknown> | null, acts: [] as Record<string, unknown>[], fail: '', changes: [] as Record<string, unknown>[], reports: [] as string[] }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => D.signedIn, signedOutResponse: () => new Response(JSON.stringify({ error: 'signed out' }), { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string) => { D.reports.push(name) } }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: (table: string) => table === 'adviser_door'
      ? {
          select: () => ({ eq: () => ({ maybeSingle: async () => (D.fail === 'read' ? { data: null, error: { code: '57014' } } : { data: D.door, error: null }) }) }),
          update: (change: Record<string, unknown>) => ({ eq: () => ({ select: async () => { if (D.fail === 'write') return { data: null, error: { code: '57014' } }; D.changes.push(change); if (D.door) Object.assign(D.door, change); return { data: D.door ? [{ id: 1 }] : [], error: null } } }) }),
        }
      : { select: () => ({ order: () => ({ limit: async () => (D.fail === 'acts' ? { data: null, error: { code: '57014' } } : { data: D.acts, error: null }) }) }) },
  }),
}))
import { GET, POST } from '@/app/api/roodber8/adviser-door/route'
import { DOOR_ACTS_SHOWN } from './state'
import { DOOR_SCREEN as W } from './wording'

const post = async (body: unknown) => { const r = await POST(new NextRequest('http://localhost/x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })); return [r.status, await r.json()] as const }
beforeEach(() => { Object.assign(D, { signedIn: true, door: { open: false, changed_at: '2027-01-01T02:00:00Z' }, acts: [], fail: '', changes: [], reports: [] }) })

describe('the owner\'s switch of the adviser\'s door', () => {
  it('signed out: nothing is read and nothing is changed', async () => {
    D.signedIn = false
    expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(401); expect((await post({ open: true }))[0]).toBe(401); expect(D.changes).toEqual([])
  })
  it('reads the door and the last acts; opens it and closes it, and says which', async () => {
    D.acts = [{ at: '2027-01-01T03:00:00Z', act: 'lessons.answer', lesson_key: 'l4', outcome: 'done', said: 'saved' }]
    const r = await GET(new NextRequest('http://localhost/x')); expect(await r.json()).toEqual({ open: false, changedAt: '2027-01-01T02:00:00Z', acts: [{ at: '2027-01-01T03:00:00Z', act: 'lessons.answer', lessonKey: 'l4', outcome: 'done', said: 'saved' }] }); expect(r.headers.get('cache-control')).toBe('no-store')
    const [s1, b1] = await post({ open: true }); expect([s1, b1.open, b1.message]).toEqual([200, true, W.opened]); expect(Object.keys(D.changes[0]).sort()).toEqual(['changed_at', 'open']); expect(D.changes[0].open).toBe(true)
    const [s2, b2] = await post({ open: false }); expect([s2, b2.open, b2.message]).toEqual([200, false, W.shut])
    expect(DOOR_ACTS_SHOWN).toBe(20)
  })
  it('only the one word "open" with true or false: anything else changes nothing', async () => {
    for (const bad of [{}, { open: 'yes' }, { open: 1 }, { open: true, id: 2 }, { closed: true }, [true], 'not json', null]) expect([JSON.stringify(bad), (await post(bad))[0]]).toEqual([JSON.stringify(bad), 400])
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
    for (const name of ['title', 'help', 'open', 'closed', 'toOpen', 'toClose', 'notRead', 'actsTitle', 'actsNone']) expect(part, name).toContain(`W.${name}`)
    expect(W.help).toContain('cannot publish, sign off, send anything to anyone, take a lesson or a course away, use the paid AI or read a person\'s data')
    expect(part).not.toMatch(/localStorage|sessionStorage|document\.cookie|dangerouslySetInnerHTML/)
    expect(readFileSync(join(process.cwd(), 'lib/adviser-door/door.ts'), 'utf8')).not.toMatch(/from\('adviser_door'\)\.(update|insert|delete)/)
  })
})
