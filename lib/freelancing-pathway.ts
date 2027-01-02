// A registration made on the Freelancing Pathways page is saved in the same
// list as a job seeker's, marked by its pathway. It is a registration of
// interest, not an application: every message after the form uses words of
// its own. These few rules are shared by the form, the two routes and the
// admin buttons; nothing here touches the server.

export const FREELANCING_PATHWAY = 'freelancing-pathways'

export type RegistrationPathway = 'direct' | typeof FREELANCING_PATHWAY

// Only the one known value is kept; anything else is a job seeker's ('direct').
export function storedPathway(value: unknown): RegistrationPathway {
  return value === FREELANCING_PATHWAY ? FREELANCING_PATHWAY : 'direct'
}

export function isFreelancingPathway(value: unknown): boolean {
  return value === FREELANCING_PATHWAY
}

// The e-mail link of a Freelancing Pathways registration names its form, so
// that every outcome, also a link that is no longer valid, opens that page.
export function verifyLinkFor(baseUrl: string, token: string, freelancing: boolean): string {
  const link = `${baseUrl}/api/recruitment/verify-email?token=${token}`
  return freelancing ? `${link}&from=${FREELANCING_PATHWAY}` : link
}

// Where the e-mail link lands: the form the registration was made on.
export function verifyLandingPath(freelancing: boolean, value: 'true' | 'already' | 'invalid' | 'error'): string {
  return freelancing ? `/freelancing-pathways?verified=${value}#register` : `/jobs/find-work?verified=${value}`
}

// The form's state for the value the e-mail link comes back with.
export type FreelancingLinkState = 'idle' | 'confirmed' | 'already' | 'invalid' | 'linkRetry'

/** The word of the link in the page's address, as the server reads it (HY1); null when there is none, or more than one. */
export const freelancingLinkWord = (params: Record<string, string | string[] | undefined> | undefined): string | null => (typeof params?.verified === 'string' ? params.verified : null)
export function freelancingLinkState(search: string): FreelancingLinkState {
  return freelancingWordState(new URLSearchParams(search).get('verified'))
}
export function freelancingWordState(value: string | null): FreelancingLinkState {
  if (value === 'true') return 'confirmed'
  if (value === 'already') return 'already'
  if (value === 'invalid') return 'invalid'
  if (value === 'error') return 'linkRetry'
  return 'idle'
}

// The subject of the admin's reply to a registration, by the form it came from.
export function candidateReplySubject(pathway: unknown, fullName: string): string {
  return isFreelancingPathway(pathway)
    ? `Re: Your Freelancing Pathways registration — ${fullName}`
    : `Re: Candidate Registration — ${fullName}`
}

export const FREELANCING_NO_EMAIL_NOTE = 'No e-mail is sent for a Freelancing Pathways registration.'
