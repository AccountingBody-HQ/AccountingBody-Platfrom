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
}

/** `query` makes a NEW query each time, with `{ count: 'exact' }` and an order that ends on a unique column. */
export async function readAdminList<T>(query: () => Paged, limit = ADMIN_LIST_LIMIT): Promise<AdminList<T>> {
  const rows: T[] = []
  let total = 0
  for (;;) {
    let page: Awaited<ReturnType<Paged['range']>>
    try { page = await query().range(rows.length, Math.min(rows.length + PAGE, limit) - 1) } catch (e) {
      reportServerError('admin list read broke off', e, { area: 'admin' })
      return { rows: [], total: 0, failed: true }
    }
    // A list that became shorter while it was read: the service refuses a page past its end. What was read stands.
    if (page.error?.code === 'PGRST103' && rows.length > 0) return { rows, total: rows.length, failed: false }
    if (page.error || !Array.isArray(page.data)) {
      const error = page.error ?? new Error('no data')
      reportServerError('admin list read failed', error, { area: 'admin' })
      return { rows: [], total: 0, failed: true }
    }
    rows.push(...(page.data as T[]))
    total = Math.max(page.count ?? 0, rows.length)
    if (page.data.length === 0 || rows.length >= limit || rows.length >= total) return { rows, total, failed: false }
  }
}

/** What the admin is told above a list; null when the list is whole. */
export function adminListNote(list: Pick<AdminList<unknown>, 'total' | 'failed'> & { rows: readonly unknown[] }, name: string): string | null {
  if (list.failed) return `The ${name} could not be read just now. Nothing shown below is the real state: load the page again.`
  if (list.rows.length < list.total) return `Only the newest ${list.rows.length.toLocaleString('en-GB')} of ${list.total.toLocaleString('en-GB')} ${name} are read here, also in the numbers and in the CSV file. Choose a filter to see older ones.`
  return null
}
