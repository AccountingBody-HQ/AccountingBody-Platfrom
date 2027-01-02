/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminPartNote, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { csvCell } from '@/lib/csv-cell'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { FirmApplicationCard } from '@/components/roodber8/AdminActions'
import { Building2, Search } from 'lucide-react'
import { VERIFICATION_WORDS, londonDay, verificationState } from '@/lib/network-verification'
import { EARLIER_KIND, countryChoices, kindChoices, notConfirmedCount, waitingLine } from '@/lib/network-admin'
import { LEFT_STATUS_LABEL } from '@/lib/network-application'
import { UNTOLD, UNTOLD_LABEL, untoldIn } from '@/lib/decision-told'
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

function platformHref(basePath: string, current: { search?: string; status?: string; kind?: string; country?: string }, platform: string) {
  const params = new URLSearchParams()
  if (current.search) params.set('search', current.search)
  if (current.status) params.set('status', current.status)
  if (current.kind) params.set('kind', current.kind)
  if (current.country) params.set('country', current.country)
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

// A1-2: one more choice (a kind or a country) is added to the address, keeping the others.
function filterHref(current: Record<string, string>, key: string, value: string) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...current, [key]: current[key] === value ? '' : value })) if (v) params.set(k, v)
  const qs = params.toString()
  return qs ? `/roodber8/jobs-firms?${qs}` : '/roodber8/jobs-firms'
}

async function getJobsAndFirms(filters: { safeSearch?: string; status?: string; platform?: string; kind?: string; country?: string }) {
  noStore()
  const supabase = getServerSupabase('admin')
  const makeList = () => {
    let firmsQuery = supabase.from('firms_applications').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id')
    // VP-1: "Approved, not verified" = who still needs a check.
    if (filters.status === 'approved_unverified') firmsQuery = firmsQuery.eq('status', 'approved').is('verified_on', null)
    else if (filters.status === UNTOLD) firmsQuery = untoldIn('firms_applications', firmsQuery)
    else if (filters.status) firmsQuery = firmsQuery.eq('status', filters.status)
    if (filters.safeSearch) firmsQuery = firmsQuery.or(`firm_name.ilike.%${filters.safeSearch}%,contact_name.ilike.%${filters.safeSearch}%,contact_email.ilike.%${filters.safeSearch}%`)
    if (filters.platform) firmsQuery = firmsQuery.eq('platform', filters.platform)
    // A1-2: the kind and the country have columns of their own.
    if (filters.kind === EARLIER_KIND) firmsQuery = firmsQuery.is('member_kind', null)
    else if (filters.kind) firmsQuery = firmsQuery.eq('member_kind', filters.kind)
    if (filters.country) firmsQuery = firmsQuery.eq('country', filters.country)
    return firmsQuery
  }
  // VP-2: the tiles count the whole list for this search and site, whatever status is chosen,
  // so "Verified" still means something under "Approved, not verified".
  const makeStats = () => {
    let statsQuery = supabase.from('firms_applications')
      .select('status, verified_on, member_kind, country, created_at, confirm_token, confirmed_at', { count: 'exact' }).order('created_at', { ascending: false }).order('id')
    if (filters.safeSearch) statsQuery = statsQuery.or(`firm_name.ilike.%${filters.safeSearch}%,contact_name.ilike.%${filters.safeSearch}%,contact_email.ilike.%${filters.safeSearch}%`)
    if (filters.platform) statsQuery = statsQuery.eq('platform', filters.platform)
    return statsQuery
  }
  const [list, stats] = await Promise.all([readAdminList<any>(makeList), readAdminList<any>(makeStats)])
  return {
    list,
    stats,
    // If the counts could not be read, count what the list shows (as before VP-2).
    statRows: stats.failed ? list.rows : stats.rows,
  }
}

export default async function JobsFirmsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; platform?: string; kind?: string; country?: string }>
}) {
  await requireAdmin()
  const sp         = firstWords(await searchParams)
  const safeSearch = (sp.search ?? '').replace(/[,()]/g, '')
  const status     = sp.status ?? ''
  const platform   = sp.platform ?? ''
  const kind       = sp.kind ?? ''
  const country    = (sp.country ?? '').slice(0, 80)
  const { list, stats, statRows } = await getJobsAndFirms({ safeSearch, status, platform, kind, country })
  const firmsApplications = list.rows
  const chosen = { search: safeSearch, status, platform, kind, country }
  const waitingNote = waitingLine(statRows)
  const unconfirmed = notConfirmedCount(statRows)

  const today = londonDay()
  const pendingCount  = statRows.filter((f: any) => f.status === 'pending' || !f.status).length
  const approvedCount = statRows.filter((f: any) => f.status === 'approved').length
  const rejectedCount = statRows.filter((f: any) => f.status === 'rejected').length
  const verifiedCount = statRows.filter((f: any) => verificationState(f, today) !== 'none').length
  const dueCount      = statRows.filter((f: any) => verificationState(f, today) === 'due').length

  const firmsCsvRows = firmsApplications.map((r: any) => [
    r.firm_name ?? '', r.contact_name ?? '', r.contact_email ?? '',
    r.contact_phone ?? '', r.firm_type ?? '', r.status ?? '',
    r.website ?? '', (r.message ?? '').split('\n').join(' '), r.created_at ?? '',
    // A1-3: the details of the two forms. The link token is never exported.
    r.member_kind ?? '', r.country ?? '', r.city ?? '', r.whatsapp ?? '', r.linkedin_url ?? '',
    (r.qualifications ?? []).join('; '), (r.expertise ?? []).join('; '), r.current_work ?? '', r.availability ?? '',
    r.confirmed_at ?? (r.confirm_token ? 'not yet confirmed' : ''), r.platform ?? '',
  ].map(csvCell).join(',')).join('\n')
  const firmsCsvContent = 'firm_name,contact_name,contact_email,contact_phone,firm_type,status,website,message,created_at,kind,country,city,whatsapp,linkedin,qualifications,expertise,current_work,availability,confirmed,platform\n' + firmsCsvRows

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      <div className="rounded-xl px-4 py-3 mb-6 text-sm"
        style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.25)', color: '#60a5fa' }}>
        Job listings have moved to the new Jobs admin →{' '}
        <Link href="/roodber8/jobs" className="font-bold" style={{ color: '#C9982A' }}>Manage Jobs</Link>
      </div>

      <div className="flex items-start justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Jobs & Firms</h1>
          <p className="text-sm" style={{ color: '#8a98b3' }}>
            {firmsApplications.length} {firmsApplications.length === 1 ? 'application' : 'applications'}{safeSearch || status || platform || kind || country ? ' in this choice' : ''}
          </p>
        </div>
        <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(firmsCsvContent)} download="firms-applications.csv"
          className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
          style={{ background: '#047857', color: '#ffffff' }}>
          Export Applications
        </a>
        <p className="text-xs w-full lg:w-auto lg:max-w-[11rem]" style={{ color: '#8a98b3' }}>The file holds personal data: delete it when you are done.</p>
      </div>

      <ListNote notes={[adminListNote(list, 'applications'), adminPartNote(stats, 'numbers of the tiles')]} />

      {/* Firm application stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Pending Review', value: pendingCount,  color: '#fbbf24', bg: 'rgba(245,158,11,0.08)',  border: 'rgba(245,158,11,0.2)',  note: '' },
          { label: 'Approved',       value: approvedCount, color: '#34d399', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)',  note: '' },
          { label: VERIFICATION_WORDS.counter, value: verifiedCount, color: '#60a5fa', bg: 'rgba(37,99,235,0.08)', border: 'rgba(37,99,235,0.2)', note: dueCount > 0 ? VERIFICATION_WORDS.dueCount(dueCount) : '' },
          { label: 'Rejected',       value: rejectedCount, color: '#f87171', bg: 'rgba(239,68,68,0.08)',   border: 'rgba(239,68,68,0.2)',   note: '' },
        ].map(s => (
          <div key={s.label} className="rounded-2xl border p-4"
            style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-2xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
            {s.note && <p className="text-xs mt-1" style={{ color: '#fbbf24' }}>{s.note}</p>}
          </div>
        ))}
      </div>

      {/* A1-2: the e-mails promise a reply; a reply happens only when someone sets the status. */}
      <p className="text-sm font-semibold mb-6" data-waiting-line style={{ color: '#fbbf24' }}>
        {waitingNote}{unconfirmed > 0 ? ` · ${unconfirmed} not yet confirmed by e-mail` : ''}
      </p>

      {/* Filter bar */}
      <div className="rounded-2xl border p-4 mb-6 flex flex-col gap-3"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="flex items-center gap-1">
          {PLATFORM_SEGMENTS.map(seg => (
            <Link key={seg.value || 'all'}
              href={platformHref('/roodber8/jobs-firms', { search: safeSearch, status, kind, country }, seg.value)}
              style={platform === seg.value ? SEGMENT_ACTIVE : SEGMENT_INACTIVE}>
              {seg.label}
            </Link>
          ))}
        </div>
        {[{ key: 'kind', choices: kindChoices(statRows), now: kind }, { key: 'country', choices: countryChoices(statRows), now: country }].map(group => (
          group.choices.length > 0 && (
            <div key={group.key} className="flex items-center gap-1 flex-wrap">
              {group.choices.map(c => (
                <Link key={c.value} href={filterHref(chosen, group.key, c.value)}
                  style={group.now === c.value ? SEGMENT_ACTIVE : SEGMENT_INACTIVE}>
                  {c.label} ({c.count})
                </Link>
              ))}
            </div>
          )
        ))}
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <input type="hidden" name="platform" value={platform} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="country" value={country} />
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} placeholder="Search name or email..."
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <select name="status" aria-label="Status" defaultValue={status}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: status ? '#ffffff' : '#8a98b3' }}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under review</option>
            <option value="approved">Approved</option>
            <option value="approved_unverified">{VERIFICATION_WORDS.filter}</option>
            <option value="rejected">Rejected</option>
            <option value={UNTOLD}>{UNTOLD_LABEL}</option>
            <option value="left">{LEFT_STATUS_LABEL}</option>
          </select>
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Filter
          </button>
          {(safeSearch || status || platform || kind || country) && (
            <a href="/roodber8/jobs-firms" className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</a>
          )}
        </form>
      </div>

      {/* Firm Applications */}
      <div className="rounded-2xl border overflow-hidden mb-6" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <Building2 size={16} style={{ color: '#a78bfa' }} />
          <h2 className="text-white font-bold text-sm">Firm & Freelancer Applications</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(139,92,246,0.12)', color: '#a78bfa' }}>
            {firmsApplications.length}
          </span>
        </div>

        {firmsApplications.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>No applications{safeSearch || status || platform || kind || country ? ' matching filters' : ' yet'}.</div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {firmsApplications.map((item: any) => (
              <div key={item.id}>
                {/* FirmApplicationCard renders the row itself (components/roodber8/AdminActions.tsx,
                    out of scope for this change) — the platform badge sits in a slim strip
                    directly above the card rather than inline next to the firm name. */}
                <div className="px-6 pt-3 flex items-center gap-1.5">
                  <PlatformBadges platform={item.platform} />
                </div>
                <FirmApplicationCard item={item} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
