// Every text the Content Studio shows (D379, D370, D384 and the new texts
// shown to the owner with E2, E3a and E3b). No other file of the Studio holds
// visible text. Runs in the browser too: it imports nothing.

export const LEVEL_OPTIONS = [
  { id: 'acca', label: 'ACCA level' },
  { id: 'cima', label: 'CIMA level' },
  { id: 'icaew', label: 'ICAEW level' },
  { id: 'aat', label: 'AAT level' },
  { id: 'eticpa-cpa', label: 'ETICPA CPA' },
  { id: 'eticpa-atq', label: 'ETICPA ATQ' },
] as const

/** The eleven things the notes tab makes (D384), in the engine's order of the document types. */
export const TYPE_OPTIONS = [
  { id: 'study-note', label: 'Study note' },
  { id: 'article', label: 'Article' },
  { id: 'exam-technique-guide', label: 'Exam technique guide' },
  { id: 'subject-overview', label: 'Subject overview' },
  { id: 'accounting-guide', label: 'Accounting guide' },
  { id: 'management-accounting-guide', label: 'Management accounting guide' },
  { id: 'tax-guide', label: 'Tax guide' },
  { id: 'audit-assurance-guide', label: 'Audit and assurance guide' },
  { id: 'financial-management-guide', label: 'Financial management guide' },
  { id: 'ethics-professional-standards-guide', label: 'Ethics and professional standards guide' },
  { id: 'business-law-regulation-guide', label: 'Business law and regulation guide' },
] as const

/** The subjects of a note (the site's study category names). */
export const SUBJECT_OPTIONS = [
  { id: 'financial-accounting', label: 'Financial Accounting' },
  { id: 'management-accounting', label: 'Management Accounting' },
  { id: 'financial-management', label: 'Financial Management' },
  { id: 'audit-assurance', label: 'Audit and Assurance' },
  { id: 'taxation', label: 'Taxation' },
  { id: 'business-management', label: 'Business Management' },
  { id: 'economics', label: 'Economics' },
  { id: 'financial-market', label: 'Financial Market' },
  { id: 'ethics-professional-standards', label: 'Ethics and Professional Standards' },
  { id: 'business-law-regulation', label: 'Business Law and Regulation' },
] as const

/** The open ETICPA modules (value "level/module"). */
export const ETICPA_MODULE_OPTIONS = [
  { id: 'level-1/introduction-to-accounting', label: 'Level 1 · Introduction to Accounting' },
  { id: 'level-1/cost-accounting', label: 'Level 1 · Cost Accounting' },
  { id: 'level-2/financial-accounting', label: 'Level 2 · Financial Accounting' },
  { id: 'level-2/management-accounting', label: 'Level 2 · Management Accounting' },
  { id: 'level-2/assurance-controls-ethics', label: 'Level 2 · Assurance, Controls & Ethics' },
] as const

/** The two canonical owners (D272, D394): the site Google treats as an item's home. */
export const OWNER_OPTIONS = [
  { id: 'accountingbody', label: 'AccountingBody · global content' },
  { id: 'ethiotax', label: 'EthioTax · Ethiopia-specific content' },
] as const

export const WORDING = {
  // Approved (D379, D370)
  menuLabel: 'Content Studio',
  menuSub: 'Plan, make and check content',
  pageTitle: 'Content Studio',
  // E4b-2 (D401): the intro names the explainers too (shown to the owner by picture)
  pageIntro: 'Make practice questions, study notes, guides and question explainers. Every output is checked before it can be published.',
  tabPlan: 'Plan',
  tabMake: 'Make practice questions',
  planTitle: 'What to make next',
  emptySubjectsTitle: 'Empty mock-exam subjects',
  emptySubjectsHelp: 'These subjects have no practice questions yet. Each needs 50 questions before its mock exam opens.',
  subjectLine: (subject: string, n: number, m: number) => `${subject}: ${n} of 50 questions · ${m} study notes without a set`,
  otherTitle: (n: number) => `Other study notes without a practice set (${n})`,
  eticpaMissing: (list: readonly string[]) => `ETICPA modules with no study notes yet: ${list.join(', ')}. They are made later, with the study notes.`,
  makeQuestions: 'Make questions',
  showMore: 'Show 10 more',
  planFailed: 'Could not read the plan. Please try again.',
  noteBoxTitle: 'Study note',
  noteHelp: "Type the study note's ID (AB-ART-…). The questions are written from this note and linked to it.",
  findNote: 'Find note',
  found: (title: string, subject: string, module: string) => `Found: ${title} · ${subject} · ${module}`,
  notFound: 'No published study note has that ID.',
  count10: '10 questions',
  count20: '20 questions (two steps)',
  // D397: the owner asked for 25 questions per topic (shown by picture)
  count25: '25 questions (three steps)',
  levelLabel: 'Level',
  levelOptions: LEVEL_OPTIONS,
  levelHelp: 'Sets the depth. It is never named in the questions.',
  validAsAtLabel: 'Valid as at',
  validAsAtHelp: 'Tax rules change. The questions are written as at this date.',
  copyPrompt: 'Copy prompt',
  copyHelp: 'Free. Paste it into any AI (Claude, ChatGPT, Gemini…), then paste the output below.',
  generateHere: 'Generate here',
  generateHelp: (cost: string) => `The site asks the AI for you. Estimated cost: up to ${cost}.`,
  stepProgress: (i: number, n: number) => `Step ${i} of ${n}: writing questions…`,
  aiFailed: 'The AI did not answer in time. Nothing was saved. Please try again.',
  // D398 (owner's wording, 3 Dec): the AI's "output", not its "answer", on both tabs
  pasteLabel: "Paste the AI's output here",
  checkAnswer: 'Check the output',
  score: (n: number) => `Quality score: ${n}/100`,
  ready: 'Ready to publish',
  notReady: 'Not ready: fix the problems below, then check again.',
  problems: (n: number) => `Problems (${n})`,
  warnings: (n: number) => `Warnings (${n})`,
  notCheckedTitle: 'Not checked',
  secondOpinion: 'Ask for a second opinion',
  checkerNotes: (n: number) => `Checker notes (${n})`,
  checkerNothing: 'The checker found nothing to change.',
  previewTitle: 'Preview',
  correctAnswer: 'Correct answer',
  publish: 'Publish',
  publishTitle: (title: string) => `Title: ${title} — Practice Questions`,
  // D396: a practice set takes its study note's owner (texts shown to the owner by picture)
  setHome: (home: string) => `Home: ${home}, the same as its study note.`,
  published: (id: string, n: number, home: string) => `Published: ${id} · ${n} questions. It is on both sites. Its home is ${home}.`,
  // New in E2 (shown to the owner at the checkpoint)
  validAsAtNeeded: "Please enter the 'Valid as at' date.",
  pasteFirst: "Paste the AI's output first.",
  notPublishable: 'The output passed the checks but could not be made ready to publish.',
  reviewNoJson: 'The second opinion has no JSON.',
  reviewBadShape: 'The second opinion is not in the expected shape.',
  noteWhere: 'Where:',
  noteProblem: 'Problem:',
  noteSuggestion: 'Suggestion:',
  questionLabel: (n: number) => `Question ${n}`,
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the text and copy it.',
  finding: 'Finding…',
  checking: 'Checking…',
  publishing: 'Publishing…',
  somethingWrong: 'Something went wrong. Nothing was saved. Please try again.',
  stepGenerateReview: 'Asking for a second opinion…',
  // New in E3 (shown to the owner with the E3a brief)
  topicNeeded: 'Please type a topic of 3 to 120 characters.',
  titleTaken: 'A note with this title already exists. Change the title in the output, then check again.',
  // The notes tab (D384, approved by picture; new texts shown to the owner at the E3b checkpoint)
  tabNotes: 'Make notes and guides',
  whatToMake: 'What to make',
  typeLabel: 'Type',
  typeOptions: TYPE_OPTIONS,
  topicLabel: 'Topic',
  topicHelp: 'What the note is about, in a few words.',
  subjectLabel: 'Subject',
  subjectOptions: SUBJECT_OPTIONS,
  subjectHelp: 'Sets where the note appears on the study pages.',
  guideSubjectHelp: 'A guide is always written for its own subject.',
  noteLevelHelp: 'Sets the depth. It is never named in the note.',
  moduleLabel: 'ETICPA module (optional)',
  moduleNone: 'None',
  moduleOptions: ETICPA_MODULE_OPTIONS,
  moduleHelp: 'For ETICPA levels: the module the note belongs to. ETICPA notes follow Ethiopian rules; all others follow UK and IFRS rules.',
  sourceLabel: 'Based on a study note (optional)',
  sourceHelp: "Type a study note's ID to write from it. Leave it empty to write from the topic.",
  noteDateHelp: 'Tax rules change. The note is written as at this date.',
  writingNote: 'Writing the note…',
  titleLabel: 'Title',
  whereLabel: 'Where it goes',
  where: (category: string) => `Study › ${category} · both sites`,
  previewPage: 'Preview the page',
  hidePreview: 'Hide the preview',
  // D395: the canonical owner is chosen for every note and guide (D394; texts shown to the owner by picture)
  ownerLabel: 'Canonical owner',
  ownerChoose: 'Choose the owner',
  ownerOptions: OWNER_OPTIONS,
  ownerHelp: "The site Google treats as this page's home. Both sites still show it.",
  ownerNeeded: 'Choose the canonical owner before you publish.',
  notePublished: (id: string, home: string) => `Published: ${id}. It is on both sites. Its home is ${home}.`,
  openPage: 'Open the page',
  // E4b-1 (D401): the explainer publish route's refusals (shown to the owner with the E4b-1 pictures)
  questionNotFound: 'No published practice question has that ID.',
  explainerNotSuitable: 'This question cannot be explained here: it needs four options and a correct answer.',
  explainerNoNote: 'This question cannot be explained yet: its practice set has no published study note.',
  explainerExists: 'This question already has an explainer.',
  explainerTitleTaken: 'Another explainer in this set has this title. Change the title in the output, then check again.',
  // E4b-2 (D401): the "Explain a question" tab (shown to the owner by picture)
  tabExplain: 'Explain a question',
  setBoxTitle: 'Practice set',
  setHelp: "Type the practice set's ID (AB-QZ-…), its address, or a few words of its title.",
  findSet: 'Find set',
  setNotFound: 'No published practice set matches that.',
  setChoose: 'More than one set matches. Choose one:',
  setFound: (title: string, home: string) => `Found: ${title} · Home: ${home}`,
  questionsTitle: 'Questions in this set',
  questionsHelp: 'Choose a question to explain. Each question can have one explainer, on its own page.',
  explained: 'Explained',
  openExplainer: 'Open its page',
  notSuitable: 'Cannot be explained (needs four options)',
  explainThis: 'Explain',
  explaining: (n: number) => `Explaining question ${n}`,
  explainerLevelHelp: 'Sets the depth. It is never named in the explainer.',
  explainerDateHelp: 'Tax rules change. The explainer is written as at this date.',
  writingExplainer: 'Writing the explainer…',
  explainerWhere: (setTitle: string) => `Practice Questions › ${setTitle} › Question explained · both sites`,
  explainerHome: (home: string) => `Home: ${home}, the same as its practice set.`,
  explainerPublished: (title: string, home: string) => `Published: ${title}. It is on both sites. Its home is ${home}.`,
  // The page's own words, so the preview looks like the page (app/practice-questions/[slug]/explained/[explainer]/page.tsx)
  pageQuestionLabel: 'The question',
  pageCorrectMark: '✓ correct answer',
} as const

/** The module label when a note has no ETICPA module. */
export const NO_MODULE_LABEL = 'Accounting Body'
