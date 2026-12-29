// The lessons tool's sentences (the lessons release, B3): every text its
// server answers and its screen shows stands here, so each can be read
// against the rules for wording (what happened; what was not done; what to do
// next; no jargon) and pinned by a test.

/** How a waiting lesson goes on: the same words after each cause. */
const WAITS = ' Nothing is lost: every lesson already written is kept. Press “Show the prompt for this lesson”, run it in an outside AI and paste its answer, which costs nothing here; or cancel this lesson.'

export const LESSONS_WORDING = {
  somethingWrong: 'Something went wrong. Nothing was saved. Please try again.',
  noDesign: 'Lessons are written from an approved design. Approve a design first (stage 3).',
  designUnread: 'The approved design of this course can no longer be read, so no lesson can be written from it. Make and approve a new design.',
  // A lesson adapted from a note of our own.
  noteTitle: 'Adapt one of our notes (optional)',
  noteHelp: (more: string) => `Type the content ID of a published study note, for example AB-ART-00042. The next lesson is then written anew from that note, for this course and the example business it uses; the note itself stays as it is and is not cited. It counts for the next lesson only, by either way of writing it, and adds up to about ${more} to each request to the platform’s AI.`,
  noteUsed: (id: string) => `This lesson is being adapted from the note ${id}.`,
  noteId: 'That is not the ID of a study note. It looks like AB-ART-00042. Nothing was started.',
  noteNotFound: 'No published study note with text has that ID. Nothing was started.',
  noteTooLong: 'That note is longer than a lesson can be adapted from (24,000 characters). Nothing was started. Choose a shorter note, or leave the box empty.',
  notNext: 'Lessons are written in order. That lesson is not the next one to write, and it is not the last one written. Nothing was started.',
  makingExists: 'A lesson is already being written. Continue it, or cancel it first.',
  makingOver: 'This lesson is no longer being written: it was saved, cancelled or replaced. Reload the page to see what is saved.',
  lessonChanged: 'This lesson can no longer be continued: the lesson before it, the course’s sources or the approved design changed after it was started. The making was stopped, and no written lesson was changed. Start the lesson again.',
  stepBusy: 'This lesson is busy: an answer is being checked, or a request ended without finishing. Nothing was asked or kept by this press. Wait until it ends — six minutes at the most — then continue.',
  makingLost: 'This answer was not kept: while it was being made, the lesson was cancelled, replaced or taken on by another press. If the platform’s AI answered, what that answer cost is in the course’s costs. Reload the page to see where the lesson stands.',
  // M64: the record was closed or taken over BEFORE the AI was asked.
  makingGone: 'This lesson is no longer being written by this press: it was cancelled, replaced or taken on by another press before the platform’s AI was asked. Nothing was asked and nothing was spent. Reload the page to see where the lesson stands.',
  // M64: no key is set, so trying again cannot help.
  aiNoKey: 'The platform’s AI is not set up on this site: its key is missing. Nothing was asked and nothing was spent, and trying again will not help. Press “Show the prompt for this lesson” and paste an outside AI’s answer, or have the key set.',
  aiFailed: 'The AI gave no answer that could be used, or did not answer in time. The provider may still have charged for the request. Nothing was saved, and every lesson already written is kept. Continue to try this lesson again.',
  // ML1: what is true — three failed answers end ONE try of a lesson (an answer cut off in between is not one of them, and a new try starts at nought).
  waitsTries: 'The platform’s AI will not be asked again for this try of the lesson: three of its answers did not pass the checks.' + WAITS,
  waitsCut: 'The platform’s AI will not be asked again for this lesson: its answer ran out of room twice.' + WAITS,
  waitsCourse: (most: number) => `The platform’s AI will not be asked again for the lessons of this design: together they have used their ${most} requests (three times the number of its lessons).` + WAITS,
  answerNeeded: 'Paste the whole answer of the outside AI (at most 300,000 characters). Nothing was checked or kept.',
  answerRefused: 'The answer did not pass the checks and was not kept. The problems are listed below; the prompt now names them. Run it again and paste the new answer.',
  saveRefused: 'The lesson passed its checks but could not be saved, because the course changed while it was being written. Nothing was saved. Reload the page and write the lesson again.',
  notLast: 'Only the last written lesson can be taken away or written again: the lessons after it were written from it. Nothing was changed.',
  clearCount: 'The number of written lessons changed since this page was loaded. Nothing was taken away. Reload the page and try again.',
  lessonNotFound: 'That lesson is not written yet.',
  // ML1: the date a tax lesson states is the newest "read on" date of the course's sources, never the day of the press.
  noDatedSource: 'This is a tax course, and each of its lessons states the date its rates and rules were read on: the newest “read on” date of the course’s sources. The course has no source with a note whose “read on” date is today or earlier to take that date from. Nothing was started and nothing was spent. Add a source with a note (stage 2), then write the lesson.',

  // ── The screen ─────────────────────────────────────────────────────────────
  stageTitle: '4. The lessons',
  stageHelp: (one: string, all: string, left: number, most: string, requests: number) => `Each lesson is written from the approved design, in order, and is told what the lessons before it taught. A lesson is checked before it is saved, and a saved lesson is kept if you close this page. One lesson usually costs no more than about ${one}${left > 1 ? `; the ${left} still to write about ${all}` : ''}. If the AI has to repeat a lesson it costs more. Two limits hold the cost: one try of a lesson stops after three answers that fail the checks, and the lessons of this design together ask the platform’s AI at most ${requests} times — at the very most about ${most} more for the whole course.`,
  // ML1: shown in the cost line's place when the design's lessons have no request left; the paid buttons are off.
  courseSpent: (most: number) => `The lessons of this design have used their ${most} requests to the platform’s AI, so it will not be asked for another lesson. Every lesson already written is kept. To write the rest, press “Show the prompt for this lesson”, run it in an outside AI and paste its answer, which costs nothing here.`,
  frozenNote: 'While this course holds written lessons, its plan and its approved design cannot be changed. To change either, take the lessons away first.',
  waitForDesign: 'Approve a design (stage 3) to write the lessons.',
  // MM1: a paid answer whose cost could not be added to the record (reported to the error service too).
  costMissing: 'What at least one AI request for these lessons cost could not be added to the course’s costs, so the cost shown for this course is too low. It was reported; the figures needed to work it out are kept in its record.',
  unreadRecords: (n: number) => `${n} record${n === 1 ? '' : 's'} of a lesson’s making for this course could not be read, so ${n === 1 ? 'its' : 'their'} requests are not in the count of requests used.`,
  requestsUsed: (used: number, most: number) => `Requests to the platform’s AI used for the lessons of this design: ${used} of ${most}.`,
  // MM1: a PASTED answer came back to a record that was closed meanwhile.
  pasteLost: 'This pasted answer was not kept: while it was being checked, the lesson was cancelled, replaced or taken on by another press. The platform’s AI was not asked and nothing was spent. Reload the page to see where the lesson stands.',
  // M64: said before the press, on a tax course.
  taxDate: (day: string, partMade: boolean) => (partMade ? `Tax course: the lesson being written says that its rates and rules are as at ${day} — the date fixed when it was started.` : `Tax course: the next lesson will say that its rates and rules are as at ${day} — the newest “read on” date of the course’s sources (stage 2).`),
  noDatedSourceNote: 'This is a tax course, and each of its lessons states the date its rates and rules were read on: the newest “read on” date of the course’s sources. The course has no source with a note whose “read on” date is today or earlier to take that date from, so no lesson can be written yet. Add a source with a note (stage 2).',
  // ML1: said BEFORE the press that closes it.
  staleMaking: (cost: string) => `A lesson was part made, but it can no longer be continued: the lesson before it, the course’s sources or the approved design changed after it was started. It is closed when you next write a lesson; no written lesson is changed. What it has cost so far (${cost}) stays in the course’s costs.`,
  discardWaits: 'While a lesson is part made, a written lesson cannot be taken away or written again. Continue that lesson or cancel it first.',
  readLessonNamed: (title: string) => `Read the lesson “${title}”`,
  listTitle: (written: number, total: number) => `${written} of ${total} lessons are written`,
  stateWritten: (words: number, score: number) => `written: ${words} words, quality score ${score} of 100`,
  stateNext: 'next to write',
  stateLater: 'not written yet',
  writeNext: (title: string) => `Write the next lesson: ${title}`,
  writeAll: (left: number) => `Write all ${left} remaining lessons`,
  writeAgain: 'Write the last written lesson again',
  continueLesson: 'Continue this lesson',
  pauseAll: 'Pause after this lesson',
  cancelLesson: 'Cancel this lesson',
  // M64: asked before a part-made lesson is cancelled.
  cancelLessonAsk: 'Cancel this lesson? What was made of it so far is discarded; what it cost stays in the course’s costs. Every written lesson is kept.',
  lessonCancelled: 'The lesson was cancelled. No written lesson was changed.',
  lessonWaiting: (title: string) => `A lesson is part made: “${title}”.`,
  working: (n: number, total: number, title: string) => `Writing lesson ${n} of ${total}: ${title}… a lesson can take a minute or two.`,
  retryNote: 'The AI’s last answer to this lesson was not accepted, so the lesson is being asked again. What was wrong:',
  lessonSaved: (n: number, total: number) => `Lesson ${n} of ${total} is written and saved as a draft.`,
  allWritten: 'Every lesson of the design is written. Read each one below.',
  paused: 'Paused. Every lesson already written is kept.',
  problemsTitle: 'The problems',
  warningsTitle: 'Notes on the lesson just saved',
  warningsHelp: 'These did not stop the lesson, but each deserves a look when you read it.',
  outsideTitle: 'Or use an outside AI',
  outsideHelp: 'Show the prompt of the lesson (the text you give to the other AI), copy it into another AI tool such as Claude or ChatGPT, and paste its whole answer here. A pasted answer goes through the same checks as the platform’s own and costs nothing on this platform; when it passes, the lesson is saved at once.',
  showPrompt: 'Show the prompt for this lesson',
  promptLabel: 'The prompt to copy',
  copyPrompt: 'Copy the prompt',
  promptCopied: 'Copied.',
  promptNotCopied: 'Could not copy. Select the text and copy it yourself.',
  answerLabel: 'The outside AI’s whole answer',
  checkAnswer: 'Check the answer',
  readLesson: 'Read',
  closeLesson: 'Close',
  removeLast: 'Take the last written lesson away',
  removeHelp: (title: string) => `This deletes the written lesson “${title}” for good. The lessons before it are kept.`,
  removeConfirm: 'Yes, take it away',
  lessonRemoved: 'The lesson was taken away.',
  clearAll: 'Take all the lessons away',
  clearHelp: (written: number) => `This deletes all ${written} written ${written === 1 ? 'lesson' : 'lessons'} of this course for good. The plan, the design, the sources and the record of what the lessons cost are kept; afterwards the plan and the design can be changed again.`,
  clearConfirm: (written: number) => `Yes, take all ${written} away`,
  lessonsCleared: (n: number) => `${n} written ${n === 1 ? 'lesson was' : 'lessons were'} taken away. The plan and the design can be changed again.`,
  keepThem: 'Keep them',
  againHelp: (title: string) => `Writing “${title}” again replaces its text when the new answer passes its checks; until then the written lesson stays as it is.`,
  againConfirm: 'Yes, write it again',
} as const
