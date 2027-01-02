// W2-1 (D354): the admin's page for the newsletter: write an issue, test it, send it to the confirmed subscribers of one site,
// and see what was sent before. The list shows our own words and numbers; no address is on this page.
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import NewsletterIssue, { type Opened, type Running, type Waiting } from '@/components/roodber8/NewsletterIssue'
import IssueCame from '@/components/roodber8/IssueCame'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import { londonDate } from '@/lib/admin-records'
import { ISSUE_COLUMNS, countConfirmed, countOnStatement, countPressed, countUnproven, dayLoad, isIssueId, londonTime, PENDING_SAFE_MS, type IssueRow } from '@/lib/newsletter-send'
import { SITE_NAMES, stateWords } from '@/lib/newsletter-words'
import { keptTopics, topicsSaid } from '@/lib/newsletter-topics'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ draft?: string; send?: string; write?: string }> }) {
  await requireAdmin()
  noStore()
  const supabase = getServerSupabase('admin')
  const { draft, send, write } = firstWords(await searchParams)
  const [list, ab, et, abLeft, etLeft, sentToday, abBy, etBy, abSaid, etSaid] = await Promise.all([
    readAdminList<IssueRow>(() => supabase.from('newsletter_sends').select(ISSUE_COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }), 200),
    countConfirmed(supabase, 'ab'), countConfirmed(supabase, 'et'), countUnproven(supabase, 'ab'), countUnproven(supabase, 'et'), dayLoad(supabase, new Date()), countPressed(supabase, 'ab'), countPressed(supabase, 'et'), countOnStatement(supabase, 'ab'), countOnStatement(supabase, 'et'),
  ])
  const issues = list.rows, now = Date.now()
  // NL6: a send can wait for days, and each site can have one: every send under way is shown, the one named in the address
  // first (else the first of them); `write` or an opened draft asks for the form, and the sends are then named above it.
  const under = issues.filter(issue => issue.state === 'sending')
  // A draft opened from the list below (its id stands in the address; it names no person).
  const kept = isIssueId(draft) ? issues.find(issue => issue.id === draft && (issue.state === 'draft' || issue.state === 'tested')) : undefined
  const opened: Opened | null = kept ? { id: kept.id, platform: kept.platform, subject: kept.subject, text: kept.body, tested: kept.state === 'tested', hash: kept.body_hash, topics: keptTopics(kept.topics), begin: kept.begin_at ?? null } : null
  const open = write === '1' || kept ? undefined : under.find(issue => isIssueId(send) && issue.id === send) ?? under[0]
  const running: Running | null = open ? { id: open.id, platform: open.platform, subject: open.subject, total: open.total, sent: open.sent, failed: open.failed, asks: !open.moved_at, question: !!open.pending_at && now - Date.parse(open.pending_at) > PENDING_SAFE_MS } : null
  const waiting: Waiting[] = under.filter(issue => issue.id !== open?.id).map(issue => ({ id: issue.id, platform: issue.platform, subject: issue.subject, total: issue.total, sent: issue.sent }))

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-1">Newsletter</h1>
        <p className="text-sm" style={{ color: '#8a98b3' }}>One issue to the confirmed subscribers of one site. Every e-mail carries its own unsubscribe link.</p>
      </div>

      <ListNote notes={[adminListNote(list, 'issues')]} />

      {/* The screen is one and the same for an address: when the page is read again after a send (the draft that was opened is then
          an issue that went), the screen must stay, with what it says. */}
      <NewsletterIssue key={isIssueId(draft) ? draft : isIssueId(send) && open?.id === send ? 'send-' + send : write === '1' ? 'write' : 'new'} waiting={waiting} confirmed={{ ab, et }} pressed={{ ab: abBy, et: etBy }} stated={{ ab: abSaid, et: etSaid }} unproven={{ ab: abLeft, et: etLeft }} sentToday={sentToday} running={running} opened={opened} />

      <h2 className="text-lg font-bold text-white mt-10 mb-4">Issues so far</h2>
      {issues.length === 0 ? (
        <p className="text-sm" style={{ color: '#8a98b3' }}>No issue has been written yet.</p>
      ) : (
        <div className="relative rounded-2xl border overflow-x-auto" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
          <table className="table-dark w-full text-sm">
            <caption className="sr-only">The issues of the newsletter, the newest first</caption>
            <thead>
              <tr style={{ color: '#8a98b3' }}>
                {['Day', 'Site', 'Subject', 'State', 'Sent'].map(head => <th key={head} scope="col" className="text-left font-bold px-4 py-3">{head}</th>)}
              </tr>
            </thead>
            <tbody>
              {issues.map(issue => (
                <tr key={issue.id} className="border-t" style={{ borderColor: '#1a2238' }}>
                  <td className="px-4 py-3 whitespace-nowrap" style={{ color: '#8a98b3' }}>{londonDate(issue.finished_at ?? issue.started_at ?? issue.created_at, true)}</td>
                  <td className="px-4 py-3 text-white whitespace-nowrap">{SITE_NAMES[issue.platform]}</td>
                  <td className="px-4 py-3 text-white break-words">{issue.subject}{keptTopics(issue.topics) && <span className="block text-xs" style={{ color: '#8a98b3' }}>{topicsSaid(keptTopics(issue.topics))}</span>}</td>
                  <td className="px-4 py-3 text-white whitespace-nowrap">{stateWords(issue)}{issue.begin_at && <span className="block text-xs" style={{ color: '#8a98b3' }}>{Date.parse(issue.begin_at) > now ? `begins ${londonTime(issue.begin_at)}` : `due since ${londonTime(issue.begin_at)}; it begins as soon as there is room`}</span>}{(issue.state === 'draft' || issue.state === 'tested') && <> · <a href={`?draft=${issue.id}`} className="underline" style={{ color: '#e8b030' }}>Open<span className="sr-only"> the draft {issue.subject}</span></a></>}{issue.state === 'sending' && <> · <a href={`?send=${issue.id}`} className="underline" style={{ color: '#e8b030' }}>Open<span className="sr-only"> the send {issue.subject}</span></a></>}</td>
                  <td className="px-4 py-3 text-white whitespace-nowrap">{issue.state === 'sending' || issue.state === 'sent' ? `${issue.sent.toLocaleString('en-GB')} of ${issue.total.toLocaleString('en-GB')}${issue.failed ? `, ${issue.failed} stepped over` : ''}` : '—'}{issue.started_at && <IssueCame id={issue.id} subject={issue.subject} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
