// From an employer's brief to the people who do that work (PA5). The words that name the work are taken from the title of the role;
// what says only how senior or how long it is, is left out. A person looks at the list and decides: nothing is ranked or sent.
const NO_WORK = new Set(['senior', 'junior', 'lead', 'head', 'chief', 'principal', 'deputy', 'assistant', 'associate', 'interim', 'temporary', 'permanent', 'contract', 'part', 'full', 'time', 'remote', 'hybrid', 'officer', 'manager', 'director', 'executive', 'specialist', 'consultant', 'group', 'team', 'with', 'from', 'and', 'the', 'for', 'role', 'position', 'qualified', 'newly', 'experienced', 'graduate', 'trainee'])
/** At most four words that name the work ("Senior Tax Accountant" gives tax and accountant); the title's own words when nothing else is left. */
export function roleWords(title: string | null | undefined): string[] {
  const all = Array.from(new Set((title ?? '').toLowerCase().match(/[a-z]{3,}/g) ?? [])), work = all.filter(w => !NO_WORK.has(w))
  return (work.length > 0 ? work : all).slice(0, 4)
}
/** The same for what stands in the address: letters only, so that no word can change the question put to the database. */
export const wordsOfAddress = (raw: string | null | undefined): string[] => Array.from(new Set((raw ?? '').toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 3))).slice(0, 4)
export const roleQuestion = (words: readonly string[]): string => words.flatMap(w => [`professional_role.ilike.%${w}%`, `qualification.ilike.%${w}%`]).join(',')
