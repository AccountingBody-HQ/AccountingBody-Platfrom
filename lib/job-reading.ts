// lib/job-reading.ts — what the team should look at twice before an employer's listing goes live (PA2). Hints, never a verdict: a person decides.
import type { Job } from '@/lib/jobs'
import { countriesNamed } from '@/lib/employer-job-details'
import { ERASED_EMAIL } from '@/lib/erased-person'

export const FREE_MAIL = /@(?:(?:gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton(?:mail)?|pm|gmx|mail|yandex|zoho(?:mail)?|tuta(?:nota|mail)?|fastmail|hushmail|inbox|qq|163|126|web|libero|laposte|orange|wanadoo|free|btinternet|virginmedia|talktalk|ntlworld|comcast|verizon|att|sbcglobal|bellsouth)\.(?:[a-z]{2,4})(?:\.[a-z]{2})?|sky\.com|blueyonder\.co\.uk)$/i
/** It speaks of a fee, or asks for a passport or bank details. */
export const ASKS_MONEY = /\b(?:registration|training|processing|admin(?:istration)?|starter|joining) fees?\b|\bpay (?:a|the) (?:deposit|fee)\b|\bsend (?:us )?(?:your )?(?:passport|bank details)\b/i
export const hostOf = (v: string | null | undefined): string | null => { try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '').toLowerCase() : null } catch { return null } }

export function listingWarnings(job: Pick<Job, 'description' | 'application_url' | 'application_email' | 'employer_email' | 'salary_text' | 'salary_min' | 'salary_max' | 'location_text' | 'location_country'>): string[] {
  const out: string[] = [], host = hostOf(job.application_url), sender = job.employer_email === ERASED_EMAIL ? undefined : (job.employer_email ?? '').split('@')[1]?.toLowerCase()
  if (!job.application_url && !job.application_email) out.push('No way to apply is given: applications go through our own form.')
  if (job.application_url && !host) out.push('The address to apply at is no web address.')
  if (job.application_url?.startsWith('http:')) out.push('The address to apply at is not a secure one (http).')
  if (host && sender && !FREE_MAIL.test(job.employer_email) && host !== sender && !host.endsWith(`.${sender}`) && !sender.endsWith(`.${host}`)) out.push(`People apply at ${host}, but the listing was sent from ${sender}.`)
  if (FREE_MAIL.test(job.employer_email ?? '')) out.push('It was sent from a private mailbox, not from a company’s own address.')
  if ((job.description ?? '').trim().length < 200) out.push('The description is very short.')
  if (ASKS_MONEY.test(job.description ?? '')) out.push('It speaks of a fee, or asks for a passport or bank details: people must never pay to apply.')
  if (!job.salary_text && !job.salary_min && !job.salary_max) out.push('No pay is given.')
  else if (!job.salary_min && !job.salary_max) out.push('The pay is shown as written, but the pay filter does not find this listing: it is not one sum, or one range, for a year in one currency.')
  const countries = countriesNamed(job.location_text)
  if (!job.location_country) out.push('No country could be read from the place, so the country filter does not find this listing.')
  else if (countries.length > 1) out.push(`The place names ${countries.length} countries; the country filter finds this listing under ${job.location_country} only.`)
  return out
}
