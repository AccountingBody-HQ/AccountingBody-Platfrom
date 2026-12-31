// The sentences of the files of a course (PG2): the desk's and its server's. What happened; what was not done; what to do next.
export const FILES_WORDING = {
  title: 'The files of the course',
  help: 'A workbook to fill in, a data set, a form: a learner opens them from the course’s page and from the lesson you name; a file of the whole course stands in every lesson. Excel (.xlsx), CSV, PDF or Word (.docx), at most 4 MB each and 20 for a course.',
  public: 'Everybody can open a file as soon as it is added, also while the course is not published. Look into its properties first: the name of its author and its comments go out with it.',
  file: 'The file', name: 'Its name for the learner', nameHelp: '3 to 120 characters. Example: Cash flow workbook', about: 'What it is for', aboutHelp: '10 to 400 characters, in plain words.',
  lesson: 'Used in', whole: 'The whole course', add: 'Add the file', adding: 'Adding the file. It goes to our store first; this can take a minute.', added: 'The file is added. Learners find it on the course’s page, under the last chapter (a line at the top leads there), and in the lesson you named; a file of the whole course stands in every lesson. A published course shows it within a minute.',
  addedWhole: 'The file is added. Learners find it on the course’s page, under the last chapter (a line at the top leads there), and at the end of every lesson. A published course shows it within a minute.',
  deleting: 'Deleting the file.',
  none: 'This course has no file yet.', take: 'Delete', takeNamed: (t: string) => `Delete the file “${t}”`, takeAsk: (t: string) => `Delete the file “${t}”? It leaves the course’s pages and our store. Who has downloaded it keeps a copy.`, keep: 'Keep it', taken: 'The file is deleted.',
  left: 'The file has left the course’s pages, but our store did not delete it. The site no longer gives it; who knows its address in the store can still open it there.', open: 'Download', unread: 'The files could not be read just now. Nothing was changed.',
  off: 'Our own store is not connected, so no file can be added.',
  // CF1: a course made before the Course Planner. Its lessons have no key that a file could name, so a file is the whole course's.
  helpWhole: 'A workbook to fill in, a data set, a form: a learner opens them from the course’s page and from every lesson. Excel (.xlsx), CSV, PDF or Word (.docx), at most 4 MB each and 20 for a course.',
  noCourse: 'That course is not there any more. Reload the page.', wholeOnly: 'A file of this course belongs to the whole course, not to one lesson. Nothing was added. Reload the page and add it again.',
  somethingWrong: 'Something went wrong. Nothing was saved. Please try again.', maybe: 'It is not known whether this was done. Reload the page before you try again.',
  noFile: 'Choose a file first. Nothing was added.', badTitle: 'The name needs 3 to 120 characters, with letters in it, and no signs < or >. Nothing was added.', badAbout: 'Say in 10 to 400 characters what the file is for, without the signs < or >. Nothing was added.',
  badKind: 'Only Excel (.xlsx), CSV, PDF and Word (.docx) files can be added. Nothing was added.', noLesson: 'That lesson is not one of this course. Write its lessons first, or choose the whole course. Nothing was added.', full: 'This course has 20 files already. Delete one first. Nothing was added.',
  empty: 'This file is empty. Nothing was added.', tooLarge: 'This file is larger than 4 MB. Nothing was added.', notThatKind: 'This file is not what its name says. Save it again from Excel or Word, or as a PDF or CSV. Nothing was added.',
  notUtf8: 'This CSV file is not saved as UTF-8, so some letters would be wrong. Save it again as “CSV UTF-8”. Nothing was added.', csvFormula: 'A cell of this CSV file begins with =, +, - or @, which a spreadsheet would run as a formula. Write the results only, or add an Excel file. Nothing was added.',
  unreadInside: 'A part of this file cannot be read through (it is locked with a password, or packed in an unusual way), so nobody can say what is in it. Save it again without a password, or print it to a new PDF. Nothing was added.',
  runsCode: 'This file holds something that can act by itself: a macro, a script, another file inside it or a link to another workbook. Learners get none of these. Save it without them. Nothing was added.',
  notStored: 'Our store did not take the file. Nothing was added. Try again.', notReached: 'The file was stored, but nobody can open it yet, so nothing was added. Try again in a few minutes.', gone: 'That file is not there any more. Reload the page.',
} as const
export const FILES_PUBLIC = { title: 'Files for this course', jump: (n: number) => `${n} ${n === 1 ? 'file' : 'files'} to download`, here: 'Files for this lesson', used: (lesson: string) => `Used in the lesson “${lesson}”` } as const
