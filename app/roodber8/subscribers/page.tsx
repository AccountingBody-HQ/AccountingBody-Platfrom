/* eslint-disable @typescript-eslint/no-explicit-any */
import { keptTopics, topicsSaid } from '@/lib/newsletter-topics'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminPartNote, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { csvCell } from '@/lib/csv-cell'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { StatusBadge, DeleteButton } from '@/components/roodber8/AdminActions'
import { countStatuses, londonDate } from '@/lib/admin-records'
import { Users } from 'lucide-react'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

async function getSubscribers(filters: { status?: string; source?: string; platform?: string; address?: string }) {
  noStore()
  const supabase = getServerSupabase('admin')
  const platformFilter = filters.platform || 'ab'
  const make = () => {
    let query = supabase.from('email_subscribers').select('*', { count: 'exact' }).eq('platform', platformFilter).neq('status', 'pending').order('subscribed_at', { ascending: false }).order('id')
    if (filters.status) query = query.eq('status', filters.status)
    if (filters.source) query = query.eq('source', filters.source)
    if (filters.address) query = query.ilike('email', `%${filters.address}%`)
    return query
  }
  // The numbers count both states of the site, whatever is chosen below.
  const countOf = (state: string) => supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platformFilter).eq('status', state)
  // An address is short: more of them can be read at once than of any other list.
  const [list, counts] = await Promise.all([readAdminList<any>(make, 20000), countStatuses(['subscribed', 'unsubscribed'], countOf)])
  return { list, counts }
}

async function getSources(platform: string = 'ab') {
  noStore()
  const supabase = getServerSupabase('admin')
  const list = await readAdminList<any>(() => supabase.from('email_subscribers').select('source', { count: 'exact' }).eq('platform', platform).not('source', 'is', null).order('id'), 20000)
  return { list, names: Array.from(new Set(list.rows.map((r: any) => r.source).filter(Boolean))) as string[] }
}

export default async function SubscribersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; source?: string; platform?: string; search?: string }>
}) {
  await requireAdmin()
  const sp     = firstWords(await searchParams)
  const status = sp.status ?? ''
  const source = sp.source ?? ''
  const platform = sp.platform ?? 'ab'
  const address = (sp.search ?? '').replace(/[,()%\\]/g, '').trim()

  const [{ list, counts }, { list: sourceList, names: sources }] = await Promise.all([
    getSubscribers({ status, source, platform, address }),
    getSources(platform),
  ])

  const { rows: subscribers, total } = list
  const both = counts.subscribed === null || counts.unsubscribed === null ? '—' : counts.subscribed + counts.unsubscribed

  const csvRows   = subscribers.map((s: any) => [s.email, s.status ?? 'subscribed', s.source ?? '', s.subscribed_at ?? '', topicsSaid(keptTopics(s.topics))].map(csvCell).join(',')).join('\n')
  const csvContent = 'email,status,source,subscribed_at,wants\n' + csvRows

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      <div className="flex items-start justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Subscribers</h1>
          <p className="text-sm" style={{ color: '#8a98b3' }}>Email list from footer and homepage sign-up forms</p>
        </div>
        <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent)} download="subscribers.csv"
          className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
          style={{ background: '#047857', color: '#ffffff' }}>
          Export CSV
        </a>
        <p className="text-xs w-full lg:w-auto lg:max-w-[11rem]" style={{ color: '#8a98b3' }}>The file holds personal data: delete it when you are done.</p>
      </div>

      <ListNote notes={[adminListNote(list, 'subscribers'), adminPartNote(sourceList, 'choices of source')]} />

      {/* Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {[
          { label: 'All addresses',     value: both,              color: '#C9982A', bg: 'rgba(212,160,23,0.08)',  border: 'rgba(212,160,23,0.2)'  },
          { label: 'Subscribed',        value: counts.subscribed ?? '—',   color: '#34d399', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)'  },
          { label: 'Unsubscribed',      value: counts.unsubscribed ?? '—', color: '#f87171', bg: 'rgba(239,68,68,0.08)',   border: 'rgba(239,68,68,0.2)'   },
        ].map(s => (
          <div key={s.label} className="rounded-2xl border p-4" style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-2xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="rounded-2xl border p-4 mb-6 flex items-center gap-3 flex-wrap"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <form method="GET" className="flex items-center gap-3 flex-wrap">
          <input name="search" aria-label="Search an address" defaultValue={address} placeholder="Search an address…"
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: '#ffffff' }} />
          <select name="platform" aria-label="Site" defaultValue={platform}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: '#ffffff' }}>
            <option value="ab">AccountingBody</option>
            <option value="et">EthioTax</option>
          </select>
          <select name="status" aria-label="Status" defaultValue={status}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: status ? '#ffffff' : '#8a98b3' }}>
            <option value="">All statuses</option>
            <option value="subscribed">Subscribed</option>
            <option value="unsubscribed">Unsubscribed</option>
            <option value="bounced">Could not be reached</option>
            <option value="complained">Marked as spam</option>
          </select>
          <select name="source" aria-label="Source" defaultValue={source}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: source ? '#ffffff' : '#8a98b3' }}>
            <option value="">All sources</option>
            {sources.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Filter
          </button>
          {(status || source || address) && (
            <a href={'/roodber8/subscribers?platform=' + platform} className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</a>
          )}
        </form>
      </div>

      {/* Table */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <Users size={16} style={{ color: '#10b981' }} />
          <h2 className="text-white font-bold text-sm">All Subscribers</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399' }}>
            {total}
          </span>
        </div>

        {subscribers.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>
            No subscribers{status || source || address ? ' matching filters' : ' yet'}.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {subscribers.map((item: any) => (
              <div key={item.id} className="px-6 py-3.5 flex items-center gap-4 hover:bg-white/[0.01] transition-colors flex-wrap sm:flex-nowrap">
                <div className="flex-1 min-w-[11rem] sm:min-w-0">
                  <p className="text-white text-sm font-semibold truncate">{item.email}</p>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    {item.source && (
                      <span className="text-xs" style={{ color: '#7c8aa5' }}>{item.source}</span>
                    )}
                    <span className="text-xs" style={{ color: '#7c8aa5' }}>
                      {keptTopics(item.topics) ? 'wants ' + topicsSaid(keptTopics(item.topics)) + ' · ' : ''}{londonDate(item.subscribed_at)}{['unsubscribed', 'bounced', 'complained'].includes(item.status) && item.unsubscribed_at ? ' · left ' + londonDate(item.unsubscribed_at) : ''}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 flex-wrap sm:shrink-0">
                  <StatusBadge id={item.id} table="email_subscribers" currentStatus={item.status ?? 'subscribed'} />
                  <DeleteButton id={item.id} table="email_subscribers" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
