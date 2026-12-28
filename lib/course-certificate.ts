// The certificate of completion of a planned course (release B5; the blueprint's 5.6): made on the visitor's own device
// from a name typed there. Nothing of it is sent, stored or known to the site, so nothing here can confirm one later.
// Its words were read against the legal rules: a record of a free course completed, and never a qualification.

/** The share of the final test that completes a course, with any number of tries. */
export const PASS_MARK = 70
export const NAME_MIN = 2, NAME_MAX = 80

export const CERTIFICATE_WORDING = {
  offerTitle: 'A certificate of completion',
  below: 'A certificate of completion goes with this test: what it needs stands under the questions.',
  offer: `Score ${PASS_MARK}% or more in this test, with every lesson marked complete, and you can make a certificate of completion here. You can try as often as you like.`,
  lessonsOpen: (done: number, all: number) => `${done} of ${all} lessons are marked complete on this device. Mark the others first: this page forgets the test when you leave it.`,
  notYet: (pct: number) => `You scored ${pct}%. The certificate needs ${PASS_MARK}% or more: read the explanations and try again.`,
  passed: 'You have completed the course. Type your name as it should stand on the certificate.',
  privacy: 'The certificate is made on this device. Your name is not sent to us and not saved, and we keep no list of certificates, so we cannot confirm or replace one later.',
  name: 'Your name',
  nameNeeded: `Type at least ${NAME_MIN} letters of your name first.`,
  nameLong: `The name is too long for the certificate: use at most ${NAME_MAX} characters.`,
  make: 'Make the certificate',
  making: 'Making it…',
  // The page hands the file to the browser and cannot know what becomes of it.
  made: 'The certificate was made and handed to your browser as a PDF file: look among its downloads. If it is not there, press the button again, or open this page in another browser.',
  failed: 'The certificate could not be made on this device. Nothing was lost: please try again, or use another browser.',
  heading: 'Certificate of Completion',
  hasCompleted: 'has completed the free online course',
  site: 'a free learning website',
  note: 'A record of a free course completed for personal learning. It is not a qualification, an accreditation or a licence, and neither the identity nor the work of the person named was checked.',
} as const

/** A name as it is printed: one line, no control characters; null when it is too short or too long. */
export function certificateName(typed: string): string | null {
  const name = typed.normalize('NFC').replace(/[\t\n\v\f\r\u2028\u2029]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim()
  const length = Array.from(name).length
  return length >= NAME_MIN && length <= NAME_MAX ? name : null
}

/** Why the name cannot be printed, in one sentence; '' when it can. */
export function nameProblem(typed: string): string {
  if (certificateName(typed)) return ''
  return Array.from(typed.trim()).length > NAME_MAX ? CERTIFICATE_WORDING.nameLong : CERTIFICATE_WORDING.nameNeeded
}

/** The course's final test: the last one that is marked and has a question the player can mark; the certificate is offered there. */
export const finalTestOf = <T extends { kind: string; marked: number }>(items: readonly T[]): T | undefined => items.filter(i => i.kind !== 'exercise' && i.marked > 0).at(-1)

/** What stands between a visitor and the certificate: the final test's score (null until it is submitted) and the lessons marked complete. */
export function certificateState(score: number | null, lessons: readonly string[], completed: readonly string[]): 'open' | 'lessons' | 'score' | 'ready' {
  const done = lessons.every(l => completed.includes(l)) && lessons.length > 0
  if (score === null) return done ? 'open' : 'lessons'
  if (!done) return 'lessons'
  return score >= PASS_MARK ? 'ready' : 'score'
}

/** The lines of the certificate, top to bottom. */
export function certificateLines(c: { name: string; course: string; lessons: number; time: string; day: string; site: string }): string[] {
  return [CERTIFICATE_WORDING.heading, c.name, CERTIFICATE_WORDING.hasCompleted, c.course, [`${c.lessons} lesson${c.lessons === 1 ? '' : 's'}`, c.time && `about ${c.time}`, c.day].filter(Boolean).join(' · '), `${c.site} · ${CERTIFICATE_WORDING.site}`, CERTIFICATE_WORDING.note]
}

/** The file's name: the course's address, never the person's name. */
export const certificateFile = (slug: string): string => `certificate-${slug.replace(/[^a-z0-9-]/g, '')}.pdf`
