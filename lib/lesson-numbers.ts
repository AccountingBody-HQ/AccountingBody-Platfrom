// The number of a lesson through the whole course (PA5): the top of a lesson says "5 of 12", so the menus and the course page
// count through as well. They began again at 1 in every chapter.
export const lessonsBefore = (chapters: readonly { lessons?: readonly unknown[] | null }[], chapter: number): number =>
  chapters.slice(0, chapter).reduce((n, c) => n + (c.lessons?.length ?? 0), 0)

/** "Chapter 1", "Chapters 1 to 3" */
export const chaptersWords = (n: number): string => (n === 1 ? 'Chapter 1' : `Chapters 1 to ${n}`)
