/* eslint-disable @typescript-eslint/no-explicit-any */
import { choicesText } from '@/lib/choices'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, readAdminList } from '@/lib/admin-list'
import { roleQuestion, wordsOfAddress } from '@/lib/role-words'
import ListNote from '@/components/roodber8/ListNote'
import { csvCell } from '@/lib/csv-cell'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { DeleteButton, NotesField } from '@/components/roodber8/AdminActions'
import ReplyButton from '@/components/roodber8/ReplyButton'
import { RECORD_STATUSES, countStatuses, londonDate } from '@/lib/admin-records'
import { isWebAddress } from '@/lib/network-application'
import { UNTOLD, UNTOLD_LABEL, untoldIn } from '@/lib/decision-told'
import { candidateReplySubject } from '@/lib/freelancing-pathway'
import { Users, Search } from 'lucide-react'
import { CandidateActionButtons } from '@/components/roodber8/CandidateActions'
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

function platformHref(basePath: string, current: { search?: string; status?: string; role?: string }, platform: string) {
  const params = new URLSearchParams()
  if (current.role) params.set('role', current.role)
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

async function getCandidates(filters: { safeSearch?: string; status?: string; platform?: string; role: string[] }) {
  noStore()
  const supabase = getServerSupabase('admin')
  // The numbers count every state, whatever state is chosen below; people who have not confirmed their e-mail address are
  // counted, not listed.
  const countOf = (state: string) => {
    let query = supabase.from('job_seeker_registrations').select('id', { count: 'exact', head: true }).eq('status', state)
    if (filters.platform) query = query.eq('platform', filters.platform)
    if (filters.role.length > 0) query = query.or(roleQuestion(filters.role))
    if (filters.safeSearch) query = query.or(
      `full_name.ilike.%${filters.safeSearch}%,email.ilike.%${filters.safeSearch}%,professional_role.ilike.%${filters.safeSearch}%`
    )
    return query
  }
  const make = () => {
    let query = supabase
      .from('job_seeker_registrations')
      .select('*', { count: 'exact' })
      .neq('status', 'pending_verification')
      .order('created_at', { ascending: false })
      .order('id')
    if (filters.status === UNTOLD) query = untoldIn('job_seeker_registrations', query)
    else if (filters.status) query = query.eq('status', filters.status)
    if (filters.platform) query = query.eq('platform', filters.platform)
    if (filters.role.length > 0) query = query.or(roleQuestion(filters.role))
    if (filters.safeSearch) query = query.or(
      `full_name.ilike.%${filters.safeSearch}%,email.ilike.%${filters.safeSearch}%,professional_role.ilike.%${filters.safeSearch}%`
    )
    return query
  }
  const [list, counts] = await Promise.all([readAdminList<any>(make), countStatuses(['pending_verification', ...RECORD_STATUSES.job_seeker_registrations], countOf)])
  return { list, counts }
}

export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; platform?: string; role?: string }>
}) {
  await requireAdmin()
  const sp         = firstWords(await searchParams)
  const safeSearch = (sp.search ?? '').replace(/[,()]/g, '')
  const status     = sp.status   ?? ''
  const platform   = sp.platform ?? ''
  const role       = wordsOfAddress(sp.role)
  const { list, counts } = await getCandidates({ safeSearch, status, platform, role })
  const candidates = list.rows

  const csvRows = candidates.map((r: any) => [
    r.full_name ?? '', r.email ?? '', r.professional_role ?? '',
    r.qualification ?? '', r.years_experience ?? '', r.location_city ?? '',
    r.location_country ?? '', r.employment_status ?? '', r.status ?? '',
    r.platform ?? '', r.created_at ?? '', r.phone ?? '', choicesText(r.languages), choicesText(r.jurisdictions), choicesText(r.role_types),
    r.salary_expectation ?? '', r.reference_number ?? ''
  ].map(csvCell).join(',')).join('\n')
  const csvContent = 'full_name,email,role,qualification,experience,city,country,employment_status,status,platform,created_at,phone,languages,jurisdictions,seeking,salary_expectation,reference_number\n' + csvRows

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      <div className="flex items-start justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Candidates</h1>
          <p className="text-sm" style={{ color: '#8a98b3' }}>
            {candidates.length} {candidates.length === 1 ? 'registration' : 'registrations'}{safeSearch || status || platform || role.length > 0 ? ' in this choice' : ''}
          </p>
        </div>
        <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent)} download="candidates.csv"
          className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
          style={{ background: '#047857', color: '#ffffff' }}>
          Export CSV
        </a>
        <p className="text-xs w-full lg:w-auto lg:max-w-[11rem]" style={{ color: '#8a98b3' }}>The file holds personal data: delete it when you are done.</p>
      </div>

      <ListNote notes={[adminListNote(list, 'candidates')]} />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Awaiting Verification', value: counts.pending_verification ?? '—', color: '#94a3b8', bg: 'rgba(148,163,184,0.08)',  border: 'rgba(148,163,184,0.2)' },
          { label: 'Pending Review',        value: counts.pending_review ?? '—', color: '#fbbf24', bg: 'rgba(245,158,11,0.08)',   border: 'rgba(245,158,11,0.2)' },
          { label: 'Active',                value: counts.active ?? '—',     color: '#34d399', bg: 'rgba(16,185,129,0.08)',   border: 'rgba(16,185,129,0.2)' },
          { label: 'Rejected',              value: counts.rejected ?? '—',   color: '#f87171', bg: 'rgba(239,68,68,0.08)',    border: 'rgba(239,68,68,0.2)' },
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
              href={platformHref('/roodber8/candidates', { search: safeSearch, status, role: role.join(' ') }, seg.value)}
              style={platform === seg.value ? SEGMENT_ACTIVE : SEGMENT_INACTIVE}>
              {seg.label}
            </a>
          ))}
        </div>
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <input type="hidden" name="platform" value={platform} />
          {role.length > 0 && <input type="hidden" name="role" value={role.join(' ')} />}
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} placeholder="Search name, email or role..."
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <select name="status" aria-label="Status" defaultValue={status}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: status ? '#ffffff' : '#8a98b3' }}>
            <option value="">All statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="active">Active</option>
            <option value="rejected">Rejected</option>
            <option value={UNTOLD}>{UNTOLD_LABEL}</option>
          </select>
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Filter
          </button>
          {(safeSearch || status || platform || role.length > 0) && (
            <a href="/roodber8/candidates" className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</a>
          )}
        </form>
      </div>

      {role.length > 0 && (
        <p className="text-sm mb-6 rounded-xl px-4 py-3" style={{ background: 'rgba(96,165,250,0.08)', border: '1px solid rgba(96,165,250,0.3)', color: '#cbd5e1' }}>
          People whose role or qualification holds one of these words: <strong className="text-white">{role.join(', ')}</strong>. Read each one: place, languages and the kind of work they look for are not compared here. “Clear” shows everybody.
        </p>
      )}

      {/* Candidate list */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <Users size={16} style={{ color: '#C9982A' }} />
          <h2 className="text-white font-bold text-sm">Candidate Registrations</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(201,152,42,0.12)', color: '#C9982A' }}>
            {candidates.length}
          </span>
        </div>

        {candidates.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>{list.failed ? 'The registrations could not be read.' : `No candidate registrations${safeSearch || status || platform || role.length > 0 ? ' matching filters' : ' yet'}.`}</div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {candidates.map((c: any) => {
              const statusConfig: Record<string, { color: string; bg: string; label: string }> = {
                pending_verification: { color: '#94a3b8', bg: 'rgba(148,163,184,0.1)',  label: 'Awaiting Verification' },
                pending_review:       { color: '#fbbf24', bg: 'rgba(245,158,11,0.1)',   label: 'Pending Review' },
                active:               { color: '#34d399', bg: 'rgba(16,185,129,0.1)',   label: 'Active' },
                rejected:             { color: '#f87171', bg: 'rgba(239,68,68,0.1)',    label: 'Rejected' },
              }
              const st = statusConfig[c.status] ?? { color: '#94a3b8', bg: 'rgba(148,163,184,0.1)', label: c.status }
              return (
                <div key={c.id} className="px-6 py-5 hover:bg-white/[0.01] transition-colors">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-[11rem] sm:min-w-0">
                      <div className="flex items-center gap-3 mb-2 flex-wrap">
                        <p className="text-white font-bold text-sm">{c.full_name}</p>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-lg"
                          style={{ background: st.bg, color: st.color }}>
                          {st.label}
                        </span>
                        <PlatformBadges platform={c.platform} />
                        {c.pathway && c.pathway !== 'direct' && (
                          <span className="text-xs px-2 py-0.5 rounded-lg font-semibold"
                            style={{ background: 'rgba(201,152,42,0.15)', color: '#C9982A' }}>
                            Freelancing Pathway
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-xs flex-wrap mb-2" style={{ color: '#8a98b3' }}>
                        <a href={'mailto:' + c.email} style={{ color: '#60a5fa' }}>{c.email}</a>
                        {c.phone && <a href={'tel:' + c.phone} style={{ color: '#94a3b8' }}>{c.phone}</a>}
                        <span>{c.professional_role}</span>
                        <span>{c.qualification}</span>
                        <span>{c.years_experience}</span>
                        <span>{c.employment_status}</span>
                        <span>{c.location_city}{c.location_country ? ', ' + c.location_country : ''}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs flex-wrap mb-2" style={{ color: '#7c8aa5' }}>
                        {choicesText(c.languages) !== '' && <span>Languages: {choicesText(c.languages)}</span>}
                        {choicesText(c.jurisdictions) !== '' && <span>Jurisdictions: {choicesText(c.jurisdictions)}</span>}
                        {choicesText(c.role_types) !== '' && <span>Seeking: {choicesText(c.role_types)}</span>}
                        {c.salary_expectation && <span style={{ color: '#34d399' }}>{c.salary_expectation}</span>}
                        <span>{londonDate(c.created_at)}</span>
                        {c.reference_number && <span>{c.reference_number}</span>}
                        {c.last_reply_at && <span style={{ color: '#34d399' }}>Answered {londonDate(c.last_reply_at, true)}</span>}
                      </div>
                      {c.linkedin_url && (
                        <div className="text-xs mb-2">
                          {isWebAddress(c.linkedin_url)
                            ? <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa' }}>LinkedIn: {c.linkedin_url}</a>
                            : <span style={{ color: '#8a98b3' }}>LinkedIn: {c.linkedin_url}</span>}
                        </div>
                      )}
                      {c.biography && (
                        <p className="text-xs mt-2 whitespace-pre-line break-words" style={{ color: '#8a98b3' }}>{c.biography}</p>
                      )}
                      <NotesField id={c.id} table="job_seeker_registrations" initialNotes={c.admin_notes} />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap sm:justify-end sm:max-w-xs">
                      <ReplyButton table="job_seeker_registrations" id={c.id} email={c.email} subject={candidateReplySubject(c.pathway, c.full_name)} name={c.full_name} />
                      <CandidateActionButtons id={c.id} currentStatus={c.status} email={c.email} name={c.full_name} pathway={c.pathway} emailedAt={c.decision_emailed_at ?? null} decidedAt={c.reviewed_at ?? null} />
                      <DeleteButton id={c.id} table="job_seeker_registrations" />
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
