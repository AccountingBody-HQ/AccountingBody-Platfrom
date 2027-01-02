// SM1: work that the visitor need not wait for (a letter, a notice to the team) runs once the answer is on its way, so a slow
// mail service cannot hold a page back. Outside a request (a test, a script) there is no answer to wait for: it runs at once.
// The work reports its own faults; one that gets away is reported here, and never reaches the visitor.
import { after } from 'next/server'
import { errorCode } from './newsletter-signup'
import { reportServerError } from './report-error'

export async function afterAnswer(/** a short fixed word for the report */ what: string, work: () => Promise<unknown>): Promise<void> {
  const safely = async () => { try { await work() } catch (error) { console.error('work after the answer failed', errorCode(error)); reportServerError('work after the answer failed', error, { area: 'public', code: what }) } }
  try { after(safely) } catch { await safely() }
}
