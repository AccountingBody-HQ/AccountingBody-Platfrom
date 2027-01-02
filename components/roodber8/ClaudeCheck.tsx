// What the adviser found when it checked an employer's listing (release DS1; lib/adviser-desk): its verdict, its reason and
// the eight points, on the listing's card. It decides nothing here: the team's buttons stand as they do.
import type { Advice } from '@/lib/adviser-desk/desk'
import { CHECK_CARD as W, CHECK_POINTS } from '@/lib/adviser-desk/wording'
import { londonDate } from '@/lib/admin-records'

const TONE = { approve: '#34d399', reject: '#f87171', ask: '#fbbf24' } as const, OK = { yes: '#34d399', no: '#f87171', unsure: '#fbbf24' } as const

/** `mark`: the fingerprint of the listing as it stands now; `waits`: it still waits for a decision. */
export default function ClaudeCheck({ check, mark, waits }: { check: Advice; mark: string; waits: boolean }) {
  return (
    <details open={waits} className="mt-2 rounded-xl px-4 py-2" style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${waits ? '#C9982A' : '#1a2238'}` }}>
      <summary className="cursor-pointer text-xs font-semibold py-1" style={{ color: '#94a3b8' }}>{W.title}: <span style={{ color: TONE[check.verdict] }}>{W.verdict[check.verdict]}</span> · {londonDate(check.at)}</summary>
      {check.mark !== mark && <p className="text-xs mt-2" style={{ color: '#fbbf24' }}>{W.changed}</p>}
      <p className="text-sm mt-2 break-words" style={{ color: '#e2e8f0' }}>{check.reason}</p>
      <ul className="text-xs mt-3 space-y-1.5" style={{ color: '#94a3b8' }}>
        {check.checked.map(c => <li key={c.point} className="break-words"><span className="font-bold" style={{ color: OK[c.ok] }}>{W.ok[c.ok]}</span> · <span className="font-semibold text-white">{CHECK_POINTS[c.point]}.</span> {c.line}</li>)}
      </ul>
      {waits && <p className="text-xs mt-3 mb-1" style={{ color: '#8a98b3' }}>{W.yours}</p>}
    </details>
  )
}
