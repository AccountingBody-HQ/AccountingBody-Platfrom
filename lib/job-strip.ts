// lib/job-strip.ts — a person's contact details come off an employer's job post; the post itself stays (SM1).
//
// Used by the Personal data tool (a person asked to be erased) and by the daily clean-up (the employers' keeping
// period, D1325). A post can name two people: who posted it, and who takes the applications. Only the one asked for
// is taken off. What is done to a post:
// - the poster: the address becomes a no-reply placeholder of ours that no e-mail of ours is ever sent to, the name
//   "[removed]", the phone and the key of the manage page empty (the manage link stops working);
// - the one who takes the applications: the address is emptied;
// - the same address, phone number and full name are taken out of the post's own words and of our notes on it;
// - a post that is still open or waiting is closed in the same write: nobody would answer it.
// A name that stands in the words in another form cannot be found by a machine: the screen asks the team to read them.
// Never logs an address, a name or a row.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ERASED_EMAIL, ERASED_NAME } from './erased-person'
import { errorCode } from './recycle-bin'

type Row = Record<string, unknown>

const OVER = ['closed', 'expired', 'rejected']
const WORDS = ['description', 'excerpt', 'ai_excerpt', 'admin_notes', 'rejection_reason'] as const
export const STRIP_COLUMNS = `id, status, employer_email, employer_name, employer_phone, application_email, ${WORDS.join(', ')}`

/** A part of the name field that is a desk, a firm or a role and nobody's own ("HR Team", "Finance Director", "Example Accounting Ltd"): it stays in the words. */
const NO_PERSON = /\b(?:team|manager|hr|resources|recruit\w*|hiring|careers|department|dept|office|desk|admin\w*|account(?:s|ing)|ltd|limited|llp|plc|inc|gmbh|group|company|partners|associates|services|consult(?:ing|ants?|ancy)|director|controller|accountants?|bookkeep(?:er|ing)|auditors?|analyst|assistant|officer|executive|president|founder|owner|partner|head|chief|lead|senior|junior|principal|secretary|coordinator|supervisor|specialist|treasurer|advis[eo]rs?|acquisition|finance|financial|practice|tax|payroll|managing|operations)\b|&\s*co\b/iu
const TITLE = /(?<![\p{L}\p{N}])(?:mr|mrs|ms|miss|mx|dr|prof(?:essor)?|ato|w\/ro|w\/rt|w\/o|w\/t|weyzero|weizero|woizero|weyzerit|woizerit)\.?\s+/giu
const FULL = /\p{L}\S*\s+\S*\p{L}/u
/** The people's names that a name field holds: "Dr Jane Smith, HR Manager" holds "Jane Smith" (PD1). A name of one word is none: it may be any word.
 * FR1: two people joined by "and", "&", "/" or ";" are two names. Behind a comma, a dash, a bracket or a bar only the FIRST name counts: what follows
 * a person there is a role or a place ("Jane Smith, Addis Ababa"), and a place must stay in the words. "Smith, Jane" is one person, written both ways. */
export function namesIn(field: string): string[] {
  const plain = field.replace(TITLE, '').trim(), turned = /^(\p{L}[\p{L}'\u2019-]+),\s*(\p{L}[\p{L}'\u2019-]+)(?:\s*[,(|:]\s*(.*)|\s+[-\u2013\u2014]\s+(.*))?$/u.exec(plain)
  // FR2, FR3: a turned name may have its role or its place behind it ("Smith, Jane, HR Manager"). When a FULL name stands behind it
  // ("Example, Nairobi, Jane Smith"), the first two words were a firm and a place: the old rule finds the person.
  const rest = (turned?.[3] ?? turned?.[4] ?? '').split(/\s*[;/,()|:]\s*|\s+and\s+|\s+&\s+(?!co\b)|\s+[-\u2013\u2014]\s+|\s+at\s+/iu).map(part => part.trim()).filter(part => FULL.test(part) && !NO_PERSON.test(part))
  if (turned && !NO_PERSON.test(`${turned[1]} ${turned[2]}`)) return [`${turned[2]} ${turned[1]}`, `${turned[1]}, ${turned[2]}`, ...rest]
  return plain.split(/\s*[;/]\s*|\s+and\s+|\s+&\s+(?!co\b)/iu).flatMap(side => side.split(/\s*[,()|:]\s*|\s+[-\u2013\u2014]\s+|\s+at\s+/iu).map(part => part.trim()).filter(part => FULL.test(part) && !NO_PERSON.test(part)).slice(0, 1))
}
/** Does what follows an address make it a longer one (".au" or ".AU" behind ".com")? A new sentence that begins right behind the full stop does not,
 * and neither does a small word of two letters ("….or ring us"). */
const GOES_ON = /^\.(?!(?:am|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we)(?![a-z]))(?:[a-z]{2}|[A-Z]{2}|com|org|net|gov|edu|info)(?![\p{L}\p{N}])/u
const exact = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const written = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** The words without these details: an address or number as it is written, a name only when it is a full one. */
export function wordsWithout(text: string, details: { emails: string[]; phone?: string; name?: string }): string {
  let out = text
  for (const email of details.emails) if (email.includes('@')) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}%+]|[\\p{L}\\p{N}][._-])${exact(email)}(?![\\p{L}\\p{N}]|-[\\p{L}\\p{N}])`, 'giu'), (found, at: number, whole: string) => (GOES_ON.test(whole.slice(at + found.length)) ? found : ERASED_NAME))
  const phone = details.phone ?? ''
  if (phone.replace(/\D/g, '').length >= 6) out = out.replace(new RegExp(`(?<![\\p{N}+])${exact(phone)}(?!\\p{N})`, 'gu'), ERASED_NAME)
  for (const name of namesIn(details.name ?? '')) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.split(/\s+/).map(exact).join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu'), ERASED_NAME)
  return out
}

/** DS1: the same words with ANY address, number and named person taken out, for a reader who needs none of them (the adviser's desk).
 * A general rule, unlike the one above, and it takes out too much rather than too little: a sum of money stands in the post's own pay fields.
 * What a machine cannot see: a name without a title, a verb or a role beside it. */
const ANY_EMAIL = /[\p{L}\p{N}._%+'-]+\s?(?:@|\(at\)|\[at\]|\{at\})\s?[\p{L}\p{N}-]+(?:(?:\.|\s?(?:\(dot\)|\[dot\]|\{dot\})\s?)[\p{L}\p{N}-]+)+/giu
const SPOKEN_EMAIL = /[\p{L}\p{N}._%+-]+ at [\p{L}\p{N}-]+(?: dot [\p{L}\p{N}-]+)+/giu
const ANY_NUMBER = /(?<![\p{L}\p{N}])(?:\+|\(\s?\+?)?\d(?:[\s().\/\u00a0\u2010-\u2015-]{0,3}\d){7,}(?!\p{N})/gu
/** A short number is one to ring when the words say so. */
const SHORT_NUMBER = /\b((?:tel(?:ephone)?|phone|mobile|cell|call|ring|whats\s?app|text|sms|fax)(?: us)?(?: on| at| no| number)?\s?[.:]{0,2}\s*)[+(]?\d[\d\s().\/-]{3,}\d/giu
/** Two sums or two years with a dash between them, or a day in figures: no number to ring. */
const NO_CALL = /^(?:\d{4,6}\s?[-\u2010-\u2015]\s?\d{4,6}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2})$/u
const PROFILE = /(?<![\p{L}\p{N}.-])(?:https?:\/\/)?(?:www\.)?(?:[a-z]{1,3}\.)?(?:linkedin\.com\/in|facebook\.com|instagram\.com|x\.com|twitter\.com|t\.me|wa\.me|telegram\.me)\/[^\s<>()]+/giu
const WORD = "\\p{Lu}[\\p{L}'\\u2019-]+", CALLED = `${WORD}(?:[ \\t]+(?:\\p{Lu}\\.[ \\t]+)?${WORD}){0,3}`
const TITLED = new RegExp(`(?<![\\p{L}\\p{N}])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof(?:essor)?|Ato|W/ro|W/rt|W/o|W/t|Weyzero|Weizero|Woizero|Weyzerit|Woizerit)\\.?[ \\t]+${CALLED}`, 'gu')
const BESIDE = new RegExp(`(?<![\\p{L}\\p{N}])((?:[Cc]ontact|[Ee]-?mail|[Cc]all|[Rr]ing|[Aa]sk for|[Ss]peak (?:to|with)|[Tt]alk to|[Ww]rite to|[Rr]eport(?:s|ing)?(?: directly)? to|[Aa]ttention(?: of)?|FAO|[Aa]ttn|[Nn]ame|[Pp]erson|[Mm]anager|[Dd]irector|[Pp]artner|[Rr]ecruiter|[Rr]egards|[Ss]incerely)[ \\t]*[:,.-]?\\s+)(${CALLED})`, 'gu')
/** Every word of a name field that may be a person's own: also when name and role are written in one breath ("Jane Smith HR Manager", DS2). */
export const ownWords = (field: string): string[] => [...new Set(field.replace(TITLE, '').split(/[^\p{L}'\u2019-]+/u).filter(w => w.length >= (/^[\p{Script=Latin}'\u2019-]+$/u.test(w) ? 3 : 2) && !NO_PERSON.test(w) && !/^(?:the|and|for|from|with|our|your|this|that|via|please|dear|all|new|not|who|any|human|general|regional|global|group|lead)$/i.test(w)))]
/** Places of two or three words that stand behind a role in many posts ("Finance Manager Addis Ababa"). Any other place goes with the names: too much rather than too little. */
const PLACE = /^(?:Addis Ababa|Dire Dawa|Bahir Dar|New (?:York|Jersey|Delhi|Zealand)|(?:Los|San) [A-Z][a-z]+|Hong Kong|Cape Town|Abu Dhabi|Kuala Lumpur|Tel Aviv|Milton Keynes|Greater (?:London|Manchester)|(?:Central|North|South|East|West) London|South Africa|Saudi Arabia|United (?:Kingdom|States|Arab Emirates)|Northern Ireland|East Africa|Sri Lanka)$/
/** Capital words without the people among them: two or more in a row that are no role are a name, before a role or behind it ("Jane Smith Finance Manager", DS2; "HR Manager Jane Smith", MA1). */
const rolesOnly = (words: string): string => {
  // The spaces between the words are kept as they were: the desk takes a changed text for one that held a person (CA1).
  const parts = words.split(/(\s+)/); let out = '', run: string[] = []
  const end = () => { const names = run.filter(p => p.trim() !== ''), all = run.join(''); out += names.length > 1 && !PLACE.test(names.join(' ')) ? all.slice(0, all.length - all.trimStart().length) + ERASED_NAME + all.slice(all.trimEnd().length) : all; run = [] }
  for (const p of parts) if (p.trim() !== '' && NO_PERSON.test(p)) { end(); out += p } else run.push(p)
  end(); return out
}
/** The address of a person's own page on a network. */
export const isProfile = (address: string): boolean => new RegExp(PROFILE.source, 'iu').test(address)
export function withoutPeople(text: string, poster: { name?: string | null; email?: string | null; phone?: string | null } = {}): string {
  let out = wordsWithout(text, { emails: [written(poster.email)], phone: written(poster.phone), name: written(poster.name) })
  // The poster's single names too: here a word too many taken out does no harm.
  for (const word of ownWords(written(poster.name))) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${exact(word)}(?![\\p{L}\\p{N}])`, 'giu'), ERASED_NAME)
  return out.replace(ANY_EMAIL, ERASED_NAME).replace(SPOKEN_EMAIL, ERASED_NAME).replace(PROFILE, ERASED_NAME)
    .replace(SHORT_NUMBER, (_, before: string) => `${before}${ERASED_NAME}`).replace(ANY_NUMBER, found => (NO_CALL.test(found) ? found : ERASED_NAME)).replace(TITLED, ERASED_NAME)
    .replace(BESIDE, (_, before: string, name: string) => `${before}${rolesOnly(name)}`)
}

/** Whether a post is over: nobody waits for its answer any more. */
export const isOver = (status: unknown): boolean => OVER.includes(String(status))

/** What is written to the post. `who` says which of its two people goes. */
export function strippedFields(row: Row, who: { poster: boolean; taker: boolean }, at: Date): Row {
  const emails = [who.poster ? written(row.employer_email) : '', who.taker ? written(row.application_email) : '']
  const details = { emails, ...(who.poster ? { phone: written(row.employer_phone), name: written(row.employer_name) } : {}) }
  const out: Row = {}
  if (who.poster) Object.assign(out, { employer_email: ERASED_EMAIL, employer_name: ERASED_NAME, employer_phone: null, manage_token: null })
  if (who.taker) out.application_email = null
  for (const column of WORDS) {
    const text = row[column]
    if (typeof text !== 'string') continue
    const clean = wordsWithout(text, details)
    if (clean !== text) out[column] = clean
  }
  if (!isOver(row.status)) Object.assign(out, { status: 'closed', closed_at: at.toISOString() })
  return out
}

/** One write for one post. It is refused when the post's state changed since it was read. */
export async function stripPost(supabase: SupabaseClient, row: Row, who: { poster: boolean; taker: boolean }, at: Date): Promise<{ ok: true } | { ok: false; code: string }> {
  try {
    const { data, error } = await supabase.from('jobs').update(strippedFields(row, who, at)).eq('id', String(row.id)).eq('source', 'employer').eq('status', String(row.status)).select('id')
    if (error) return { ok: false, code: errorCode(error) }
    return (data ?? []).length === 1 ? { ok: true } : { ok: false, code: 'count_mismatch' }
  } catch (error) {
    return { ok: false, code: errorCode(error) }
  }
}
