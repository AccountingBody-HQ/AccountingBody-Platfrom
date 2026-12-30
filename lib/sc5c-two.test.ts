// SC-5c part B (D744, D746): an ARCHIVED listing can be deleted for good, and
// nothing else can; a corrected address part forwards to the listing's address
// now; a timed-out listing's requests are dropped at once (a stop signal); an
// opener that answers in the same tick is safe; only a real blogspot address is
// a blog; the reminder's once-only key and its "already taken" answer use one
// test of the day. No network (stand-ins only).
import type { IncomingMessage } from 'node:http'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const H = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  fail: '' as '' | 'read' | 'delete' | 'moved',
  asked: [] as string[][],
  mail: { data: { id: 'e1' }, error: null } as { data: unknown; error: { name: string; statusCode: number } | null },
  mailCalls: [] as unknown[],
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (_m: unknown, options?: unknown) => { H.mailCalls.push(options); return H.mail } } } }))
vi.mock('next/cache', () => ({ revalidateTag: () => {}, unstable_cache: (f: unknown) => f }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      let mode = 'select'
      const eqs: string[] = []
      Object.assign(q, {
        select: () => q,
        eq: (c: string, v: string) => { eqs.push(`${c}=${v}`); return q },
        delete: () => { mode = 'delete'; return q },
        maybeSingle: async () => (H.fail === 'read' ? { data: null, error: { code: 'x' } } : { data: H.rows.find(r => eqs.includes(`id=${String(r.id)}`)) ?? null, error: null }),
        then: (res: (v: unknown) => void) => {
          if (mode !== 'delete') { res({ data: H.rows, error: null }); return }
          H.asked.push([...eqs])
          if (H.fail === 'delete') { res({ data: null, error: { code: '42501' } }); return }
          if (H.fail === 'moved') { res({ data: [], error: null }); return }
          const gone = H.rows.filter(r => eqs.includes(`id=${String(r.id)}`) && eqs.includes(`status=${String(r.status)}`))
          H.rows = H.rows.filter(r => !gone.includes(r))
          res({ data: gone.map(r => ({ id: r.id })), error: null })
        },
      })
      return q
    },
  }),
}))

import { handleScholarshipDelete } from '@/lib/scholarships-http'
import { MOVED_LISTINGS, movedListing } from '@/lib/scholarships-public'
import { STATUS_MOVES, slugify, type Scholarship } from '@/lib/scholarships-rules'
import { organisationDomain } from '@/lib/scholarships-parse'
import { sendReminder, type ReminderMail } from '@/lib/scholarships-reminder'
import { pinnedRequest, runLinkCheck, type CheckStore, type DueRow, type LinkDeps, type LinkRecord, type OpenRequest } from '@/lib/scholarships-check'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'

const ROW = {
  id: 'r1', slug: 'alpha-grant', title: 'Alpha Grant', provider: 'Alpha Trust', kind: 'scholarship', levels: ['master'], fields: ['accounting'],
  destination_region: 'europe', destination_countries: ['GB'], eligible_all: true, eligible_countries: [], eligibility_note: '', opens_on: null, deadline: null,
  deadline_note: '', recurring: true, usual_open_month: null, funding: 'full', summary: 'A grant.', benefits: 'Fees.', eligibility: 'Anyone.', how_to_apply: 'Online.',
  official_url: 'https://alpha.example.org/grant', apply_url: '', sources: [{ label: 'Alpha', url: 'https://alpha.example.org/grant', readOn: '2026-12-01' }],
  status: 'archived', published_at: null, last_checked_at: null, updated_at: '2026-12-21T10:00:00+00:00', created_at: '2026-12-21T10:00:00+00:00',
  link_ok: null, link_checked_at: null, link_fail_count: 0, page_fingerprint: null, page_fingerprint_reviewed: null,
}
const req = (body: unknown) => ({ json: async () => body }) as unknown as Parameters<typeof handleScholarshipDelete>[0]
beforeEach(() => { H.rows = [{ ...ROW }, { ...ROW, id: 'r2', slug: 'beta', status: 'published', published_at: '2026-12-21T10:00:00+00:00' }, { ...ROW, id: 'r3', slug: 'gamma', status: 'draft' }]; H.fail = ''; H.asked = []; H.mailCalls = []; H.mail = { data: { id: 'e1' }, error: null } })

describe('SC-5c: an archived listing can be deleted for good, and nothing else can', () => {
  it('an archived listing goes; the delete itself asks for the id AND the archived status', async () => {
    const res = await handleScholarshipDelete(req({ id: 'r1' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual({ deleted: 'r1' })
    expect(H.rows.map(r => r.id)).toStrictEqual(['r2', 'r3'])
    expect(H.asked).toHaveLength(1)
    expect(H.asked[0]).toContain('id=r1')
    expect(H.asked[0]).toContain('status=archived')
  })
  it('a published, closed, draft or waiting listing is refused and stays', async () => {
    for (const id of ['r2', 'r3']) {
      const res = await handleScholarshipDelete(req({ id }))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe(W.deleting.onlyArchived)
    }
    expect(H.rows).toHaveLength(3)
    expect(H.asked).toHaveLength(0)
  })
  it('an unknown listing, a missing id and a body that is not JSON are refused', async () => {
    expect((await handleScholarshipDelete(req({ id: 'nope' }))).status).toBe(404)
    expect((await handleScholarshipDelete(req({}))).status).toBe(400)
    expect((await handleScholarshipDelete(req({ id: 7 }))).status).toBe(400)
    expect((await handleScholarshipDelete({ json: async () => { throw new Error('bad') } } as unknown as Parameters<typeof handleScholarshipDelete>[0])).status).toBe(400)
    expect(H.rows).toHaveLength(3)
  })
  it('a listing that left Archived between the read and the delete is not removed; a failed read or delete says nothing was changed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    H.fail = 'moved'
    const moved = await handleScholarshipDelete(req({ id: 'r1' }))
    expect(moved.status).toBe(400)
    expect((await moved.json()).error).toBe(W.deleting.onlyArchived)
    for (const f of ['read', 'delete'] as const) {
      H.fail = f
      const res = await handleScholarshipDelete(req({ id: 'r1' }))
      expect(res.status).toBe(500)
      expect((await res.json()).error).toBe(W.deleting.failed)
    }
    expect(H.rows).toHaveLength(3)
    vi.restoreAllMocks()
  })
  it('the admin route checks the session before the delete; the screen asks twice; archived still moves only to draft', () => {
    const dir = readdirSync('app/api').find(d => existsSync(`app/api/${d}/scholarships/route.ts`))
    const route = readFileSync(`app/api/${dir}/scholarships/route.ts`, 'utf8')
    expect(route).toMatch(/export async function DELETE\(req: NextRequest\) \{\n {2}if \(!\(await isAuthenticated\(req\)\)\) return signedOutResponse\(\)\n {2}return handleScholarshipDelete\(req\)\n\}/)
    const screen = readFileSync('components/scholarships/ScholarshipsAdmin.tsx', 'utf8')
    expect(screen).toContain("{editing.id && editing.status === 'archived' && (")
    expect(screen).toContain('onClick={() => setConfirmDelete(true)}>{W.deleting.button}')
    expect(screen).toContain('onClick={() => void remove()}>{W.deleting.confirm}')
    expect(screen.split("method: 'DELETE'")).toHaveLength(2)
    // WK4: the browser's own question stands before a move of the status, never in the place of the two steps of the delete.
    expect(screen.split('confirm(')).toHaveLength(2)
    expect(screen).toContain('if (window.confirm(W.moveAsk(W.status[st], st === \'published\' || editing.status === \'published\'))) void save(st)')
    expect(STATUS_MOVES.archived).toStrictEqual(['draft'])
    expect(W.deleting.question('Alpha Grant')).toBe('Delete "Alpha Grant" permanently?')
    expect(W.deleting.done('Alpha Grant')).toBe('Deleted: Alpha Grant')
    // The public reader and the daily check never delete.
    for (const f of ['lib/scholarships-public.ts', 'lib/scholarships-check.ts', 'app/api/cron/check-scholarships/route.ts']) expect(readFileSync(f, 'utf8'), f).not.toContain('.delete(')
    expect(readFileSync('lib/scholarships-http.ts', 'utf8').split('.delete()')).toHaveLength(2)
  })
})

describe('SC-5c: a corrected address part forwards to the listing\'s address now', () => {
  const OLD = 'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships'
  const NEW = 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships'
  const listing = (slug: string) => ({ slug }) as Scholarship
  it('the one corrected address is the one the address maker now gives for the title', () => {
    expect(MOVED_LISTINGS).toStrictEqual({ [OLD]: NEW })
    expect(slugify(`Marie Sk${String.fromCharCode(322)}odowska-Curie Actions (MSCA) Postdoctoral Fellowships`)).toBe(NEW)
  })
  it('forwards only when the old address is gone and the new one is published', () => {
    expect(movedListing(OLD, [listing(NEW), listing('x')])).toBe(NEW)
    expect(movedListing(OLD, [listing(OLD)])).toBeNull()          // not corrected yet: the page itself answers
    expect(movedListing(OLD, [listing(OLD), listing(NEW)])).toBeNull()
    expect(movedListing(OLD, [listing('x')])).toBeNull()          // the listing is not published: an ordinary 404
    expect(movedListing(NEW, [listing(NEW)])).toBeNull()
    expect(movedListing('toString', [listing(NEW)])).toBeNull()
    expect(movedListing('constructor', [])).toBeNull()
  })
  it('the listing page forwards for good, and only after a read that worked', () => {
    const page = readFileSync('app/scholarships/[slug]/page.tsx', 'utf8')
    expect(page).toContain('if (moved) permanentRedirect(listingPath(moved))')
    expect(page.indexOf('const s = await findListing(slug)')).toBeLessThan(page.indexOf('permanentRedirect(listingPath(moved))'))
    expect(page.indexOf('permanentRedirect(listingPath(moved))')).toBeLessThan(page.indexOf('    notFound()\n  }'))
  })
})

describe('SC-5c: the daily check - a stop signal, a same-tick opener, blogspot', () => {
  const URL_ = new URL('https://official.example/page')
  it('a request is dropped the moment its signal is aborted; an aborted signal starts nothing', async () => {
    let destroyed = 0
    let opened = 0
    const silent: OpenRequest = () => { opened++; return { on: () => undefined, end: () => undefined, destroy: () => { destroyed++; return undefined } } }
    const stop = new AbortController()
    const pending = pinnedRequest(URL_, true, ['192.0.2.7', '192.0.2.8'], silent, stop.signal)
    const outcome = expect(pending).rejects.toThrow('link request stopped')
    stop.abort()
    await outcome
    expect([opened, destroyed]).toStrictEqual([1, 1])               // the second address is never tried
    await expect(pinnedRequest(URL_, true, ['192.0.2.7'], silent, stop.signal)).rejects.toThrow('link request failed')
    expect(opened).toBe(1)
  })
  it('an opener that answers in the same tick is safe (the timer exists before the request is opened)', async () => {
    const res = { statusCode: 404, headers: {}, destroy: () => undefined } as unknown as IncomingMessage
    const sameTick: OpenRequest = (_o, onResponse) => { onResponse(res); return { on: () => undefined, end: () => undefined, destroy: () => undefined } }
    expect(await pinnedRequest(URL_, false, ['192.0.2.7'], sameTick)).toStrictEqual({ status: 404, location: null })
  })
  it('a listing that passes its time limit has its requests stopped, and is recorded as "could not tell"', async () => {
    const saved: Record<string, LinkRecord> = {}
    const row: DueRow = { id: 'id-1', official_url: 'https://a.org/p1', apply_url: 'https://a.org/apply', link_fail_count: 1 }
    const store: CheckStore = { due: async () => [row], record: async (id, v) => { saved[id] = v } }
    const signals: (AbortSignal | undefined)[] = []
    const deps: LinkDeps = {
      lookup: async () => ['93.184.216.34'],
      request: (_url, _read, _addresses, signal) => { signals.push(signal); return new Promise((_res, rej) => { signal?.addEventListener('abort', () => rej(new Error('stopped'))) }) },
    }
    const sum = await runLinkCheck(store, deps, () => Date.parse('2027-01-05T04:23:00Z'), 30)
    expect(sum).toMatchObject({ due: 1, checked: 1, unknown: 1, ok: 0, broken: 0 })
    expect(saved['id-1']).toStrictEqual({ link_ok: null, link_fail_count: 1, link_checked_at: '2027-01-05T04:23:00.000Z' })
    expect(signals).toHaveLength(2)
    expect(signals.every(s => s?.aborted === true)).toBe(true)
  })
  it('a listing that ends in time is never stopped', async () => {
    const store: CheckStore = { due: async () => [{ id: 'id-1', official_url: 'https://a.org/p1', apply_url: '', link_fail_count: 0 }], record: async () => {} }
    let seen: AbortSignal | undefined
    const deps: LinkDeps = { lookup: async () => ['93.184.216.34'], request: async (_u, _r, _a, signal) => { seen = signal; return { status: 200, location: null, text: '<p>x</p>' } } }
    expect((await runLinkCheck(store, deps, () => Date.parse('2027-01-05T04:23:00Z'), 5_000)).ok).toBe(1)
    expect(seen?.aborted).toBe(false)
  })
  it('only a real blogspot address is a blog', () => {
    expect(organisationDomain('grants.blogspot.com')).toBe('grants.blogspot.com')
    expect(organisationDomain('www.grants.blogspot.co.uk')).toBe('grants.blogspot.co.uk')
    expect(organisationDomain('grants.blogspot.de')).toBe('grants.blogspot.de')
    expect(organisationDomain('blogspot.com')).toBeNull()
    expect(organisationDomain('blogspot.example.org')).toBe('example.org')
    expect(organisationDomain('news.blogspot.example.ac.uk')).toBe('example.ac.uk')
    expect(organisationDomain('blogspot.daad.de')).toBe('daad.de')
  })
})

describe('SC-5c: migration 0055 - the delete right and the one corrected address part', () => {
  const SQL = readFileSync('migrations/0055_scholarships_delete_right.sql', 'utf8')
  const b = SQL.slice(SQL.indexOf('BEGIN;\nSET LOCAL'), SQL.indexOf('COMMIT;\n') + 8)
  it('Part B grants the server DELETE and nothing to the browser roles; it changes one address part and nothing else', () => {
    expect(SQL).toContain('NOT APPLIED')
    expect(b.split('GRANT ')).toHaveLength(2)
    expect(b).toContain('GRANT DELETE ON TABLE public.scholarships TO service_role;')
    expect(b).not.toMatch(/anon,|TO anon|TO authenticated|TO public/i)
    expect(b).not.toMatch(/ALTER TABLE|DROP (TABLE|COLUMN|CONSTRAINT|POLICY)|DELETE FROM|TRUNCATE|INSERT INTO|CREATE POLICY|DISABLE ROW/)
    expect(b.split('UPDATE public.scholarships')).toHaveLength(2)
    expect(b).toContain(`   SET slug = '${Object.values(MOVED_LISTINGS)[0]}', updated_at = now()\n WHERE slug = '${Object.keys(MOVED_LISTINGS)[0]}';`)
    expect(b).toContain("IF server_rights <> 'INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'sc5c_stop")
    expect(b).toContain("IF server_rights <> 'DELETE,INSERT,SELECT,UPDATE' THEN RAISE EXCEPTION 'sc5c_check_failed")
    expect(b).toContain("SET LOCAL lock_timeout = '3s';")
    expect(b.trimEnd().endsWith('COMMIT;')).toBe(true)
  })
  it('Part A and Part C are comments only; the file is plain ASCII', () => {
    const rest = SQL.replace(b, '')
    for (const line of rest.split('\n')) expect(line === '' || line.startsWith('--'), line).toBe(true)
    expect(rest).toContain('-- REVOKE DELETE ON TABLE public.scholarships FROM service_role;')
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(SQL)).toBe(true)
  })
})

describe('SC-5c: the reminder - one test of the day for the key and for "already taken"', () => {
  const mail: ReminderMail = { subject: 's', text: 't', html: '<p>t</p>', count: 1 }
  it('"already taken" counts as sent only when the once-only key was really sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    H.mail = { data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }
    expect(await sendReminder(mail, '2026-12-28')).toBe(true)
    expect(H.mailCalls[0]).toStrictEqual({ idempotencyKey: 'scholarship-reminder/2026-12-28' })
    expect(await sendReminder(mail, 'monday')).toBe(false)           // no key was sent, so this answer is a failure
    expect(H.mailCalls[1]).toBeUndefined()
    expect(await sendReminder(mail)).toBe(false)
    vi.restoreAllMocks()
  })
})
