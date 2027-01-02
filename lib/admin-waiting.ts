// lib/admin-waiting.ts — "Waiting for you" on the Command Centre (PA1): what a person must look at, each with its own
// screen already filtered. Only what is above zero is shown; a number that could not be read is said, never left out.

export interface Waiting { label: string; count: number | null; href: string }

/** [one, many, the page with its filter] in the order of urgency: people first, then the listings, then the machines. */
const KINDS = {
  helpAb: ['help request on Accounting Body', 'help requests on Accounting Body', 'submissions?platform=ab&status=open'],
  helpEt: ['help request on EthioTax', 'help requests on EthioTax', 'submissions?platform=et&status=open'],
  contactAb: ['message on Accounting Body', 'messages on Accounting Body', 'submissions?platform=ab&status=open'],
  contactEt: ['message on EthioTax', 'messages on EthioTax', 'submissions?platform=et&status=open'],
  briefs: ['hiring brief nobody has looked at', 'hiring briefs nobody has looked at', 'employers?status=pending'],
  candidates: ['candidate to decide on', 'candidates to decide on', 'candidates?status=pending_review'],
  firms: ['network application to look at', 'network applications to look at', 'jobs-firms?status=pending'],
  firmsReview: ['network application under review', 'network applications under review', 'jobs-firms?status=under_review'],
  jobs: ['job to approve', 'jobs to approve', 'jobs?status=pending_approval'],
  untoldCandidates: ['decided candidate with no e-mail on record', 'decided candidates with no e-mail on record', 'candidates?status=untold'],
  untoldFirms: ['decided application with no e-mail on record', 'decided applications with no e-mail on record', 'jobs-firms?status=untold'],
  untoldJobs: ['decided job with no e-mail on record', 'decided jobs with no e-mail on record', 'jobs?status=untold'],
  sendAsks: ['newsletter send asks what to do', 'newsletter sends ask what to do', 'newsletter'],
  scholarships: ['scholarship to check', 'scholarships to check', 'scholarships'],
  courseSign: ['course to read and sign', 'courses to read and sign', 'content-studio'],
  coursePublish: ['signed course to publish', 'signed courses to publish', 'content-studio'],
  newsSign: ['news item to read and sign', 'news items to read and sign', 'news-desk'],
  newsPublish: ['signed news item to publish', 'signed news items to publish', 'news-desk'],
  shelfRead: ['finished text to read and publish', 'finished texts to read and publish', 'content-studio'],
  filmWatch: ['finished video to watch', 'finished videos to watch', 'content-studio?tool=video'],
  keysEnding: ['key of the site ends soon', 'keys of the site end soon', 'settings'],
  providersDown: ['job provider is down', 'job providers are down', 'providers'],
} as const
export type WaitingKind = keyof typeof KINDS

export function waitingItems(counts: Record<WaitingKind, number | null>, base: string): Waiting[] {
  return (Object.keys(KINDS) as WaitingKind[]).filter(kind => counts[kind] !== 0).map(kind => {
    const [one, many, page] = KINDS[kind], count = counts[kind]
    return { label: count === 1 ? one : many, count, href: `${base}/${page}` }
  })
}
