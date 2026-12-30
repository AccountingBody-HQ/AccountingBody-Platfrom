// lib/admin-list.ts — how a list of the admin is read (WK2).
// The database service gives at most a set number of rows to one request (often 1,000) and says nothing of the rest, so
// a long list, its tiles and its CSV file ended there without a word. Here the list is read in pages up to a stated
// limit, and the page is told when the list was cut and when it could not be read: a failed read is never an empty list.
import { reportServerError } from '@/lib/report-error'

export const ADMIN_LIST_LIMIT = 5000
const PAGE = 1000

interface Paged {
  range(from: number, to: number): PromiseLike<{ data: unknown; error: { code?: unknown } | null; count: number | null }>
}

export interface AdminList<T> {
  rows: T[]
  /** How many rows there are, also when not all were read. */
  total: number
  failed: boolean
  /** The rows never stood still while they were read (three times): one may be missing or stand twice. */
  moved?: true
}

/**
 * `query` makes a NEW query each time, with `{ count: 'exact' }` and an order that ends on a unique column. A row that
 * comes or goes between two pages moves all the others, so one would come twice or be jumped over: when the number
 * changes on the way, the list is read again from the start, at most twice; then what was read last stands, and says so.
 * One that comes while another goes leaves the number as it was (PA5): so each page begins with the last row of the page
 * before it, and when that row is another one, the rows have moved.
 */
export async function readAdminList<T>(query: () => Paged, limit = ADMIN_LIST_LIMIT, again = 2): Promise<AdminList<T>> {
  const rows: T[] = []
  let total = 0, moved = false
  const done = (all: number): AdminList<T> => ({ rows, total: all, failed: false, ...(moved ? { moved: true as const } : {}) })
  for (;;) {
    const seen = rows.length > 0 ? 1 : 0, from = rows.length - seen
    let page: Awaited<ReturnType<Paged['range']>>
    try { page = await query().range(from, Math.min(from + PAGE, limit) - 1) } catch (e) {
      reportServerError('admin list read broke off', e, { area: 'admin' })
      return { rows: [], total: 0, failed: true }
    }
    // A list that became shorter while it was read: the service refuses a page past its end.
    const past = page.error?.code === 'PGRST103' && rows.length > 0
    const other = seen === 1 && !page.error && Array.isArray(page.data) && JSON.stringify(page.data[0]) !== JSON.stringify(rows[from])
    if (past || other || (rows.length > 0 && page.count !== null && page.count !== total)) {
      if (again > 0) return readAdminList<T>(query, limit, again - 1)
      moved = true
      if (past) return done(rows.length)
    }
    if (page.error || !Array.isArray(page.data) || (page.count === null && page.data.length >= PAGE)) {
      const error = page.error ?? new Error('no data')
      reportServerError('admin list read failed', error, { area: 'admin' })
      return { rows: [], total: 0, failed: true }
    }
    const fresh = (page.data as T[]).slice(seen)
    rows.push(...fresh)
    total = Math.max(page.count ?? 0, rows.length)
    if (fresh.length === 0 || rows.length >= limit || rows.length >= total) return done(total)
  }
}

/** What the admin is told above a list; null when the list is whole. */
export function adminListNote(list: Pick<AdminList<unknown>, 'total' | 'failed' | 'moved'> & { rows: readonly unknown[] }, name: string, cut = 'This is so in the numbers and in the CSV file too. Choose a filter to see older ones.'): string | null {
  if (list.failed) return `The ${name} could not be read just now. Nothing shown below is the real state: load the page again.`
  if (list.rows.length < list.total) return `Only the newest ${list.rows.length.toLocaleString('en-GB')} of ${list.total.toLocaleString('en-GB')} ${name} are read here. ${cut}`
  return list.moved ? `The ${name} were changing while they were read: one may be missing or stand twice. Load the page again.` : null
}

/** The same for what only stands beside a list (its choices, its numbers): the list itself is right, and what was read of a part is not "the newest" (PA5). */
export function adminPartNote(list: Pick<AdminList<unknown>, 'total' | 'failed' | 'moved'> & { rows: readonly unknown[] }, name: string): string | null {
  if (list.failed) return `The ${name} could not be read just now. The list itself is right. Load the page again to see them.`
  if (list.rows.length < list.total) return `Only ${list.rows.length.toLocaleString('en-GB')} of ${list.total.toLocaleString('en-GB')} ${name} are read here. The list itself is right.`
  return null
}

export const NUMBERS_NOT_READ = 'Some of the numbers or lists on this page could not be read just now: they show 0 or nothing, which is not the real state. Load the page again.'

/**
 * For a page that makes many small reads: `all` gives their answers as Promise.all does, `one` gives a read's value or a
 * stand-in, and `note` says above the page when any of them failed (each is reported once).
 */
export function adminReads() {
  let failed = 0
  const fail = (error: unknown) => {
    failed += 1
    if (failed === 1) reportServerError('admin page number read failed', error, { area: 'admin' })
  }
  return {
    async all<T extends readonly unknown[]>(reads: readonly [...{ [K in keyof T]: PromiseLike<T[K]> }]): Promise<T> {
      const answers = await Promise.all(reads)
      for (const a of answers) { const error = (a as { error?: unknown } | null)?.error; if (error) fail(error) }
      return answers as unknown as T
    },
    async one<T>(read: Promise<T>, standIn: T): Promise<T> {
      try { return await read } catch (error) { fail(error); return standIn }
    },
    note: (): string | null => (failed > 0 ? NUMBERS_NOT_READ : null),
  }
}
