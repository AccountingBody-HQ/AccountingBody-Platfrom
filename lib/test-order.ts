// The order of a course's test (PG2; the owner's rule D635: questions are always shuffled): the questions stand in another order at
// each try, and so do the options of each, but for a scenario's, which keep theirs (CLAUDE.md, section 5). A test keeps ALL its questions: each outcome has its own, so none is left out by chance.
// Pure; nothing is kept on the device.
export interface Orderable { type?: string; options?: string[]; correctIndex?: number | null }
/** An option that speaks of the others by their place, or of all of them, keeps the order it was written in. */
const TIED = /\b(?:above|below|both|all of|none of|neither|options? [a-d])\b|^[a-d] (?:and|or) [a-d]\b/i

export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}
export function orderedAnew<T extends Orderable>(questions: readonly T[], random: () => number = Math.random): T[] {
  return shuffled(questions, random).map(q => {
    const options = q.options ?? [], right = q.correctIndex
    if (options.length < 2 || typeof right !== 'number' || right < 0 || q.type === 'scenario' || options.some(o => TIED.test(o))) return q
    const places = shuffled(options.map((_, i) => i), random)
    return { ...q, options: places.map(i => options[i]), correctIndex: places.indexOf(right) }
  })
}
