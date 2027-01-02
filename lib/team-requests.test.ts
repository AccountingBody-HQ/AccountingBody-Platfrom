// TB1: a request of the team's screens that cannot be read is refused in words, never with an empty fault; a job source keeps to
// the names that the jobs table takes.
import { readFileSync, readdirSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PROVIDER_SOURCES, providerProblem, sourceNameOf } from './provider-rules'

vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => true, signedOutResponse: () => new Response(null, { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => new Proxy({}, { get: () => { throw new Error('no question to the database is expected') } }) }))
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

const TEAM = readdirSync('app/api').find(d => { try { return readdirSync(`app/api/${d}`).includes('providers') } catch { return false } })!
const unread = (method: string, body?: string) => new NextRequest('https://accountingbody.com/api/x', { method, ...(body === undefined ? {} : { body }) })

describe('a request that cannot be read', () => {
  const routes: [string, string, object][] = [['providers', 'PATCH', {}], ['articles/import', 'POST', {}], ['articles/[articleId]', 'PATCH', { articleId: 'a' }], ['questions/[setId]', 'PATCH', { setId: 's' }], ['questions/[setId]', 'DELETE', { setId: 's' }]]
  it.each(routes)('%s %s answers 400 with a sentence', async (path, method, params) => {
    const route = await import(/* @vite-ignore */ `../app/api/${TEAM}/${path}/route.ts`) as Record<string, (r: NextRequest, c: unknown) => Promise<Response>>
    for (const body of [undefined, 'not json', 'null', '[]', '"word"', '7']) {
      const res = await route[method](unread(method, body), { params: Promise.resolve(params) })
      expect([path, body, res.status]).toEqual([path, body, 400]); expect(typeof (await res.json()).error).toBe('string')
    }
  })
})

describe('the name of a job source', () => {
  it('is one that the jobs table takes, or empty; any other is refused before it is kept', () => {
    for (const name of [...PROVIDER_SOURCES, '', null, undefined]) expect(providerProblem({ source_name: name })).toBeNull()
    for (const name of ['employer', 'Reed', 'my source']) expect(providerProblem({ source_name: name })).toContain('must be one of: careerjet')
    const rule = /jobs_source_check[\s\S]{0,40}?CHECK[^;]*;/.exec(readFileSync(`migrations/${readdirSync('migrations').find(f => f.startsWith('0001'))}`, 'utf8'))?.[0] ?? ''
    expect([...rule.matchAll(/'([a-z-]+)'/g)].map(m => m[1]).sort()).toEqual(['employer', ...PROVIDER_SOURCES].sort())
  })
})

describe('WL1: the name a source brings its jobs in under', () => {
  it('is its own, or the adapter\'s, and is always one that the import takes', async () => {
    const names = (await import('./adapters/index')), keys = [...readFileSync('lib/adapters/index.ts', 'utf8').matchAll(/^\s*'([a-z-]+)':\s+\w+Adapter,/gm)].map(m => m[1])
    expect(names).toBeTruthy(); expect(keys).toContain('rss'); expect(sourceNameOf({ source_name: 'reed', adapter_key: 'generic-rest' })).toBe('reed')
    for (const adapter_key of keys) for (const source_name of [null, '', undefined]) expect([adapter_key, PROVIDER_SOURCES.includes(sourceNameOf({ source_name, adapter_key }) as never)]).toEqual([adapter_key, true])
  })
})
