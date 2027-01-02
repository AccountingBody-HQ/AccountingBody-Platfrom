// The adviser's desk: every sentence that the owner or the adviser reads about it (release DS1).
export const DESK_WORDING = {
  form: 'The desk takes one act of its list with that act\'s own fields.',
  gone: 'There is no such listing.',
  notEmployer: 'Only a listing that an employer sent us is checked here.',
  decided: 'This listing does not wait for a decision any more.',
  moved: 'The listing is not the one that was read: it was changed since. Read it again.',
  person: 'The words of a check name no e-mail address and no phone number. Write it again without them.',
  notAllYes: 'A check says "approve" only when each of its eight points is a yes. Say "ask" instead.',
  switchOff: 'The owner\'s switch for approving employers\' listings is off. The check stands beside the listing for him.',
  noAdvice: 'Nothing was approved: the newest check of this very listing is not a clear yes.',
  enough: 'Five listings were approved here within a day: no more today. The owner can approve it himself.',
  stops: 'The site itself sees something against this listing: a person must look at it first. Nothing was approved.',
  held: 'The firm carries the sender\'s own name, so nothing of the listing is shown here: it is for the owner to read.',
  noItem: 'There is no such item in this area.',
  notesFull: 'Fifty notes stand for the owner already: no more until he has put some away.',
  wrong: 'Something went wrong. It is not known whether anything was done: read again before you ask again.',
  // The stops: what the site itself sees, whatever a check says.
  stopPerson: 'The sender\'s details were taken off this listing, or none are there.',
  stopMailbox: 'It was sent from a private mailbox, not from a company\'s own address.',
  stopFee: 'It speaks of a fee, or asks for a passport or bank details.',
  stopAddress: 'The address to apply at is no web address.',
} as const

/** The eight points of a genuine listing, in their order. */
export const CHECK_POINTS = {
  company: 'The company is real',
  sender: 'The e-mail address it came from is the company\'s own',
  apply: 'People apply at the company or at a known recruiter',
  sense: 'The place, the work and the pay fit together',
  asks: 'It asks applicants for no money, bank detail or identity document',
  field: 'It is work in accounting, finance, audit, tax or payroll',
  lawful: 'It asks nothing unlawful of an applicant',
  double: 'It is not a second copy of a listing that stands',
} as const
export type CheckPoint = keyof typeof CHECK_POINTS
export const CHECK_POINT_NAMES = Object.keys(CHECK_POINTS) as readonly CheckPoint[]

/** On the card of a listing. */
export const CHECK_CARD = {
  title: 'The team\'s check',
  verdict: { approve: 'Genuine: approve it', reject: 'Not genuine: refuse it', ask: 'Look at this one yourself' } as Record<string, string>,
  ok: { yes: 'Yes', no: 'No', unsure: 'Not sure' } as Record<string, string>,
  changed: 'The listing was changed after this check: the check is about the earlier text.',
  notRead: 'Whether there is a check could not be read just now. Load the page again.',
  yours: 'The decision is yours: the buttons work as always.',
} as const

/** The notes on the Command Centre (DS2). */
export const NOTES_CARD = {
  title: 'The team recommends',
  help: 'What the team found while reading the admin. Nothing was changed: open it, decide, then put the note away.',
  open: 'Open it',
  away: 'Put away',
  notAway: 'The note could not be put away. Try again.',
  gone: 'This note was put away already.',
  notRead: 'The team\'s notes could not be read just now. Load the page again.',
  area: { articles: 'Article', questions: 'Question set', courses: 'Course', scholarships: 'Scholarship', providers: 'Job source', books: 'Book', newsletter: 'Newsletter issue' } as Record<string, string>,
} as const
