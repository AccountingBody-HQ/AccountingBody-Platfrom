// TP-3: every visible word of the public exam-paper pages and of the paper
// links on a qualification home, in one place (the owner approves them with
// pictures before release, D332).
export const PAPERS_WORDING = {
  eyebrow: (qualification: string) => `${qualification} · Exam paper`,
  title: (code: string, name: string) => (code ? `${code} ${name}` : name),
  intro: (qualification: string, stage: string) =>
    `Free study notes and practice questions for this ${qualification} paper${stage ? ` (${stage})` : ''}, grouped by the topics its syllabus covers.`,
  facts: {
    notes: (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'study note' : 'study notes'}`,
    sets: (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'practice set' : 'practice sets'}`,
    free: 'Free, no sign-up',
  },
  topicsHeading: 'Topics in this paper',
  topicsHelp: 'Jump to a topic to see its notes.',
  notesCount: (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`,
  practiceHeading: 'Practice questions',
  practiceHelp: 'Exam-standard questions on the topics of this paper, every answer explained.',
  noPractice: 'Practice questions for this paper are on their way.',
  noNotes: 'Study notes for this paper are on their way. Meanwhile, the qualification page has everything published so far.',
  backTo: (qualification: string) => `All ${qualification} papers`,
  mockLink: 'Take a mock exam',
  // On the qualification home's pathway.
  pathwayPapers: (n: number) => `${n} ${n === 1 ? 'paper' : 'papers'}`,
  seo: {
    title: (q: string, code: string, name: string) => `${q} ${code ? `${code} ` : ''}${name}: study notes and practice questions`,
    description: (q: string, name: string) => `Free ${q} ${name} study notes and practice questions, grouped by syllabus topic. Clear explanations, every answer worked.`,
  },
} as const
