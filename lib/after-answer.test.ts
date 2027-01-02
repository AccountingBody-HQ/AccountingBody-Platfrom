// SM1: work after the answer: handed over inside a request, done at once outside one, and no fault of it reaches the visitor.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { afterAnswer } from './after-answer'

const H = vi.hoisted(() => ({ queue: [] as (() => Promise<unknown>)[], inside: true, told: [] as string[] }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => { if (!H.inside) throw new Error('outside a request'); H.queue.push(work) } }))
vi.mock('./report-error', () => ({ reportServerError: (label: string, _: unknown, more: { code: string }) => { H.told.push(`${label}: ${more.code}`) } }))
beforeEach(() => { H.queue.length = 0; H.told.length = 0; H.inside = true })

describe('work after the answer', () => {
  it('inside a request it is handed over, so a mail service that never answers holds nobody', async () => {
    let begun = false
    await afterAnswer('a letter', () => { begun = true; return new Promise(() => {}) })
    expect([H.queue.length, begun]).toEqual([1, false]); void H.queue[0](); expect(begun).toBe(true)
  })
  it('outside a request it is done at once', async () => {
    H.inside = false; let done = false
    await afterAnswer('a letter', async () => { done = true }); expect([H.queue.length, done]).toEqual([0, true])
  })
  it('a fault is reported and goes no further, either way', async () => {
    const work = async () => { throw new Error('the line broke') }
    await afterAnswer('letter', work); await H.queue[0](); H.inside = false; await afterAnswer('notice', work)
    expect(H.told).toEqual(['work after the answer failed: letter', 'work after the answer failed: notice'])
  })
})
