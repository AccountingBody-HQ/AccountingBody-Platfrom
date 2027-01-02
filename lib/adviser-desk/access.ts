// What the adviser may see of the team's area, screen by screen (release DS1; the owner's decisions D1364, D1365 and D1368:
// the whole admin in one plan, except the sensitive areas, and in line with the UK GDPR). THE ONE LIST: a test fails when a
// screen or a route of the team's area has no line here, and when an act of the adviser's door works on a closed one.
//   open    the matter itself may be read, checked and recommended on (content, listings, settings by name)
//   totals  a screen that holds people: how many wait and since when; never who, and nothing that a person wrote
//   closed  nothing passes
// The marks say the MOST that an act may ever do there; which acts there are stands in lib/adviser-door/door.ts.
export type AccessMark = 'open' | 'totals' | 'closed'
export interface AccessLine { name: string; mark: AccessMark; /** What may pass. */ may: string; /** What never does. */ never: string }

/** By the screen's first folder in the team's area; '' is the first page. */
export const DESK_ACCESS: Readonly<Record<string, AccessLine>> = {
  '': { name: 'Command Centre', mark: 'totals', may: 'How many wait, by kind, and since when.', never: 'The names beside them.' },
  'ab-press': { name: 'AB Press', mark: 'open', may: 'Which books were made, and what their checks said.', never: 'The paid making of a book or a cover.' },
  articles: { name: 'Articles', mark: 'open', may: 'The notes and guides, their checks and states.', never: 'Publishing, taking down, deleting.' },
  candidates: { name: 'Candidates', mark: 'totals', may: 'How many wait and since when.', never: 'Everything about a person.' },
  'content-studio': { name: 'Content Studio', mark: 'open', may: 'The plan, the prompts, the checks; laying finished work ready for you.', never: 'Publishing, posting, the paid AI.' },
  'course-planner': { name: 'Course Planner', mark: 'open', may: 'The lessons, tests and checks of a course, as drafts.', never: 'Signing, publishing, withdrawing, the paid AI.' },
  courses: { name: 'Courses', mark: 'open', may: 'The courses as they stand.', never: 'Publishing, taking down, deleting.' },
  employers: { name: 'Employers', mark: 'totals', may: 'How many hiring briefs wait and since when.', never: 'Who sent them and what they wrote.' },
  jobs: { name: 'Jobs', mark: 'open', may: 'The text of an employer\'s listing without the sender\'s name, number and full e-mail address; a written check beside it; approving a genuine one, only while your switch for it is on.', never: 'Refusing, closing, featuring, deleting; your notes; payments.' },
  'jobs-firms': { name: 'Jobs & Firms', mark: 'totals', may: 'How many applications wait and since when.', never: 'The people behind them; approving; writing to them.' },
  'news-desk': { name: 'News desk', mark: 'open', may: 'The items; drafts and the check of their facts.', never: 'Signing, publishing, withdrawing.' },
  newsletter: { name: 'Newsletter', mark: 'open', may: 'The issues and their state; how many readers there are.', never: 'Sending; any address.' },
  'personal-data': { name: 'Personal data', mark: 'closed', may: 'Nothing.', never: 'Everything.' },
  providers: { name: 'Providers', mark: 'open', may: 'The state, the last runs and the errors of a job source.', never: 'Keys; changing a source; starting a run.' },
  questions: { name: 'Questions', mark: 'open', may: 'The question sets, their checks and states.', never: 'Publishing, taking down, deleting.' },
  'recycle-bin': { name: 'Recycle bin', mark: 'totals', may: 'How many copies of each kind are kept.', never: 'The copies; bringing back; deleting for good.' },
  scholarships: { name: 'Scholarships', mark: 'open', may: 'The entries, their states and sources.', never: 'Publishing, deleting.' },
  settings: { name: 'Settings', mark: 'open', may: 'Which settings are there, by name, and which key ends when.', never: 'Any value; any change; the switches of this door.' },
  subjects: { name: 'Subjects', mark: 'open', may: 'The subjects as the pages use them.', never: 'Changing it.' },
  submissions: { name: 'Submissions', mark: 'totals', may: 'How many requests and messages wait and since when.', never: 'Who wrote and what they wrote.' },
  subscribers: { name: 'Subscribers', mark: 'totals', may: 'How many there are.', never: 'Every address.' },
}
/** The routes of the team's area whose folder is not a screen's own: the screen each belongs to. */
export const ROUTE_SCREEN: Readonly<Record<string, string>> = {
  actions: 'submissions', categories: 'articles', 'course-factory': 'courses', news: 'news-desk', 'notify-candidate': 'candidates', 'notify-firm': 'jobs-firms', reply: 'submissions', studio: 'content-studio',
}
/** The routes that stand for no screen and are closed to every act: the owner's own switches of this door. */
export const CLOSED_ROUTES = ['adviser-door'] as const
/** The screens each tool of the door works on. */
export const TOOL_SCREENS: Readonly<Record<string, readonly string[]>> = {
  lessons: ['course-planner'], assessments: ['course-planner'], quality: ['course-planner'], news: ['news-desk'], studio: ['content-studio', 'articles', 'news-desk'], shelf: ['content-studio'], desk: ['', 'jobs', 'ab-press', 'articles', 'courses', 'newsletter', 'providers', 'questions', 'scholarships', 'settings'],
}
/** The tables that hold people. The desk reads of them a number and the day of the oldest, and no other column. */
export const PEOPLE_TABLES = ['contact_submissions', 'help_requests', 'introductions', 'employer_briefs', 'job_seeker_registrations', 'firms_applications', 'email_subscribers', 'saved_jobs', 'admin_recycle_bin'] as const
