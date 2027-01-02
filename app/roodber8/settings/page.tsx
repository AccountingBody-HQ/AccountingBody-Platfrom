import Link from 'next/link'
import { requireAdmin } from '@/lib/admin-auth'
import { londonDate } from '@/lib/admin-records'
import { readSubjectsWithSource } from '@/lib/subjects'
import { SUBJECTS_WORDING } from '@/lib/subjects-wording'
import { askServices } from '@/lib/service-check'
import { KEY_ENDS, SETTING_GROUPS, WARN_DAYS, daysLeft } from '@/lib/site-settings'
import AdviserDoor from './AdviserDoor'
import { readDoor } from '@/lib/adviser-door/state'
import { version as nextVersion } from 'next/package.json'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const CARD = { background: '#0d1424', borderColor: '#1a2238' }
const TONE = { answers: '#34d399', silent: '#f87171', off: '#94a3b8' } as const
const SAID = { answers: 'Connected', silent: 'Not working', off: 'Not used' } as const

// PA3: what is connected, which settings stand, and which key ends when. The old checklist of the launch is gone: most of
// its lines could never be ticked here, and several were done long ago.
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ask?: string }> }) {
  await requireAdmin()
  const asked = firstWords(await searchParams).ask === '1'
  // QF-4c (D525): the qualifications as the admin Subjects list holds them (hidden ones marked), then EthioTax's own two.
  // LE-1 (D566): say so when the built-in list stands in for the table.
  const { subjects, fromTable } = await readSubjectsWithSource()
  const services = asked ? await askServices() : null
  const door = await readDoor()
  const qualifications = [
    ...subjects.filter(s => s.kind === 'exam-body').map(s => (s.shown ? s.name : `${s.name} (hidden)`)),
    'ETICPA CPA',
    'ETICPA ATQ',
  ].join(', ')
  const missing = SETTING_GROUPS.flatMap(g => g.settings).filter(s => s.needed && !process.env[s.name])

  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-white mb-1">Settings</h1>
      <p className="text-sm mb-8" style={{ color: '#8a98b3' }}>What is connected, which settings stand, and which key ends when. No value is ever shown.</p>

      <section aria-labelledby="connected" className="rounded-2xl border p-6 mb-6" style={CARD}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <h2 id="connected" className="text-white font-bold text-sm">Is everything connected?</h2>
          <Link href="/roodber8/settings?ask=1" prefetch={false} className="px-4 py-2 rounded-xl text-sm font-semibold" style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            {services ? 'Ask again' : 'Ask each service now'}
          </Link>
        </div>
        {services && <p className="text-xs mb-3" role="status" style={{ color: '#8a98b3' }}>Asked at {new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London' })}, London time.</p>}
        {services ? (
          <ul className="space-y-2">
            {services.map(s => (
              <li key={s.name} className="text-sm" style={{ color: '#94a3b8' }}>
                <span className="font-bold" style={{ color: TONE[s.state] }}>{SAID[s.state]}</span> · <span className="font-semibold text-white">{s.name}</span>: {s.words}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm" style={{ color: '#8a98b3' }}>The database, the e-mail, the paid AI way, the video maker and our own store are each asked one small question. It takes a few seconds and costs nothing.</p>}
      </section>

      <section aria-labelledby="ends" className="rounded-2xl border p-6 mb-6" style={CARD}>
        <h2 id="ends" className="text-white font-bold text-sm mb-3">Keys that end</h2>
        <ul className="space-y-2">
          {KEY_ENDS.map(k => {
            const left = daysLeft(k.ends), soon = left <= WARN_DAYS
            return (
              <li key={k.name} className="text-sm" style={{ color: soon ? '#fbbf24' : '#94a3b8' }}>
                {k.name}, {k.what}: {left < 0 ? 'ended on' : 'ends on'} {londonDate(`${k.ends}T12:00:00Z`)}{left < 0 ? '. It must be made new now.' : left === 0 ? ': today. Make it new now.' : soon ? `, in ${left} ${left === 1 ? 'day' : 'days'}. Make it new before that day.` : `, in ${left} days.`}
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-labelledby="settings" className="rounded-2xl border p-6 mb-6" style={CARD}>
        <h2 id="settings" className="text-white font-bold text-sm mb-1">Settings of the site</h2>
        <p className="text-sm mb-4" style={{ color: missing.length > 0 ? '#f87171' : '#34d399' }}>{missing.length > 0 ? `Missing: ${missing.map(s => s.name).join(', ')}.` : 'Every setting the site needs is there.'} They are kept in Vercel.</p>
        {SETTING_GROUPS.map(g => (
          <div key={g.title} className="mb-5">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: '#8a98b3' }}>{g.title}</h3>
            <ul className="divide-y" style={{ borderColor: '#1a2238' }}>
              {g.settings.map(s => {
                const set = !!process.env[s.name]
                return (
                  <li key={s.name} className="py-2 text-sm flex items-baseline gap-3 flex-wrap" style={{ borderColor: '#1a2238' }}>
                    <span className="font-bold text-xs w-16 shrink-0" style={{ color: set ? '#34d399' : s.needed ? '#f87171' : '#94a3b8' }}>{set ? 'Set' : s.needed ? 'Missing' : 'Not set'}</span>
                    <span className="font-mono text-xs text-white break-all">{s.name}</span>
                    <span style={{ color: '#94a3b8' }}>{s.what}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </section>

      <AdviserDoor first={door} />

      <section aria-labelledby="platform" className="rounded-2xl border p-6" style={CARD}>
        <h2 id="platform" className="text-white font-bold text-sm mb-3">Platform</h2>
        <dl className="text-sm space-y-2" style={{ color: '#94a3b8' }}>
          <div><dt className="inline font-semibold">Framework: </dt><dd className="inline text-white">Next.js {nextVersion}</dd></div>
          <div><dt className="inline font-semibold">Release: </dt><dd className="inline text-white font-mono">{(process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 8)}</dd></div>
          <div><dt className="inline font-semibold">Qualifications: </dt><dd className="inline text-white">{qualifications}</dd></div>
        </dl>
        {!fromTable && <p role="status" className="text-xs mt-2" style={{ color: '#fbbf24' }}>{SUBJECTS_WORDING.listFallbackNote}</p>}
      </section>
    </div>
  )
}
