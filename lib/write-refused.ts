// What the team reads when the database did not take a change (PA5): never the database's own words, which name tables and rules
// and help nobody. With a code the database refused, and nothing was saved; without one nobody answered, and it may stand.
import { reportServerError } from '@/lib/report-error'

export const WRITE_REFUSED = 'The database did not take this. Nothing was saved. Try again; if it happens again, tell the adviser.'
export const WRITE_UNSURE = 'No answer came, so it is not known whether this was saved. Reload the page and look before you press again.'
export const READ_REFUSED = 'This could not be read just now. Nothing was changed. Try again.'

/** `after`: what must be read anew when the change may stand. */
export function writeRefused(error: { code?: string } | null | undefined, after?: () => void): { body: { error: string }; status: number } {
  const code = error?.code ?? ''
  reportServerError('admin change not taken', new Error(code === '' ? 'no answer' : 'refused'), { area: 'admin', ...(code === '' ? {} : { code }) })
  if (code !== '') return { body: { error: WRITE_REFUSED }, status: 500 }
  after?.()
  return { body: { error: WRITE_UNSURE }, status: 504 }
}
