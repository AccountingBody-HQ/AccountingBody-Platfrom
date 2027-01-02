/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, readAdminList } from '@/lib/admin-list'
import { roleWords } from '@/lib/role-words'
import ListNote from '@/components/roodber8/ListNote'
import { csvCell } from '@/lib/csv-cell'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { DeleteButton, NotesField } from '@/components/roodber8/AdminActions'
import ReplyButton from '@/components/roodber8/ReplyButton'
import { RECORD_STATUSES, countStatuses, londonDate } from '@/lib/admin-records'
import { EmployerStatusButtons } from '@/components/roodber8/EmployerActions'
import { Building2, Search } from 'lucide-react'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

// ── Platform segmented filter (All / AB / ET) — additive with search + status ──
const PLATFORM_SEGMENTS = [
  { value: '',   label: 'All' },
  { value: 'ab', label: 'AB'  },
  { value: 'et', label: 'ET'  },
]
const SEGMENT_ACTIVE   = { background: 'rgba(201,152,42,0.15)', border: '1px solid #C9982A', color: '#C9982A', borderRadius: 6, padding: '3px 10px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }
const SEGMENT_INACTIVE = { background: 'transparent', border: '1px solid #1f2937', color: '#94a3b8', borderRadius: 6, padding: '3px 10px', fontSize: '0.75rem', fontWeight: 500, cursor: 'pointer' }

function platformHref(basePath: string, current: { search?: string; status?: string }, platform: string) {
  const params = new URLSearchParams()
  if (current.search) params.set('search', current.search)
  if (current.status) params.set('status', current.status)
  if (platform) params.set('platform', platform)
  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

// ── Per-row platform badge — never hides a record's platform, shows "—" if unknown ──
const AB_BADGE_STYLE = { background: 'rgba(96,165,250,0.12)', border: '1px solid rgba(96,165,250,0.4)', color: '#93c5fd', fontSize: '0.65rem', fontWeight: 600, padding: '1px 6px', borderRadius: 4, letterSpacing: '0.05em' }
const ET_BADGE_STYLE = { background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.4)', color: '#4ade80', fontSize: '0.65rem', fontWeight: 600, padding: '1px 6px', borderRadius: 4, letterSpacing: '0.05em' }

function PlatformBadges({ platform }: { platform: unknown }) {
  const values = Array.isArray(platform) ? platform : (platform ? [platform] : [])
  const hasAB = values.includes('ab')
  const hasET = values.includes('et')
  if (!hasAB && !hasET) {
    return <span className="text-xs" style={{ color: '#7c8aa5' }}>—</span>
  }
  return (
    <>
      {hasAB && <span style={AB_BADGE_STYLE}>AB</span>}
      {hasET && <span style={ET_BADGE_STYLE}>ET</span>}
    </>
  )
}

async function getEmployerBriefs(filters: { safeSearch?: string; status?: string; platform?: string }) {
  noStore()
  const supabase = getServerSupabase('admin')
  const make = () => {
    let query = supabase
      .from('employer_briefs')
      .select('*', { count: 'exact' })
      .neq('status', 'pending_confirmation')
      .order('created_at', { ascending: false })
      .order('id')
    if (filters.status)   query = query.eq('status', filters.status)
    if (filters.platform) query = query.eq('platform', filters.platform)
    if (filters.safeSearch) query = query.or(
      `company_name.ilike.%${filters.safeSearch}%,contact_name.ilike.%${filters.safeSearch}%,contact_email.ilike.%${filters.safeSearch}%,role_title.ilike.%${filters.safeSearch}%`
    )
    return query
  }
  // The numbers count every state, whatever state is chosen; a brief whose address is not confirmed is counted, not listed.
  const countOf = (state: string) => {
    let query = supabase.from('employer_briefs').select('id', { count: 'exact', head: true }).eq('status', state)
    if (filters.platform) query = query.eq('platform', filters.platform)
    if (filters.safeSearch) query = query.or(
      `company_name.ilike.%${filters.safeSearch}%,contact_name.ilike.%${filters.safeSearch}%,contact_email.ilike.%${filters.safeSearch}%,role_title.ilike.%${filters.safeSearch}%`
    )
    return query
  }
  const [list, counts] = await Promise.all([readAdminList<any>(make), countStatuses(['pending_confirmation', ...RECORD_STATUSES.employer_briefs], countOf)])
  return { list, counts }
}

export default async function EmployersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; platform?: string }>
}) {
  await requireAdmin()
  const sp         = firstWords(await searchParams)
  const safeSearch = (sp.search ?? '').replace(/[,()]/g, '')
  const status     = sp.status   ?? ''
  const platform   = sp.platform ?? ''
  const { list, counts } = await getEmployerBriefs({ safeSearch, status, platform })
  const briefs = list.rows

  const csvRows = briefs.map((r: any) => [
    r.company_name ?? '', r.contact_name ?? '', r.contact_email ?? '',
    r.role_title ?? '', r.contract_type ?? '', r.location ?? '',
    r.salary_budget ?? '', r.status ?? '', r.platform ?? '', r.created_at ?? ''
  ].map(csvCell).join(',')).join('\n')
  const csvContent = 'company,contact_name,contact_email,role_title,contract_type,location,salary_budget,status,platform,created_at\n' + csvRows

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      <div className="flex items-start justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Employer Briefs</h1>
          <p className="text-sm" style={{ color: '#8a98b3' }}>
            {briefs.length} {briefs.length === 1 ? 'brief' : 'briefs'}{safeSearch || status || platform ? ' in this choice' : ''}{counts.pending_confirmation ? ` · ${counts.pending_confirmation} more wait for the employer to confirm the e-mail address` : ''}
          </p>
        </div>
        <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent)} download="employer-briefs.csv"
          className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
          style={{ background: '#047857', color: '#ffffff' }}>
          Export CSV
        </a>
        <p className="text-xs w-full lg:w-auto lg:max-w-[11rem]" style={{ color: '#8a98b3' }}>The file holds personal data: delete it when you are done.</p>
      </div>

      <ListNote notes={[adminListNote(list, 'briefs')]} />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Pending Review',  value: counts.pending ?? '—',   color: '#fbbf24', bg: 'rgba(245,158,11,0.08)',  border: 'rgba(245,158,11,0.2)'  },
          { label: 'Reviewing',       value: counts.reviewing ?? '—', color: '#60a5fa', bg: 'rgba(37,99,235,0.08)',   border: 'rgba(37,99,235,0.2)'   },
          { label: 'Placed',          value: counts.placed ?? '—',    color: '#34d399', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)'  },
          { label: 'Closed',          value: counts.closed ?? '—',    color: '#94a3b8', bg: 'rgba(148,163,184,0.08)', border: 'rgba(148,163,184,0.2)' },
        ].map(s => (
          <div key={s.label} className="rounded-2xl border p-4"
            style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-2xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="rounded-2xl border p-4 mb-6 flex flex-col gap-3"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="flex items-center gap-1">
          {PLATFORM_SEGMENTS.map(seg => (
            <a key={seg.value || 'all'}
              href={platformHref('/roodber8/employers', { search: safeSearch, status }, seg.value)}
              style={platform === seg.value ? SEGMENT_ACTIVE : SEGMENT_INACTIVE}>
              {seg.label}
            </a>
          ))}
        </div>
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <input type="hidden" name="platform" value={platform} />
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} placeholder="Search company, contact or role..."
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <select name="status" aria-label="Status" defaultValue={status}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: status ? '#ffffff' : '#8a98b3' }}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="reviewing">Reviewing</option>
            <option value="placed">Placed</option>
            <option value="closed">Closed</option>
          </select>
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Filter
          </button>
          {(safeSearch || status || platform) && (
            <a href="/roodber8/employers" className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</a>
          )}
        </form>
      </div>

      {/* Brief list */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <Building2 size={16} style={{ color: '#60a5fa' }} />
          <h2 className="text-white font-bold text-sm">Employer Briefs</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa' }}>
            {briefs.length}
          </span>
        </div>

        {briefs.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>{list.failed ? 'The briefs could not be read.' : safeSearch || status || platform ? 'No brief fits this choice.' : 'No employer briefs yet.'}</div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {briefs.map((b: any) => {
              const statusConfig: Record<string, { color: string; bg: string; label: string }> = {
                pending:   { color: '#fbbf24', bg: 'rgba(245,158,11,0.1)',  label: 'Pending' },
                reviewing: { color: '#60a5fa', bg: 'rgba(37,99,235,0.1)',  label: 'Reviewing' },
                placed:    { color: '#34d399', bg: 'rgba(16,185,129,0.1)', label: 'Placed' },
                closed:    { color: '#94a3b8', bg: 'rgba(148,163,184,0.1)', label: 'Closed' },
              }
              const st = statusConfig[b.status] ?? { color: '#94a3b8', bg: 'rgba(148,163,184,0.1)', label: b.status }
              return (
                <div key={b.id} className="px-6 py-5 hover:bg-white/[0.01] transition-colors">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-[11rem] sm:min-w-0">
                      <div className="flex items-center gap-3 mb-2 flex-wrap">
                        <p className="text-white font-bold text-sm">{b.company_name}</p>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-lg"
                          style={{ background: st.bg, color: st.color }}>
                          {st.label}
                        </span>
                        <PlatformBadges platform={b.platform} />
                      </div>
                      <div className="flex items-center gap-4 text-xs flex-wrap mb-2" style={{ color: '#8a98b3' }}>
                        <span className="font-semibold" style={{ color: '#e2e8f0' }}>{b.role_title}</span>
                        <span>{b.contract_type}</span>
                        <span>{b.location}</span>
                        {b.salary_budget && <span style={{ color: '#34d399' }}>{b.salary_budget}</span>}
                        {b.start_date && <span>Start: {b.start_date}</span>}
                      </div>
                      <div className="flex items-center gap-4 text-xs flex-wrap mb-2" style={{ color: '#8a98b3' }}>
                        <span>{b.contact_name}</span>
                        <a href={'mailto:' + b.contact_email} style={{ color: '#60a5fa' }}>{b.contact_email}</a>
                        {b.contact_phone && <span>{b.contact_phone}</span>}
                        <span>{londonDate(b.created_at)}</span>
                        {b.last_reply_at && <span style={{ color: '#34d399' }}>Answered {londonDate(b.last_reply_at, true)}</span>}
                      </div>
                      {b.role_description && (
                        <p className="text-xs mt-1 whitespace-pre-line break-words" style={{ color: '#8a98b3' }}>{b.role_description}</p>
                      )}
                      {b.must_haves && (
                        <p className="text-xs mt-1 whitespace-pre-line break-words" style={{ color: '#7c8aa5' }}>Must-haves: {b.must_haves}</p>
                      )}
                      {b.nice_to_haves && (
                        <p className="text-xs mt-1 whitespace-pre-line break-words" style={{ color: '#7c8aa5' }}>Nice to have: {b.nice_to_haves}</p>
                      )}
                      <NotesField id={b.id} table="employer_briefs" initialNotes={b.admin_notes} />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap sm:shrink-0">
                      {roleWords(b.role_title).length > 0 && (
                        <a href={`/roodber8/candidates?status=active&role=${encodeURIComponent(roleWords(b.role_title).join(' '))}${b.platform === 'ab' || b.platform === 'et' ? `&platform=${b.platform}` : ''}`}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ background: 'rgba(96,165,250,0.12)', color: '#93c5fd', border: '1px solid rgba(96,165,250,0.4)' }}>
                          Candidates for this role<span className="sr-only">: {b.role_title}</span>
                        </a>
                      )}
                      <EmployerStatusButtons id={b.id} currentStatus={b.status} />
                      <ReplyButton table="employer_briefs" id={b.id} email={b.contact_email} subject={'Re: Hiring Brief — ' + b.role_title + ' at ' + b.company_name} name={b.contact_name} />
                      <DeleteButton id={b.id} table="employer_briefs" />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
