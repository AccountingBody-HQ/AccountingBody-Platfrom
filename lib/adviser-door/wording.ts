// The adviser's door: every sentence the owner reads about it on the Settings page (TD1A).
export const DOOR_SCREEN = {
  title: 'The adviser\'s door',
  help: 'While this door is open, the site looks into our private post box every two minutes for a written answer of a course lesson that the adviser has put there. It goes through the Course Planner\'s own checks and is saved as a draft that no visitor sees. The door cannot publish, sign off, send anything to anyone, delete anything, use the paid AI or read a person\'s data. You read and sign off as before.',
  open: 'The door is open.',
  closed: 'The door is closed. Nothing can come through it.',
  since: (when: string) => `Since ${when}.`,
  toOpen: 'Open the door',
  toClose: 'Close the door',
  opened: 'The door is open now.',
  shut: 'The door is closed now.',
  notRead: 'Whether the door is open could not be read just now. Load the page again.',
  notChanged: 'The door could not be changed. It stands as it stood. Try again.',
  actsTitle: 'What came through it',
  actsNone: 'Nothing has come through the door yet.',
  act: { 'lessons.read': 'Read a course\'s lessons', 'lessons.start': 'Opened a lesson to write', 'lessons.prompt': 'Read a lesson\'s prompt', 'lessons.answer': 'Handed in a lesson', refused: 'A request that was refused' } as Record<string, string>,
  outcome: { begun: 'begun, not ended', done: 'done', refused: 'refused', failed: 'failed' } as Record<string, string>,
} as const
