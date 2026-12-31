// The whole listing on the team's card (PA2): a listing used to be approved without anybody having been able to read it.
// Everything is shown as text; an address is a link only when it is a web address, and its host stands beside it.
import type { Job } from '@/lib/jobs'
import { isWebAddress } from '@/lib/network-application'
import { listingWarnings } from '@/lib/job-reading'
import { ERASED_EMAIL } from '@/lib/erased-person'

const LINE = { color: '#94a3b8' }, NAME = { color: '#8a98b3' }

export default function JobReading({ job, open }: { job: Job; open: boolean }) {
  const warnings = job.source === 'employer' ? listingWarnings(job) : []
  const facts: [string, string | null | undefined][] = [
    ['Sent by', job.source === 'employer' ? job.employer_email === ERASED_EMAIL ? `${job.employer_company} (the person’s details were removed)` : [job.employer_name, job.employer_company, job.employer_email, job.employer_phone].filter(Boolean).join(' · ') : null],
    ['Apply', job.application_email ? `by e-mail to ${job.application_email}` : null],
    ['Pay', job.salary_text], ['Place', !job.location_text || job.location_text.includes(job.location_country ?? '') ? job.location_text || job.location_country : `${job.location_text}, ${job.location_country}`],
    ['Kind of work', [job.employment_type?.replace(/_/g, ' '), job.seniority_level, job.category].filter(Boolean).join(' · ')],
    ['Qualifications', (job.qualifications_required ?? []).join(', ')], ['Skills', [...(job.skills_required ?? []), ...(job.skills_nice_to_have ?? [])].join(', ')],
    ['Sites', (job.platform ?? []).map(p => (p === 'et' ? 'EthioTax' : p === 'ab' ? 'Accounting Body' : p)).join(', ')], ['Refused because', job.rejection_reason],
  ]
  return (
    <details open={open} className="mt-2 rounded-xl px-4 py-2" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1a2238' }}>
      <summary className="cursor-pointer text-xs font-semibold py-1" style={{ color: '#60a5fa' }}>Read the listing<span className="sr-only">: {job.title}</span></summary>
      {warnings.length > 0 && <ul className="text-xs mt-2 list-disc pl-5" style={{ color: '#fbbf24' }}>{warnings.map(w => <li key={w}>{w}</li>)}</ul>}
      <dl className="text-xs mt-2 space-y-1 break-words" style={LINE}>
        {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="inline font-semibold" style={NAME}>{k}: </dt><dd className="inline">{v}</dd></div>)}
        {job.application_url && <div><dt className="inline font-semibold" style={NAME}>Apply at: </dt><dd className="inline break-all">
          {isWebAddress(job.application_url) ? <a href={job.application_url} target="_blank" rel="noopener noreferrer nofollow" className="underline" style={{ color: '#60a5fa' }}>{job.application_url}</a> : job.application_url}</dd></div>}
      </dl>
      <p className="text-sm mt-3 mb-2 whitespace-pre-line break-words" style={LINE}>{job.description}</p>
    </details>
  )
}
