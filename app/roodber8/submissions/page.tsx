/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminPartNote, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { csvCell } from '@/lib/csv-cell'
import { requireAdmin } from '@/lib/admin-auth'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { StatusBadge, DeleteButton, NotesField } from '@/components/roodber8/AdminActions'
import ReplyButton from '@/components/roodber8/ReplyButton'
import { inboxStatus, londonDate } from '@/lib/admin-records'
import { HelpCircle, Mail, Search } from 'lucide-react'
import Link from 'next/link'
import { ADMIN_COLORS } from '@/lib/admin-theme'
import { MATCH_LIMIT, MATCH_WORDS, isOwnService, matchMembers, requestFacts, type MemberRow } from '@/lib/network-match'
import { londonDay } from '@/lib/network-verification'
import { consentAdminLine } from '@/lib/consent-rules'
import { INTRO_WORDS, consentLineOf, hasFormConsent, memberName, memberStop, type IntroMember, type IntroRequest, type IntroductionRow } from '@/lib/introductions'
import { IntroductionItem, RequestIntroductions, type IntroChoice } from '@/components/roodber8/Introductions'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

async function getSubmissions(filters: { safeSearch?: string; serviceType?: string; status?: string; platform?: string }) {
  noStore()
  const supabase = getServerSupabase('admin')

  const platformFilter = filters.platform || 'ab'
  const makeHelp = () => {
    let helpQuery = supabase.from('help_requests').select('*', { count: 'exact' }).eq('platform', platformFilter).order('created_at', { ascending: false }).order('id')
    if (filters.status)      helpQuery = helpQuery.eq('status', inboxStatus('help_requests', filters.status) ?? 'none')
    if (filters.serviceType) helpQuery = helpQuery.eq('service_type', filters.serviceType)
    if (filters.safeSearch)  helpQuery = helpQuery.or(`name.ilike.%${filters.safeSearch}%,email.ilike.%${filters.safeSearch}%`)

    return helpQuery
  }
  const makeContact = () => {
    let contactQuery = supabase.from('contact_submissions').select('*', { count: 'exact' }).eq('platform', platformFilter).order('created_at', { ascending: false }).order('id')
    if (filters.status)     contactQuery = contactQuery.eq('status', inboxStatus('contact_submissions', filters.status) ?? 'none')
    if (filters.safeSearch) contactQuery = contactQuery.or(`name.ilike.%${filters.safeSearch}%,email.ilike.%${filters.safeSearch}%`)

    return contactQuery
  }
  const [help, contact] = await Promise.all([readAdminList<any>(makeHelp), readAdminList<any>(makeContact)])
  return { help, contact }
}

// VP-2: the approved network members, read once for the whole screen. All sites on
// purpose: the network is one, whichever site a member applied through. A failed
// read is said on the screen itself, never shown as "no member".
async function getApprovedMembers(): Promise<{ members: MemberRow[]; failed: boolean; cut: string | null }> {
  noStore()
  const supabase = getServerSupabase('admin')
  const list = await readAdminList<MemberRow>(() => supabase.from('firms_applications')
    .select('id, firm_name, contact_name, firm_type, message, status, verified_on, confirmed_at, yearly_confirmed_on', { count: 'exact' }).eq('status', 'approved').order('id'))
  return { members: list.rows, failed: list.failed, cut: list.failed ? null : adminPartNote(list, 'approved members') }
}

const INTRO_LIMIT = 1000
// IR-1: every record of an introduction, the newest first; both sites on purpose. A failed read is said, never shown as "none".
async function getIntroductions(): Promise<{ rows: IntroductionRow[]; failed: boolean }> {
  noStore()
  const { data, error } = await getServerSupabase('admin').from('introductions').select('*').order('introduced_at', { ascending: false }).limit(INTRO_LIMIT)
  return error || !Array.isArray(data) ? { rows: [], failed: true } : { rows: data as IntroductionRow[], failed: false }
}
/** The members who offer the service (all approved ones when the service name is unknown), each with what stands in the way. */
function choicesFor(service: unknown, members: MemberRow[], today: string): IntroChoice[] {
  const matched = matchMembers(service, members, today), ids = matched && new Set(matched.map(m => m.id))
  return (members as IntroMember[]).filter(m => typeof m.id === 'string' && (!ids || ids.has(m.id))).map(m => ({ id: String(m.id), name: memberName(m), stop: memberStop(m, today) })).sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

const MATCH_BADGE = {
  verified: { label: MATCH_WORDS.verified,    color: ADMIN_COLORS.info,      bg: ADMIN_COLORS.infoBg },
  due:      { label: MATCH_WORDS.due,         color: ADMIN_COLORS.warning,   bg: ADMIN_COLORS.warningBg },
  none:     { label: MATCH_WORDS.notVerified, color: ADMIN_COLORS.textMuted, bg: ADMIN_COLORS.border },
} as const

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'

async function getServiceTypes(platform: string = 'ab') {
  noStore()
  const supabase = getServerSupabase('admin')
  const list = await readAdminList<any>(() => supabase.from('help_requests').select('service_type', { count: 'exact' }).eq('platform', platform).not('service_type', 'is', null).order('id'))
  const types = Array.from(new Set(list.rows.map((r: any) => r.service_type).filter(Boolean)))
  return { list, types: types as string[] }
}

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; service?: string; status?: string; platform?: string }>
}) {
  await requireAdmin()
  const sp          = firstWords(await searchParams)
  const safeSearch  = (sp.search ?? '').replace(/[,()]/g, '')
  const serviceType = sp.service ?? ''
  const status      = sp.status ?? ''
  const platform    = sp.platform ?? 'ab'

  const [{ help, contact }, { list: serviceList, types: serviceTypes }, network, introductions] = await Promise.all([
    getSubmissions({ safeSearch, serviceType, status, platform }),
    getServiceTypes(platform),
    getApprovedMembers(),
    getIntroductions(),
  ])
  const today = londonDay()
  const helpRequests = help.rows, contactSubmissions = contact.rows

  const helpCsvRows = helpRequests.map((r: any) => [
    r.name ?? '', r.email ?? '', r.phone ?? '', r.service_type ?? '',
    r.status ?? '', (r.message ?? '').split('\n').join(' '), r.created_at ?? '',
    r.consent_read ?? '', r.consent_share ?? '', r.consent_at ?? '', r.consent_code ?? '', r.withdrawn_at ?? ''
  ].map(csvCell).join(',')).join('\n')
  const helpCsvContent = 'name,email,phone,service_type,status,message,created_at,consent_read,consent_share,consent_at,consent_code,withdrawn_at\n' + helpCsvRows

  const contactCsvRows = contactSubmissions.map((r: any) => [
    r.name ?? r.full_name ?? '', r.email ?? '', r.subject ?? '', r.status ?? '',
    (r.message ?? '').split('\n').join(' '), r.created_at ?? ''
  ].map(csvCell).join(',')).join('\n')
  const contactCsvContent = 'name,email,subject,status,message,created_at\n' + contactCsvRows

  const introCsvContent = 'introduced_at,platform,service,customer_name,customer_email,member_name,member_email,passed,commission,offer_accepted_on,consent,customer_told_on,struck_at,struck_reason\n' + introductions.rows.map(r => [
    r.introduced_at, r.platform, r.service_type, r.customer_name, r.customer_email, r.member_name, r.member_email, r.passed, r.commission, r.offer_accepted_on, consentLineOf(r), r.customer_told_on ?? '', r.struck_at ?? '', r.struck_reason ?? '',
  ].map(csvCell).join(',')).join('\n')
  const lineOf = (r: any): IntroRequest & { id: string } => ({ id: r.id, platform: r.platform, name: r.name, email: r.email, phone: r.phone, service_type: r.service_type, message: r.message, created_at: r.created_at, withdrawn_at: r.withdrawn_at, consent_read: r.consent_read, consent_share: r.consent_share, consent_at: r.consent_at, consent_code: r.consent_code })

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      {/* Header */}
      <div className="flex items-start justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">Submissions</h1>
          <p className="text-sm" style={{ color: '#8a98b3' }}>
            {helpRequests.length} help requests · {contactSubmissions.length} contact submissions{safeSearch || serviceType || status ? ' in this choice' : ''}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(helpCsvContent)} download="help-requests.csv"
            className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
            style={{ background: '#0C1A3D', color: '#C9982A', border: '1px solid #C9982A' }}>
            Export Help Requests
          </a>
          <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(contactCsvContent)} download="contact-submissions.csv"
            className="flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-xl"
            style={{ background: '#047857', color: '#ffffff' }}>
            Export Contact
          </a>
        </div>
      </div>

      <ListNote notes={[adminListNote(help, 'help requests'), adminListNote(contact, 'contact messages'), adminPartNote(serviceList, 'choices of service'), network.cut]} />

      {/* Filter bar */}
      <div className="rounded-2xl border p-4 mb-6 flex items-center gap-3 flex-wrap"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} placeholder="Search name or email…"
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <select name="service" aria-label="Service" defaultValue={serviceType}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: serviceType ? '#ffffff' : '#8a98b3' }}>
            <option value="">All services</option>
            {serviceTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select name="status" aria-label="Status" defaultValue={status}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: status ? '#ffffff' : '#8a98b3' }}>
            <option value="">All statuses</option>
            <option value="open">New or open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed (help requests)</option>
            <option value="spam">Spam (messages)</option>
          </select>
          <select name="platform" aria-label="Site" defaultValue={platform}
            className="rounded-xl px-3 py-2 text-sm focus:outline-none"
            style={{ background: '#111827', border: '1px solid #1f2937', color: platform ? '#ffffff' : '#8a98b3' }}>
            <option value="ab">AccountingBody</option>
            <option value="et">EthioTax</option>
          </select>
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Filter
          </button>
          {(safeSearch || serviceType || status) && (
            <a href={'/roodber8/submissions?platform=' + platform} className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</a>
          )}
        </form>
      </div>

      {/* Help Requests */}
      <div className="rounded-2xl border overflow-hidden mb-6" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <HelpCircle size={16} style={{ color: '#f59e0b' }} />
          <h2 className="text-white font-bold text-sm">Help & Service Requests</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(245,158,11,0.12)', color: '#f59e0b' }}>
            {helpRequests.length}
          </span>
        </div>

        {helpRequests.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>
            No help requests{safeSearch || serviceType || status ? ' matching filters' : ' yet'}.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {helpRequests.map((item: any) => {
              const asked = requestFacts(item.message)
              const matches = network.failed || isOwnService(item.service_type) ? null : matchMembers(item.service_type, network.members, today)
              const consent = consentAdminLine(item)
              return (
                <div key={item.id} className="px-6 py-4 hover:bg-white/[0.01] transition-colors">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-[11rem] sm:min-w-0">
                      <div className="flex items-center gap-3 mb-2 flex-wrap">
                        <p className="text-white font-semibold text-sm">{item.name ?? '—'}</p>
                        {item.service_type && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-lg"
                            style={{ background: 'rgba(37,99,235,0.1)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>
                            {item.service_type}
                          </span>
                        )}
                        <StatusBadge id={item.id} table="help_requests" currentStatus={item.status ?? 'open'} />
                      </div>
                      <div className="flex items-center gap-4 text-xs mb-3 flex-wrap" style={{ color: '#8a98b3' }}>
                        <a href={'mailto:' + item.email} style={{ color: '#60a5fa' }}>{item.email ?? '—'}</a>
                        {item.phone && <span>{item.phone}</span>}
                        <span>{londonDate(item.created_at)}</span>{item.last_reply_at && <span style={{ color: '#34d399' }}>Answered {londonDate(item.last_reply_at, true)}</span>}
                        {asked.country && <span>{MATCH_WORDS.country}: {asked.country}</span>}
                        {asked.language && <span>{MATCH_WORDS.language}: {asked.language}</span>}
                      </div>
                      {asked.text && (
                        <p className="text-sm leading-relaxed whitespace-pre-line break-words" style={{ color: '#94a3b8' }}>{asked.text.trim()}</p>
                      )}
                      {/* The consent release: did the customer give both confirmations? (introductions only) */}
                      {consent && (
                        <p className="mt-3 text-xs font-semibold" data-consent={consent.recorded ? 'recorded' : 'none'}
                          style={{ color: consent.recorded ? ADMIN_COLORS.info : ADMIN_COLORS.warning }}>{consent.text}</p>
                      )}
                      {/* VP-2: who in the network offers this service (admin only) */}
                      <div className="mt-3" data-match={item.id}>
                        <p className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: ADMIN_COLORS.textDim }}>{MATCH_WORDS.heading}</p>
                        {network.failed ? (
                          <p className="text-xs" role="alert" style={{ color: ADMIN_COLORS.warning }}>{MATCH_WORDS.failed}</p>
                        ) : matches === null ? (
                          <p className="text-xs" style={{ color: ADMIN_COLORS.textMuted }}>{isOwnService(item.service_type) ? MATCH_WORDS.own : MATCH_WORDS.unknownService}</p>
                        ) : matches.length === 0 ? (
                          <p className="text-xs" style={{ color: ADMIN_COLORS.textMuted }}>{MATCH_WORDS.none}</p>
                        ) : (
                          <ul className="flex flex-wrap gap-2">
                            {matches.slice(0, MATCH_LIMIT).map(m => (
                              <li key={m.id}>
                                <Link href={'/roodber8/jobs-firms?status=approved&search=' + encodeURIComponent(m.name.replace(/[,()]/g, ' '))}
                                  className={'inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs ' + FOCUS}
                                  style={{ background: ADMIN_COLORS.card, border: '1px solid ' + ADMIN_COLORS.borderLight, color: ADMIN_COLORS.text, outlineColor: ADMIN_COLORS.gold }}>
                                  <span className="font-semibold">{m.name}</span>
                                  {m.location && <span style={{ color: ADMIN_COLORS.textMuted }}>{m.location}</span>}
                                  <span className="font-bold px-1.5 py-0.5 rounded" style={{ background: MATCH_BADGE[m.state].bg, color: MATCH_BADGE[m.state].color }}>{MATCH_BADGE[m.state].label}</span>
                                </Link>
                              </li>
                            ))}
                            {matches.length > MATCH_LIMIT && (
                              <li className="text-xs self-center" style={{ color: ADMIN_COLORS.textMuted }}>{MATCH_WORDS.more(matches.length - MATCH_LIMIT)}</li>
                            )}
                          </ul>
                        )}
                      </div>
                      {/* IR-1: withdrawn or not, the introductions made, and the next one */}
                      {!isOwnService(item.service_type) && (
                        <RequestIntroductions request={lineOf(item)} choices={network.failed ? [] : choicesFor(item.service_type, network.members, today)}
                          made={introductions.rows.filter(r => r.request_id === item.id)} formConsent={hasFormConsent(item)} failed={network.failed || introductions.failed} newest={introductions.rows.length === INTRO_LIMIT ? INTRO_WORDS.newest(INTRO_LIMIT) : ''} />
                      )}
                      <NotesField id={item.id} table="help_requests" initialNotes={item.notes} />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap sm:shrink-0">
                      <ReplyButton table="help_requests" id={item.id} email={item.email} subject={item.service_type ? 'Re: ' + item.service_type + ' enquiry' : undefined} name={item.name} />
                      <DeleteButton id={item.id} table="help_requests" />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* IR-1: every introduction made */}
      <div className="rounded-2xl border overflow-hidden mb-6" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3 flex-wrap" style={{ borderColor: '#1a2238' }}>
          <h2 className="text-white font-bold text-sm">{INTRO_WORDS.listHeading}</h2>
          <span className="text-xs" style={{ color: ADMIN_COLORS.textMuted }}>{INTRO_WORDS.kept}</span>
          {introductions.rows.length > 0 && <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(introCsvContent)} download="introductions.csv" className={'text-xs font-semibold ml-auto underline ' + FOCUS} style={{ color: ADMIN_COLORS.gold }}>{INTRO_WORDS.export}</a>}
        </div>
        {introductions.rows.length === INTRO_LIMIT && <p className="px-6 pt-4 text-xs" style={{ color: ADMIN_COLORS.warning }}>{INTRO_WORDS.newest(INTRO_LIMIT)}</p>}
        {introductions.failed ? <p role="alert" className="px-6 py-6 text-sm" style={{ color: ADMIN_COLORS.warning }}>{INTRO_WORDS.readFailed}</p>
          : introductions.rows.length === 0 ? <p className="px-6 py-6 text-sm" style={{ color: ADMIN_COLORS.textMuted }}>{INTRO_WORDS.listNone}</p>
          : <ul className="flex flex-col gap-2 p-4">{introductions.rows.map(r => <IntroductionItem key={r.id} first={r} />)}</ul>}
      </div>

      {/* Contact Submissions */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center gap-3" style={{ borderColor: '#1a2238' }}>
          <Mail size={16} style={{ color: '#60a5fa' }} />
          <h2 className="text-white font-bold text-sm">Contact Form Submissions</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold ml-auto"
            style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa' }}>
            {contactSubmissions.length}
          </span>
        </div>

        {contactSubmissions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm" style={{ color: '#7c8aa5' }}>
            No contact submissions{safeSearch || status ? ' matching filters' : ' yet'}.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {contactSubmissions.map((item: any) => (
              <div key={item.id} className="px-6 py-4 hover:bg-white/[0.01] transition-colors">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <div className="flex items-center gap-3 mb-2 flex-wrap">
                      <p className="text-white font-semibold text-sm">{item.name ?? item.full_name ?? '—'}</p>
                      {item.subject && (
                        <span className="text-xs" style={{ color: '#8a98b3' }}>{item.subject}</span>
                      )}
                      <StatusBadge id={item.id} table="contact_submissions" currentStatus={item.status ?? 'new'} />
                    </div>
                    <div className="flex items-center gap-4 text-xs mb-3 flex-wrap" style={{ color: '#8a98b3' }}>
                      <a href={'mailto:' + item.email} style={{ color: '#60a5fa' }}>{item.email ?? '—'}</a>
                      {item.organisation && <span>{item.organisation}</span>}
                      <span>{londonDate(item.created_at)}</span>{item.last_reply_at && <span style={{ color: '#34d399' }}>Answered {londonDate(item.last_reply_at, true)}</span>}
                    </div>
                    {item.message && (
                      <p className="text-sm leading-relaxed whitespace-pre-line break-words" style={{ color: '#94a3b8' }}>{item.message}</p>
                    )}
                    <NotesField id={item.id} table="contact_submissions" initialNotes={item.notes} />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap sm:shrink-0">
                    <ReplyButton table="contact_submissions" id={item.id} email={item.email} subject={item.subject ? 'Re: ' + item.subject : undefined} name={item.name} />
                    <DeleteButton id={item.id} table="contact_submissions" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
