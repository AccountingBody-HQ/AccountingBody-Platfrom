// The gate's extra checks of a news item (release D1a): facts rest on official sources, opinion stands in one place and
// says so, no word of investment advice, no accusation without the official source that made it, persons with their public
// roles, absolute dates, short true quotations. The sections, their blocks and word ranges are checked like a note's by the
// gate itself. What a rule cannot know is flagged for the person who signs. Called by runGate; never throws.
import { LESSON_LIMITS } from './blueprints/course-lesson'
import { NEWS_BLOCKS, NEWS_LIMITS } from './blueprints/news'
import { blocksToText, isRecord, validateBlocks } from './blocks'
import { designKey } from './design-gate'
import { amountsOf, citedSources, copiedShare, copiesRun, lookAlikeCitations, markAsWordMessage, marksAsWords } from './lesson-gate'
import type { Block, CheckId, CompiledPrompt, Severity } from './types'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

const FIELDS = ['personsNamed', 'sourcesCited', 'sections']
const AT = 'news.sections'
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** What is invested in. A company's own purchase of its shares is a fact and is only flagged; advice is refused. */
const STRICT = '(?:shares?|stocks?|bonds?|gilts?|coins?|tokens?|crypto(?:currency|currencies)?|bitcoin|securities|equities)'
const ASSET = `(?:${STRICT}|funds?|options|futures)`
const ADVICE: readonly RegExp[] = [
  // A duty ("must hold a meeting") is no advice: these words count only beside an investment, or in the voice of an adviser.
  new RegExp(`\\b(?:should|must|ought to|you can|worth)\\s+(?:to\\s+)?(?:buy(?:ing)?|sell(?:ing)?|hold(?:ing)?|avoid(?:ing)?|short(?:ing)?|accumulat(?:e|ing)|invest(?:ing)?)\\b[^.!?]{0,60}?\\b(?:${STRICT}|in the (?:group|company|business|retailer|bank))\\b`, 'i'),
  new RegExp(`\\b(?:may want to|might want to|could consider|now is the time to|time to|a good moment to|we would|we recommend)\\s+(?:(?:buy(?:ing)?|sell(?:ing)?|invest(?:ing)?)\\b[^.!?]{0,60}|(?:hold(?:ing)?|avoid(?:ing)?|short(?:ing)?|accumulat(?:e|ing))\\b[^.!?]{0,60}?\\b${STRICT}\\b)`, 'i'),
  /\b(?:undervalued|overvalued|under-valued|over-valued|share to (?:own|buy|hold|avoid)|stock to (?:own|buy|hold|avoid)|underpriced|overpriced|price targets?|target price|buying opportunity|strong buy|good buy|safe bet|safe investment|good investment|great investment|must-have)\b/i,
  new RegExp(`\\b${ASSET}\\b[^.!?]{0,25}\\b(?:is|are|look|looks|seem|seems)\\s+(?:\\w+\\s+)?(?:cheap|expensive|a bargain|attractive)\\b`, 'i'),
  new RegExp(`\\b${ASSET}\\b[^.!?]{0,25}\\boffers?\\s+(?:\\w+\\s+){0,2}value\\b`, 'i'),
  /\b(?:investors|shareholders|readers|savers|holders)\s+(?:should|ought to|would do well to|would be wise to)\b(?!\s+(?:receive|get|hear|return\s+(?:the|their|a|any|all|completed|signed)|register|submit|send|vote by|be (?:paid|sent|told|given))\b)/i,
  /\b(?:investors|shareholders|savers|holders)\s+(?:will|can expect to)\s+be\s+(?:\w+\s+)?rewarded\b/i,
  new RegExp(`\\b(?:prices?|${STRICT})\\b[^.!?]{0,30}\\b(?:has|have)\\s+(?:further|more|some way|room)\\s+to\\s+(?:rise|fall|run|go|grow|climb|drop)\\b`, 'i'),
  /\b(?:anyone|anybody|everyone|those|people|investors|shareholders|holders)\s+who\s+(?:buys?|sells?|holds?|waits?|invests?)\b[^.!?]{0,40}\bwill\s+(?:regret|profit|be sorry|be glad|be rewarded|do well|miss out|lose out)\b/i,
  // The question that asks for it: "Should you buy the shares now?"
  new RegExp(`\\bshould\\s+(?:you|we|i|one|anyone|anybody|investors|shareholders|savers)\\s+(?:\\w+\\s+)?(?:buy|sell|hold|avoid|invest)\\b[^.!?]{0,60}?(?:\\b(?:${STRICT}|in|into)\\b|\\?)`, 'i'),
  // A plain command.
  new RegExp(`^\\W*(?:buy|sell|hold|avoid|dump|snap up)\\s+(?:\\w+\\s+){0,3}${ASSET}\\b`, 'i'),
]
/** A duty or a value that is the company's own and advises nobody: "the company must sell its shares in the subsidiary", "the inventory was overvalued by £4.2 million". The first is still shown as a trade. */
const OWN_DUTY = /\b(?:company|group|bank|retailer|parent|seller|owner|board|plc|fund|trust|subsidiary|trustees?|employees|directors|executives|managers|staff|liquidators?|administrators?)\s+must\s+(?:sell|buy|hold)\s+(?:its|the|their|these|those)\b/i
const INVESTMENT = new RegExp(`\\b${STRICT}\\b`, 'i')
const VALUED = /\b(?:over|under)-?valued\b/i
const BOOKED = /\b(?:inventory|inventories|goods|assets?|property|properties|goodwill|buildings?|land|plant|equipment|receivables|liabilit(?:y|ies)|provisions?|contracts?)\b(?!(?:\s+and\s+\w+)?\s+(?:group|company|companies|managers?|developers?|business(?:es)?|firms?|sector|trusts?|funds?|market|makers?|stocks?)\b)[^.!?;]{0,60}\b(?:over|under)-?valued\b/i
/** Shown, not refused: a trade reported, a duty of shareholders, an investment that may be a van. */
const TRADE = new RegExp(`\\b(?:(?:buy|buying|sell|selling|hold|holding)\\s+(?:\\w+\\s+){0,2}${ASSET}|(?:investors|shareholders|savers|holders)\\s+must|(?:should|must|ought to|you can|worth)\\s+(?:to\\s+)?(?:buy|sell|invest)(?:ing)?)\\b`, 'i')
const WRONG = /\b(?:fraud(?:s|ulent(?:ly)?|sters?)?|misled|mislead(?:s|ing)?|deceiv(?:e|es|ed|ing)|deception|lied|lying to|crimes?|criminal(?:s|ly)?|illegal(?:ly)?|unlawful(?:ly)?|cook(?:ed|ing) the books|falsif(?:y|ied|ies|ication)|bribe(?:s|d|ry)?|corrupt(?:ion)?|embezzle(?:d|ment)?|launder(?:ed|ing)|theft|stole|stolen|cheat(?:ed|ing)?|scams?|sham|misconduct|cover-?up|breach(?:ed|es)?|violat(?:ed|es|ions?)|guilty|convicted|manipulat(?:ed|ion|ing)|dishonest(?:y|ly)?|negligen(?:t|ce)|pocketed|siphon(?:ed|ing)|swindled|duped|rigged|rigging|faked|fabricat(?:ed|ion|ing)|hid|hiding|hidden from|hides?(?=\s+(?:(?:the|its|their|his|her|these|those|any|all)\s+)?(?:\w+\s+)?(?:loss(?:es)?|debts?|truth|figures?|records?|payments?|loans?|transactions?|invoices?|evidence|money|shortfalls?)\b)|lies?\s+to(?=\s+(?:the|its|their|his|her|investors|banks?|lenders|shareholders|customers|auditors))|steals?|stealing|falsif(?:ies|ying)|fabricates?|embezzl(?:es?|ing)|launders?|swindles?|deceptive|invent(?:ed|ing)\s+(?:(?:the|its|their|his|her|false)\s+)?(?:\w+\s+){0,2}(?:figures?|numbers?|sales|invoices?|customers?|suppliers?|orders|records?|profits?|revenues?|contracts?|stock)|inflat(?:ed|ing)\s+(?!by\b)(?:(?:the|its|their|his|her)\s+)?(?:\w+\s+)?(?:figures?|numbers?|sales|profits?|revenues?|earnings|results?|assets?|stock|accounts)|dress(?:ed|ing)\s+up\s+(?:the|its|their)\s+(?:\w+\s+)?(?:figures?|numbers?|sales|profits?|revenues?|results?|accounts|books)|made\s+up\s+(?:(?:the|its|their)\s+)?(?:figures?|numbers?|sales|orders|invoices?|customers?|suppliers?|records?|contracts?)|conceal(?:s|ed|ing|ment)?|forger(?:y|ies)|forged(?!\s+(?:an?|links?|ties|ahead|steel|metal|parts)\b))\b/gi
/** The name of an office, an agency or an Act accuses nobody ("the Serious Fraud Office", "the Bribery Act 2010"). */
const WRONG_NAME = /\b(?:[A-Z][a-z]+\s+){0,3}(?:Fraud|Crimes?|Criminal|Bribery|Corruption|Theft|Misconduct)(?:\s+(?:[A-Z][a-z]+|and|of|for|the))*\s+(?:Act|Office|Agency|Bureau|Court|Commission|Unit|Service|Authority|Code|Centre|Team|Appeal)\b/g
/** A word for wrongdoing said of nobody: a control against it, the risk of it, the offence as the law has it. */
const GENERAL_BEFORE = /\b(?:against|prevent(?:s|ing|ion of)?|detect(?:s|ing|ion of)?|risks? of|deter(?:s|ring)?|combat(?:s|ing)?|fight(?:s|ing)?|(?:new|higher|tougher|heavier|maximum)\s+penalt(?:y|ies)\s+for|(?:rules?|guidance)\s+(?:on|about))\s+(?:\w+\s+){0,2}$/i
/** What somebody suffered: "lost £2 million to theft", "losses from card scams", "victims of fraud", "a data breach". Not "lost its licence because of fraud". */
const SUFFERED = /\b(?:(?:lost|losing|loss(?:es)?|cost(?:s|ing)?)\b(?:[^.!?;,]|[.,](?=[0-9])){0,40}\b(?:to|from)|victims?\s+of)\s+((?:\w+\s+){0,2})$/i
/** What the economy did, not what is said to be a company's own ("the group's easy money"): "low rates inflated asset prices", "the weak pound inflated overseas sales". */
const ECONOMY = /(?<!(?:['’]s|\b(?:its|their|his|her))\s)\b(?:(?:interest\s+)?rates|(?:cheap|easy)\s+money|demand|easing|liquidity|(?:weak(?:er)?|strong(?:er)?|falling|rising)\s+(?:pound|dollar|euro))\s+(?:(?:has|have|had)\s+)?$/i
/** What fraud costs its victims, as a headline says it: "the cost of fraud to retailers". */
const COST_OF = /\b(?:costs?|bill)\s+of\s+(?:(?:card|retail|online|payment|cheque|invoice)\s+)?$/i
/** Words that make it somebody's own doing: "losses from its own misconduct", "victims of Harrow Lane fraud". */
const OWN_DOING = /\b(?:its|their|his|her|own)\b/i, NAMED = new RegExp('(?:^|\\s)\\p{Lu}\\p{Ll}', 'u')
const suffered = (before: string, word: string): boolean => {
  if (/\bdata\s+$/i.test(before) && /^(?:breach(?:es)?|theft)$/i.test(word)) return true
  if (/^inflat/i.test(word)) return ECONOMY.test(before)
  if (COST_OF.test(before) && /^(?:fraud|theft|scams?|crimes?)$/i.test(word)) return true
  const m = SUFFERED.exec(before)
  // "over £2 billion" is an amount, "lost its case over claims" a reason.
  return m !== null && !OWN_DOING.test(m[1]) && !NAMED.test(m[1]) && !/\b(?:because|due|after|for|by|over(?!\s+(?:[£$€]\s?)?[0-9]))\b/i.test(m[0])
}
const GENERAL_AFTER = /^criminal offences?\s+(?:to|for|under|if|when)\b/i
const KNEW = /\bknew\s+(?:that|of|about)\b/i
/** A word of the accounts that is a mistake as often as a wrong: shown to the person who signs, never refused by itself. */
const MISSTATED = /\bmisstat(?:ed|es|ing|ements?)\b/i
/** What stands before a word for wrongdoing that is denied: "had not breached", "found no fraud", "denied that it misled". A comma or a stop between the two ends its reach. */
const DENIED = /\b(?:not(?!\s+only)|never|no|neither|nor|without|den(?:y|ies|ied|ying)|cleared\s+of|rather\s+than)\s+((?:[\w']+\s+){0,4})$/i
/** "It is not disputed that the group misled the market" denies nothing. */
const denied = (before: string): boolean => { const m = DENIED.exec(before); return m !== null && !/\b(?:disput|den(?:y|ied)|doubt|contest|question|secret)/i.test(m[1]) }
const RELATIVE = /\b(?:yesterday|tomorrow|tonight|(?:this|last|next)\s+(?:week|month|night|morning|evening|afternoon|quarter|weekend|spring|summer|autumn|winter|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?!\s+(?:of|after|following)\b)|the other (?:day|week|month)|(?:a|two|three|several|few)\s+(?:days|weeks|months)\s+ago|in recent (?:days|weeks|months)|in\s+(?:an?|\w+)\s+(?:days?|weeks?|months?)['\u2019]?s?\s+time)\b/i
/** A weekday that no date follows ("on Thursday"); a named day such as Black Friday is no date. */
const WEEKDAY = /(?<!\b(?:Black|Cyber|Good|Easter|[Ee]very|[Ee]ach)\s)\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b(?!,?\s+\(?[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Z][a-z]+|\s+(?:trading|opening|working|deliver(?:y|ies))\b)/
/** The days of a working week ("from Monday to Friday"): mostly a habit, now and then one certain week. */
const WEEK = /\b(?:Monday|Tuesday|Sunday)\s+(?:to|until|through)\s+(?:Friday|Saturday|Sunday)\b/g
const DATED = new RegExp(`\\b[0-9]{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS.join('|')})\\b`)
const LOOSE = /\b(?:today|recently|(?:has|have|had) just|(?:Mon|Tues|Sun)day (?:to|until|through) (?:Fri|Satur|Sun)day|currently|(?:this|last|next) year|so far this|in (?:a|two|three|four|five|six|seven|eight|nine|ten|[0-9]+) (?:days|weeks|months))\b/i
const OPINION = /\b(?:we (?:think|believe|expect|read|suspect|see)|in our (?:view|opinion)|our (?:view|reading|opinion)|arguably|(?:good|bad|excellent|poor|terrible) news)\b/i
const QUOTED = /[\u201c"]([^\u201c\u201d"]{2,1200})[\u201d"]/g
/** Two or three capitalised words, in any Latin letters, then a word that only a person does. */
const SPEAKER = new RegExp("(?<![\\p{L}])(\\p{Lu}\\p{Ll}+(?:[ -]\\p{Lu}[\\p{L}'\u2019]+){1,2}),?\\s+(?:who\\s+)?(?:said|told|added|resigned|stepped down|retired|joined|warned|argued|wrote|quit|(?:was|has been) (?:dismissed|sacked|suspended|appointed|arrested)|left(?=\\s+(?:after|before|when|in|on|the|his|her)\\b))(?![\\p{L}])", 'gu')
/** What is nobody's business, said of a named person: health and family life stay out, also when a source gives them. */
const PRIVATE = /\b(?:sick leave|ill(?:ness)?|ill[- ]health|poor health|(?:health|medical) (?:reasons|grounds|problems)|(?:family|personal) reasons|time with (?:his|her|their) (?:family|children|wife|husband|partner)|cancer(?!\s+(?:charity|research|care|drugs?|treatments?|centres?|trust|support))|surgery|stroke(?!\s+of\b)|heart (?:attack|condition|disease|failure)|dementia|(?:nervous|mental) breakdown|mental health|alcoholi(?:c|sm)|suicide|(?<!\bgreat )depression|pregnan(?:t|cy)|maternity(?!\s+(?:pay|benefits?|rights?|policy|rules?|allowance))|divorced?|bereave(?:d|ment)|rehab(?:ilitation)?)\b/i
const SOMEBODY = new RegExp('\\p{Lu}\\p{Ll}+ \\p{Lu}\\p{Ll}+|\\b(?:[Ss]he|[Hh]e|[Hh]er|[Hh]is)\\b', 'u')
/** "chief executive officer" and "chief executive" are one role. */
const roleKey = (text: string): string => designKey(text).replace(/\bchief (\w+) officer\b/g, 'chief $1')
/** What makes a name in front of "said" a body and not a person. */
const BODY = /\b(?:Stores|Group|Holdings?|Company|Limited|Bank|Council|Office|Board|Authority|Agency|Court|Treasury|Commission|Committee|Association|Institute|Union|Partners|Services|Foundation|Trust|Ministry|Department|Exchange|Society|Parliament|Government)$/
const HONORIFIC = /^(?:Mr|Mrs|Ms|Miss|Dr|Sir|Lord|Lady|Dame|Professor)\s+/
/** Words in front of a quotation that may turn it round when they are left out. */
const TURNED = /\b(?:not|no|never|cannot|wrong|false|untrue|incorrect|den(?:y|ies|ied)|unless|if|whether|doubt(?:s|ed|ful)?)\b/
/** Single curly marks round words; an apostrophe inside a word is none. */
const SINGLE = /(?<![A-Za-z0-9])\u2018([^\u2018\u2019]{2,400})\u2019(?![A-Za-z])/g
/** What a full stop ends no sentence after, unless the next word plainly begins one. */
const UNFINISHED = /(?:\b(?:No|Nos|Mr|Mrs|Ms|Dr|St|vs|Art|Sec|para|approx)|(?:^|[\s(.])[A-Z])\.$/
const BEGINS = /^(?:The|An?|It|Its|In|On|At|This|That|These|Those|They|Their|There|We|Our|He|She|But|For|As|If|When|While|No|Not|One|Every|What)\b/
const CITE = /\[(s[0-9]+)\]/g

export function sentencesOf(text: string): string[] {
  // A citation belongs to the sentence it follows: "… fell by 4%. [s1]" is read as one sentence.
  const lines = text.replace(/([.!?]["\u201d]?)\s*((?:\[s[0-9]+\])+)/g, '$2$1').split(/\n+/)
  return lines.flatMap(line => line.split(/(?<=[.!?]["\u201d]?)\s+(?=[A-Z0-9"\u201c\u00a3$\u20ac])/).reduce<string[]>((all, piece) => {
    // "John A. Smith", "No. 4" and "Ms. Holt" are one sentence.
    const last = all.length - 1
    if (last >= 0 && UNFINISHED.test(all[last]) && !BEGINS.test(piece)) all[last] += ` ${piece}`
    else all.push(piece)
    return all
  }, [])).map(s => s.trim()).filter(Boolean)
}
/** Whether a text gives a day, alone or among others: "3 December 2026", "3 and 4 December 2026", "1 to 3 December 2026". */
function givesDay(text: string, iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number), th = '(?:st|nd|rd|th)?', and = '\\s*(?:,|and|to|\\u2013|-)\\s*'
  return new RegExp(`(?<![0-9])${d}${th}(?:${and}[0-9]{1,2}${th})*\\s+${MONTHS[m - 1]}\\s+${y}(?![0-9])`).test(text)
}
/** "Thursday 3 December 2026", with the day of the week that this date really had. */
const NAMED_DAY = new RegExp(`\\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\\s+\\(?([0-9]{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join('|')})\\s+([0-9]{4})\\b`, 'g')
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** The day of the week of a date (month 1 to 12), by arithmetic: the engine has no clock. */
function weekdayOf(year: number, month: number, day: number): string {
  const y = month < 3 ? year - 1 : year
  return DAYS[(y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4][month - 1] + day) % 7]
}
const DAY_FIRST = new RegExp(`(?<![0-9])((?:[0-9]{1,2}(?:st|nd|rd|th)?\\s*(?:,|and|to|\\u2013|-)\\s*)*[0-9]{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join('|')})\\b`, 'gi')
const MONTH_FIRST = new RegExp(`\\b(${MONTHS.join('|')})\\s+([0-9]{1,2})(?![0-9])`, 'gi')
/** The days of the year a text names, as "MM-DD", in the forms a source may write them: "3 December", "3 and 4 December", "December 3", "2026-12-03", "03/12/2026". */
export function daysOf(text: string): string[] {
  const key = (m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? [`${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`] : [])
  const month = (name: string) => MONTHS.findIndex(x => x.toLowerCase() === name.toLowerCase()) + 1
  return [
    ...Array.from(text.matchAll(DAY_FIRST)).flatMap(m => (m[1].match(/[0-9]+/g) ?? []).flatMap(d => key(month(m[2]), Number(d)))),
    ...Array.from(text.matchAll(MONTH_FIRST)).flatMap(m => key(month(m[1]), Number(m[2]))),
    ...Array.from(text.matchAll(/\b[0-9]{4}-([0-9]{2})-([0-9]{2})\b/g)).flatMap(m => key(Number(m[1]), Number(m[2]))),
    ...Array.from(text.matchAll(/\b([0-9]{1,2})[/.]([0-9]{1,2})[/.][0-9]{2,4}\b/g)).flatMap(m => key(Number(m[2]), Number(m[1]))),
  ]
}
/** Whether a text holds a quotation in whole words; what was left out ("…") parts it, and the parts stand in their order. */
function holds(text: string, quotation: string): boolean {
  const all = ` ${designKey(text)} `
  let from = 0
  for (const part of quotation.replace(CITE, ' ').split(/\u2026|\.{3}|\[[^\]]{1,40}\]/).map(p => designKey(p)).filter(Boolean)) {
    const at = all.indexOf(` ${part} `, from)
    if (at < 0) return false
    from = at + part.length + 1
  }
  return true
}
/** "Investors should read the cash flow statement first" advises nobody to trade. */
const HARMLESS_DUTY = /\b(investors|shareholders|readers|savers|holders)\s+(?:should|ought to)\s+((?:\w+ly\s+|first\s+|also\s+)?(?:read|check|compare|understand|look at|ask)\b)/gi
/** "Nothing was hidden from the bank": said of nobody. */
const NOTHING_WAS = /\b(?:nothing|nobody|no one|none(?: of (?:it|this|that|them))?)\s+(?:was|were|is|had been|has been)\s+$/i
/** A promise of a loan or a contract that was not kept: no crime, and the same whether the text says "broke" or "breached". */
const TERMS_BROKEN = /\bbreach(?:ed|es)?\b(?=[^.!?]{0,40}\b(?:covenants?|loan|agreement|contract|limits?|terms|conditions)\b)/i, TERMS_IN_TEXT = /\b(?:br(?:oke|oken|each(?:ed|es)?)|not (?:met|kept))\b[^.!?]{0,40}\b(?:covenants?|loan|agreement|contract|limits?|terms|conditions)\b|\b(?:covenants?|limits?|terms|conditions)\b[^.!?]{0,40}\b(?:br(?:oken|eached)|not (?:met|kept))\b/i
/** Two or more words with capitals, as a company or a person is named. */
const PROPER = new RegExp("\\p{Lu}[\\p{L}\u2019']+(?:\\s+(?:(?:of|and|the|&)\\s+)?\\p{Lu}[\\p{L}\u2019']+)+", 'gu')
/** The names in a text, without an article or a small word that only opens the sentence. */
export const properNames = (text: string): string[] => Array.from(new Set(Array.from(text.matchAll(PROPER), m => m[0].replace(/^(?:(?:The|A|An|In|On|At|By|For|From|When|But|And|So|Then|If|As|Of|To|With|After|Before|Is|Was|Did|Why|How|What)\s+)+/, '')).filter(n => /\s/.test(n))))
/** Where a sentence of a film stands: `ours`, a scene of our reading; `head`, a text people meet without the film (its title, its question, its thumbnail), where a word for wrongdoing never stands when the film is made from news; `story`, a scene that teaches or tells an example, where "next month" is a time inside the story. */
export interface FilmPlace { ours?: boolean; head?: boolean; news?: boolean; story?: boolean; /** The text of the sources the scene names: an accusation rests on them, not on another chosen text. */ own?: string; /** The study notes among the texts: what they teach may be asked about in general ("What is fraud?"). */ taught?: string }
/** A price said to rise or fall in days to come: nobody knows it, and a viewer may act on it. */
const FORECAST = /\b(?:shares|share prices?|stocks|stock prices?|bonds|gilts|bitcoin|crypto(?:currenc(?:y|ies))?|coins|tokens|house prices|property prices|the (?:stock )?market|gold)\s+(?:(?:could|may|might)\s+(?:rise|fall|climb|drop|go (?:up|down))\s+(?:further|again|sharply|soon)\b|(?:will|is going to|are going to|(?:(?:is|are|looks?|seems?|appears?)\s+)(?:set|bound|ready|about) to|could soon|should soon)\s+(?:\w+ly\s+|soon\s+|probably\s+)?(?:hit|reach|rise|fall(?!\s+due)|double|treble|triple|halve|soar|crash|collapse|climb|drop|jump|recover|rebound|go (?:up|down)|keep (?:rising|falling)|be worth)\b)/i
/** "As goods are sold, stocks will fall": goods on a shelf. */
const GOODS = /\b(?:goods|inventor(?:y|ies)|warehouses?|shel(?:f|ves)|raw materials?|finished goods|unsold|stock ?(?:count|room|taking))\b/i
/** A year told from the day of the telling: a film is watched for years. "The last year of the lease" is none. */
const RELATIVE_YEAR = /(?<!\b(?:the|its|their|his|her|that|every|each)\s)\b(?:last|this) year\b(?!\s+(?:of|before|when|in which)\b)|\b(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|twenty|a few|several|some|many) years? ago\b/i
/** "Here we see why profit is not cash" shows; "we see this as a warning" judges. */
const SHOWN_NOT_JUDGED = /\bwe see(?=\s+(?:why|how|what|that|where|when|in|from|here|it in|two|three|the (?:same|difference|effect|result))\b)(?![^.!?]{0,60}\bas\s+(?:an?|the)\b)/gi
/** Words for the end or the disgrace of a company, which a headline takes lightly. */
/** The words of a text that belong to one family: "went under" is not borne out by "went up". */
const RUIN_KIN: readonly (readonly [RegExp, RegExp])[] = [[/bust|under/i, /\b(?:went|gone|goes|go|going) (?:bust|under)\b/i], [/liquidat/i, /\bliquidat(?:e|ed|es|ing|ion|ors?)\b/i], [/wiped/i, /\bwip(?:ed|es|ing) out\b/i], [/ruin/i, /\bruin/i], [/collaps/i, /\bcollaps/i], [/bankrupt/i, /\bbankrupt/i], [/insolven/i, /\binsolven/i], [/scandal/i, /\bscandal/i], [/catastroph/i, /\bcatastroph/i], [/disast/i, /\bdisast/i], [/doomed/i, /\bdoomed\b/i], [/meltdown/i, /\bmeltdown/i]]
/** The words of a title that are written with a capital and name nobody. */
const TITLE_WORDS = /^(?:What|Why|How|When|Where|Who|Which|Is|Are|Was|Were|Did|Does|Do|Can|Could|Should|The|An?|Of|In|And|Or|For|To|On|At|By|From|With|Not|That|This|It|You|Your|Our|Explained|Explains?|Guide|Meaning|Means|Basics|Examples?|Accounting|Accountants?|Company|Companies|Business(?:es)?|Auditors?|Audits?|Tax|Law|Rules?|Case|Cases)$/
/** Short forms that stand for no company. */
const SHORT_FORMS = /^(?:UK|US|USA|EU|AI|IT|HR|VAT|HMRC|FCA|PRA|SEC|FRC|IFRS|IAS|ISA|GAAP|FRS|CEO|CFO|PAYE|NIC|AML|KYC|ACCA|CIMA|ICAEW|AAT|CPA|GDPR|EBITDA|EBIT|English|Scottish|Welsh|Irish|British|European|American|French|German|Chinese|Indian|African|Ethiopian|Dutch|Spanish|Italian|Portuguese|Belgian|Swiss|Austrian|Swedish|Norwegian|Danish|Finnish|Icelandic|Polish|Greek|Turkish|Ukrainian|Russian|Israeli|Egyptian|Nigerian|Kenyan|Ghanaian|Ugandan|Tanzanian|Asian|Japanese|Korean|Pakistani|Bangladeshi|Singaporean|Malaysian|Indonesian|Vietnamese|Australian|Canadian|Mexican|Brazilian|Argentinian)$/
/** Whether a text names somebody by ONE word: a word with a capital that its texts never write small ("Did Northwind commit fraud?"). */
function namesOne(text: string, texts: string): boolean {
  const words = Array.from(text.matchAll(new RegExp("[\\p{L}][\\p{L}&]*", 'gu')), m => m[0]), rest = words.slice(1).filter(w => w.length > 3)
  // In an ordinary sentence a word with a capital is a name, also one that is an everyday word ("Did Next commit fraud?"); where every word has one, only a word that the texts never write small.
  const ordinary = rest.length > 0 && rest.filter(w => w[0] === w[0].toLowerCase()).length * 2 > rest.length
  return words.some((w, i) => w[0] !== w[0].toLowerCase() && w.length > 1 && !TITLE_WORDS.test(w) && !SHORT_FORMS.test(w) && !new RegExp(WRONG.source, 'i').test(w)
    && ((ordinary && i > 0) || !new RegExp(`(?<![\\p{L}])${w.toLowerCase()}(?![\\p{L}])`, 'u').test(texts)))
}
const RUIN = /\b(collaps(?:e|es|ed|ing)|bankrupt(?:cy|ed)?|insolven(?:t|cy)|liquidat(?:ed|ion|ors?)|went (?:bust|under)|goes (?:bust|under)|scandals?|catastroph(?:e|ic)|disast(?:er|rous)|ruin(?:ed|s|ous)?|doomed|meltdown|wiped out)\b/i
/** The words for wrongdoing of one family have one key: "hides", "hid" and "hidden" are one. */
const wrongKey = (word: string): string => (/^hid/i.test(word) ? 'hid' : /^(?:lie|lying)/i.test(word) ? 'lie' : /^st[eo]l|^steal/i.test(word) ? 'steal' : word.toLowerCase().slice(0, 5))
/** The name in front of a word for wrongdoing when it is one word only: "Tesco misled its lenders", "Later Barings misled". */
const ONE_NAME = new RegExp("(?:^|[^\\p{L}.!?]\\s*|[.!?]\\s+)(\\p{Lu}[\\p{L}'\u2019]{2,})\\s+(?:(?:had|has|have|was|were|is|are|also|then|later|once)\\s+){0,2}$", 'u'), NO_NAME = /^(?:The|This|That|These|Those|They|She|You|Who|Nobody|Everybody|Someone|Somebody|Nothing|Some|Many|Most|Others?|Lenders|Investors|Shareholders|Directors|Managers|Executives|Officials|Customers|Buyers|Suppliers|Sellers|Creditors|Traders|Savers|Auditors|Accountants|Regulators|Banks|Companies|Staff|Workers|Employees|People|Both|Each|All|One|What|Which|And|But|When|While|After|Before|Because|January|February|March|April|May|June|July|August|September|October|November|December)$/
const BY_ONE = new RegExp("^\\s+by\\s+(\\p{Lu}[\\p{L}'\u2019]{2,})", 'u')
/** One spoken or written sentence of a film (C6, D2), held to the rules a news item is held to where no citation stands in the sentence itself: `material` is the published text it was made from. */
export function sentenceRisks(raw: string, material: string, { ours = false, head = false, news = false, story = false, own: named, taught = '' }: FilmPlace): { check: CheckId; severity: Severity; message: string }[] {
  const text = raw.replace(HARMLESS_DUTY, '$1 $2')
  const out: { check: CheckId; severity: Severity; message: string }[] = [], shown = text.slice(0, 100)
  const own = OWN_DUTY.test(text) ? text.replace(OWN_DUTY, ' ') : text, asked = BOOKED.test(own) && !INVESTMENT.test(own) ? own.replace(VALUED, ' ') : own
  const advice = ADVICE.map(p => p.exec(asked)).find(Boolean)
  if (advice) out.push({ check: 'news.advice', severity: 'error', message: `reads as investment advice ("${advice[0].trim().slice(0, 60)}"); say what it means for the accounts and the risks instead` })
  else if (FORECAST.test(text.replace(QUOTED, ' ')) && !(/^stocks\b/i.test(FORECAST.exec(text.replace(QUOTED, ' '))?.[0] ?? '') && GOODS.test(text))) out.push({ check: 'news.advice', severity: 'error', message: `foretells a price ("${(FORECAST.exec(text)?.[0] ?? '').slice(0, 60)}"); nobody knows it, and a viewer may act on it: leave it out` })
  const plain = text.replace(WRONG_NAME, ' '), at = (m: RegExpMatchArray) => m.index ?? 0
  const accused = Array.from(plain.matchAll(WRONG)).filter(m => !GENERAL_BEFORE.test(plain.slice(0, at(m))) && !suffered(plain.slice(0, at(m)), m[0]) && !GENERAL_AFTER.test(plain.slice(at(m))))
  const says = (t: string, stem: string) => Array.from(t.replace(WRONG_NAME, ' ').matchAll(WRONG)).some(m => wrongKey(m[0]) === stem)
  // "What is fraud?" asks what a study note teaches, and speaks of nobody.
  const general = accused.length > 0 && head && !properNames(plain).some(n => !n.split(/\s+/).every(w => TITLE_WORDS.test(w) || new RegExp(WRONG.source, 'i').test(w))) && !namesOne(plain, `${material}\n${taught}`) && !/\b(?:this|its|his|her|their|the (?:company|group|bank|firm|board|directors?))\b/i.test(plain) && accused.every(m => says(taught, wrongKey(m[0])))
  if (accused.length > 0 && head && news && general) out.push({ check: 'news.fairness', severity: 'warning', message: `uses "${accused[0][0]}", which a study note teaches; check that nobody in the film is meant by it` })
  else if (accused.length > 0 && head && news) out.push({ check: 'news.fairness', severity: 'error', message: `uses "${accused[0][0]}"; a word for wrongdoing stands only inside the film, beside its source` })
  else if (accused.length > 0 && accused.every(m => NOTHING_WAS.test(plain.slice(0, at(m))) || denied(plain.slice(0, at(m))))) out.push({ check: 'news.fairness', severity: 'warning', message: `denies "${accused[0][0]}"; check that the published text says the same, and that the denial does not plant the charge: "${shown}"` })
  else if (accused.length > 0 && accused.every(m => TERMS_BROKEN.test(plain.slice(at(m)))) && TERMS_IN_TEXT.test(material)) out.push({ check: 'news.fairness', severity: 'warning', message: `says that terms were broken; check that it says no more than the published text: "${shown}"` })
  else if (accused.length > 0) {
    const word = accused[0][0], stem = wrongKey(word)
    // Of whom the texts say it: the sentence itself and the one before it, which may give the name.
    const told = sentencesOf(material), around = told.map((s, i) => (says(s, stem) ? `${told[i - 1] ?? ''} ${s}` : '')).join(' ')
    // "Lenders were misled by Northwind": the one it is said of stands behind it.
    const after = BY_ONE.exec(plain.slice(at(accused[0]) + word.length))?.[1] ?? '', one = after || (ONE_NAME.exec(plain.slice(0, at(accused[0])))?.[1] ?? ''), names = properNames(plain).length > 0 ? properNames(plain) : one !== '' && !NO_NAME.test(one) ? [one] : [], stranger = names.length > 0 && !names.some(n => designKey(around).includes(designKey(n))) ? names[0] : null
    const whom = names.length === 0 ? properNames(told.filter(s => says(s, stem)).join(' '))[0] ?? properNames(around)[0] : undefined
    if (!says(material, stem)) out.push({ check: 'news.fairness', severity: 'error', message: `uses "${word}", which its published text does not: "${shown}"` })
    else if (stranger !== null) out.push({ check: 'news.fairness', severity: 'error', message: `uses "${word}" of ${stranger.slice(0, 60)}, of whom its published text does not say it: "${shown}"` })
    else if (named !== undefined && !says(named, stem)) out.push({ check: 'news.fairness', severity: 'error', message: `uses "${word}", which stands in another of the chosen texts and not in the source this scene names: "${shown}"` })
    else out.push({ check: 'news.fairness', severity: 'warning', message: `uses "${word}"; check that it says no more than the published text, and tells an allegation from a finding${whom ? ` (the text says it near the name ${whom.slice(0, 60)})` : ''}: "${shown}"` })
  }
  else if (KNEW.test(plain)) out.push({ check: 'news.fairness', severity: 'warning', message: `says what somebody knew; check that the published text says so: "${shown}"` })
  else if (MISSTATED.test(plain)) out.push({ check: 'news.fairness', severity: 'warning', message: `speaks of a misstatement; check that a mistake does not sound like a wrong: "${shown}"` })
  const life = SOMEBODY.test(text) ? PRIVATE.exec(text) : null
  if (life) out.push({ check: 'news.persons', severity: 'error', message: `says "${life[0]}" of a person; a person's health and family life are left out of a film` })
  const relative = RELATIVE.exec(text)
  if (relative && story && /^(?:this|last|next)\b/i.test(relative[0])) out.push({ check: 'news.dates', severity: 'warning', message: `says "${relative[0]}"; that is right inside an example, and wrong when it means the month of watching` })
  else if (relative) out.push({ check: 'news.dates', severity: 'error', message: `says "${relative[0]}", which will be wrong when the film is watched later; give the date` })
  const year = relative ? null : RELATIVE_YEAR.exec(text)
  if (year) out.push(story ? { check: 'news.dates', severity: 'warning', message: `says "${year[0]}"; that is right inside an example, and wrong when it counts from the day of watching` } : { check: 'news.dates', severity: 'error', message: `says "${year[0]}", which will be wrong when the film is watched later; give the year` })
  const ruin = RUIN.exec(text.replace(QUOTED, ' '))
  if (ruin && !(RUIN_KIN.find(([is]) => is.test(ruin[0]))?.[1] ?? RUIN).test(material)) out.push({ check: 'news.fairness', severity: head ? 'error' : 'warning', message: `says "${ruin[0]}", a word its texts do not use${head ? '; say what happened in their words' : '; check that it says no more than they do'}` })
  const opinion = ours ? null : OPINION.exec(text.replace(QUOTED, ' ').replace(SHOWN_NOT_JUDGED, ' '))
  if (opinion && /\bnews$/i.test(opinion[0])) out.push({ check: 'news.reading', severity: 'warning', message: `says "${opinion[0]}"; check that it tells what happened and is no judgement of ours` })
  else if (opinion) out.push({ check: 'news.reading', severity: 'error', message: `holds an opinion ("${opinion[0]}"); an opinion stands only in a scene of our reading` })
  return out
}
/** Whether a text holds these words inside double quotation marks, in whole words. */
export function quotes(text: string, words: string): boolean {
  const wanted = ` ${designKey(words)} `
  return wanted.trim() !== '' && Array.from(text.matchAll(QUOTED)).some(q => ` ${designKey(q[1].replace(CITE, ' '))} `.indexOf(wanted) >= 0)
}
/** The quotations of a text, without their marks. */
export const quotationsOf = (text: string): string[] => Array.from(text.matchAll(QUOTED), m => m[1].replace(CITE, ' ').trim())
/** What follows a shown part and may turn it round: "the last loan we need | unless sales fall". */
const TURNED_AFTER = /\b(?:unless|if|but|except|until|provided|however|although|though|yet|not|only|subject to|as long as|assuming|providing)\b/
/** The same behind a promise: "We will pay every supplier | once the sale goes through". */
const PROMISED = /\b(?:[Ww]ill|[Ww]ould|[Ss]hall|[Cc]an|[Cc]ould|may|[Mm]ight|going to)\b/, HANGS_ON = /\b(?:once|when|after|as soon as)\b/
/** Words of a text as a pattern: whatever parts them, in either case. */
const wordsPattern = (words: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])${designKey(words).split(' ').join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu')
/** The words of the same sentence of a longer quotation that were left out before or after the part that is shown, when they may turn it round; null otherwise, and when the part also stands whole somewhere. */
export function cutQuotation(text: string, words: string): string | null {
  let cut: string | null = null
  if (designKey(words) === '') return null
  for (const q of quotationsOf(text)) {
    const at = wordsPattern(words).exec(q)
    if (!at) continue
    const before = designKey(q.slice(0, at.index).split(/[.!?;]\s/).pop() ?? '').split(' ').slice(-8).join(' '), after = designKey(q.slice(at.index + at[0].length).split(/[.!?;](?:\s|$)/)[0]).split(' ').slice(0, 10).join(' ')
    if (TURNED.test(before)) cut = before
    else if (TURNED_AFTER.test(after) || (PROMISED.test(at[0]) && HANGS_ON.test(after))) cut = after
    else return null
  }
  return cut
}
/** Whether a word of the speaker's name or office stands beside the quotation in a text: in its own sentence, or in the one before. */
export function speakerBeside(text: string, words: string, speaker: string): boolean {
  const at = wordsPattern(words).exec(text)
  if (!at) return false
  const round = sentenceRound(text, at.index, at[0].length), start = text.indexOf(round), before = sentencesOf(text.slice(0, Math.max(0, start))).pop() ?? '', key = ` ${designKey(`${before} ${round.replace(at[0], ' ')}`)} `
  return designKey(speaker).split(' ').some(w => w.length > 3 && key.includes(` ${w}`))
}
/** The sentence that holds a quotation: a full stop inside the quotation ends nothing. */
function sentenceRound(text: string, at: number, length: number): string {
  const before = text.slice(0, at), after = text.slice(at + length)
  const start = Math.max(0, ...Array.from(before.matchAll(/[.!?]["\u201d]?(?:\s*\[s[0-9]+\])*\s/g), m => (m.index ?? 0) + m[0].length))
  const end = /[.!?](?:\s*\[s[0-9]+\])*(?=\s|$)/.exec(after)
  return text.slice(start, at + length + (end ? end.index + end[0].length : after.length))
}
export function citedIn(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(CITE), m => m[1])))
}
/** "2027-03-03" as a person writes it: "3 March 2027". */
export function newsDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** Checks the "news" part of an answer, its title and its summary, against the sources its brief gives. */
export function checkNews(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title?: unknown, summary?: unknown): void {
  const error = (check: CheckId, message: string, path = AT) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path = AT) => add(check, 'warning', message, path)
  const L = NEWS_LIMITS
  const news = compiled.brief.news
  const sources = compiled.brief.sources ?? []
  if (!news) return
  const official = new Set(sources.filter((_, i) => news.kinds[i] === 'official').map(s => s.id))
  const kept = sources.map(s => s.id)

  for (const key of Object.keys(part)) if (FIELDS.indexOf(key) < 0) error('news.shape', `The item has an unexpected field "${key.slice(0, 40)}".`, 'news')
  for (const key of FIELDS) if (!(key in part)) error('news.shape', `The item is missing its "${key}" field.`, 'news')

  const sections = new Map<string, Block[]>()
  if (Array.isArray(part.sections)) for (const raw of part.sections) if (isRecord(raw) && typeof raw.id === 'string') sections.set(raw.id, validateBlocks(raw.blocks, 'news').blocks)
  sections.forEach((blocks, id) => {
    const odd = blocks.find(b => NEWS_BLOCKS.indexOf(b.type) < 0)
    if (odd) error('news.shape', `Section "${id.slice(0, 40)}" holds a ${odd.type} block; a news item uses only ${NEWS_BLOCKS.join(', ')}.`)
  })
  const textOf = (id: string) => blocksToText(sections.get(id) ?? [])
  const body = Array.from(sections.entries()).filter(([id]) => id !== 'sources-used')
  const bodyText = body.map(([, blocks]) => blocksToText(blocks)).join('\n')
  const head = [typeof title === 'string' ? title : '', typeof summary === 'string' ? summary : '']

  // The title: short, and not a riddle.
  if (head[0].trim().length > L.titleChars) error('news.shape', `The title is ${head[0].trim().length} characters; it must be at most ${L.titleChars}.`, 'title')
  if (/[?!]/.test(head[0])) warn('news.shape', 'The title asks or exclaims; it should say what happened.', 'title')

  // ── Sources ──
  const cited = citedSources(part.sections)
  for (const id of cited) if (kept.indexOf(id) < 0) error('news.sources', `The item cites [${id}], which is not one of the sources given.`)
  for (const odd of lookAlikeCitations(bodyText, kept.length).slice(0, 3)) error('news.sources', `A citation is written "${odd.slice(0, 40)}"; write each source as its own id in square brackets, like [s1][s2].`)
  for (const place of marksAsWords(bodyText).slice(0, 3)) error('news.sources', markAsWordMessage(place))
  if (cited.length > L.cited) error('news.sources', `The item cites ${cited.length} sources; it may cite at most ${L.cited}.`)
  const list = part.sourcesCited
  if (!Array.isArray(list) || !list.every(x => typeof x === 'string')) { if ('sourcesCited' in part) error('news.shape', '"sourcesCited" must be a list of source ids.', 'news.sourcesCited') }
  else if (list.length !== cited.length || cited.some(id => list.indexOf(id) < 0)) warn('news.sources', `"sourcesCited" does not list exactly the sources cited in the text (${cited.length ? cited.join(', ') : 'none'}); the text's citations are the ones kept.`, 'news.sourcesCited')
  const listed = (sections.get('sources-used') ?? []).map(b => (b.type === 'paragraph' ? (/^\[(s[0-9]+)\]/.exec(b.text.trim()) ?? [])[1] ?? '' : ''))
  if (listed.length > 0 && listed.indexOf('') >= 0) error('news.sources', 'Every paragraph of "sources-used" must start with a source id in square brackets, like [s1].')
  else if (listed.length > 0 && (listed.length !== cited.length || cited.some(id => listed.indexOf(id) < 0))) error('news.sources', `"sources-used" must list exactly the sources cited in the text (${cited.length ? cited.join(', ') : 'none'}), each once.`)
  // Every block that states facts in "what happened" rests on an official source.
  const happened = sections.get('what-happened') ?? []
  happened.forEach((block, i) => {
    if (block.type === 'heading') return
    const ids = citedIn(blocksToText([block]))
    if (ids.length === 0) error('news.sources', `Part ${i + 1} of "what-happened" cites no source; every part of it cites an official one.`)
    else if (!ids.some(id => official.has(id))) error('news.sources', `Part ${i + 1} of "what-happened" rests on the press alone (${ids.join(', ')}); cite the official source, or leave it out.`)
  })
  // Elsewhere: a paragraph with a figure or a date needs a source; one that rests on the press alone is shown.
  for (const [id, blocks] of body) {
    if (id === 'what-happened') continue
    for (const block of blocks) {
      if (block.type === 'heading') continue
      const text = blocksToText([block]), ids = citedIn(text)
      if (ids.length === 0 && /[0-9]/.test(text)) warn('news.sources', `A part of "${id.slice(0, 40)}" gives a figure or a date and cites no source: "${text.slice(0, 80)}".`)
      else if (ids.length > 0 && !ids.some(x => official.has(x))) warn('news.sources', `A part of "${id.slice(0, 40)}" rests on the press alone (${ids.join(', ')}); check that it states no fact on that ground.`)
    }
  }
  // Figures: a number that stands in no source given.
  const known = new Set(sources.reduce<number[]>((all, s) => all.concat(amountsOf(`${s.title} ${s.passage}`)), []))
  const strange = Array.from(new Set(amountsOf([...head, bodyText].join('\n').replace(CITE, ' ')))).filter(n => !known.has(n) && !(n >= 0 && n <= 12 && Number.isInteger(n)))
  if (sources.length > 0) for (const n of strange.slice(0, 5)) warn('news.figures', `The figure ${n.toLocaleString('en-GB')} stands in no source given; check where it comes from (a sum of ours must be said to be one).`)

  // ── The day ──
  if (happened.length > 0 && !givesDay(textOf('what-happened'), news.happenedOn)) error('news.dates', `"what-happened" does not give the day of the event as ${newsDay(news.happenedOn)}.`)
  // Words in quotation marks are taken out first: a quotation of two sentences is not cut in the middle.
  for (const s of [...head.map(h => h.replace(QUOTED, ' ')), ...sentencesOf(bodyText.replace(QUOTED, ' '))]) {
    const rel = RELATIVE.exec(s) ?? WEEKDAY.exec(s.replace(WEEK, ' '))
    if (rel && DATED.test(s) && /^(?:this|last|next)\b/i.test(rel[0])) warn('news.dates', `"${rel[0]}" stands beside a date; the date alone is enough: "${s.slice(0, 80)}".`)
    else if (rel) error('news.dates', `"${rel[0]}" will be wrong when the item is read later; give the date: "${s.slice(0, 80)}".`)
    else { const loose = LOOSE.exec(s); if (loose) warn('news.dates', `"${loose[0]}" depends on the day of reading; consider a date: "${s.slice(0, 80)}".`) }
  }

  for (const m of Array.from([...head, bodyText].join('\n').matchAll(NAMED_DAY))) { const real = weekdayOf(Number(m[4]), MONTHS.indexOf(m[3]) + 1, Number(m[2])); if (real !== m[1]) error('news.dates', `${m[2]} ${m[3]} ${m[4]} was a ${real}, not a ${m[1]}.`) }
  // A day that no source gives: a wrong day whose numbers are small stands out nowhere else.
  const theirDays = new Set([news.happenedOn.slice(5), ...sources.flatMap(s => daysOf(`${s.title} ${s.passage}`))])
  for (const day of Array.from(new Set(daysOf([...head, bodyText].join('\n')))).filter(d => !theirDays.has(d)).slice(0, 5)) warn('news.dates', `The day ${Number(day.slice(3))} ${MONTHS[Number(day.slice(0, 2)) - 1]} stands in no source given; check it.`)

  // ── Opinion in its own place ──
  if (sections.has('our-reading')) {
    const reading = (sections.get('our-reading') ?? []).filter(b => b.type !== 'heading')
    if (reading.length > 0 && !/^\W*our reading\b/i.test(blocksToText([reading[0]]).trim())) error('news.reading', '"our-reading" must open with the words "Our reading", so that a reader knows whose opinion it is.')
    if (citedIn(textOf('our-reading')).length === 0) error('news.reading', '"our-reading" cites no source; name the facts it rests on.')
  }
  for (const h of head) { const hit = OPINION.exec(h.replace(QUOTED, ' ')); if (hit) warn('news.reading', `The title or the summary holds an opinion ("${hit[0]}"); check that a reader takes it as ours.`, 'title') }
  for (const [id, blocks] of body) {
    if (id === 'our-reading') continue
    const hit = OPINION.exec(blocksToText(blocks).replace(QUOTED, ' '))
    if (hit) add('news.reading', id === 'what-happened' ? 'error' : 'warning', `"${id.slice(0, 40)}" holds an opinion ("${hit[0]}"); opinion stands only in "our-reading".`, AT)
  }

  // ── No investment advice, no accusation without its source ──
  const said = [...head.map(text => ({ text, head: true })), ...sentencesOf(bodyText).map(text => ({ text, head: false }))]
  for (const { text, head: top } of said) {
    const own = OWN_DUTY.test(text) ? text.replace(OWN_DUTY, ' ') : text, asked = BOOKED.test(own) && !INVESTMENT.test(own) ? own.replace(VALUED, ' ') : own
    const advice = ADVICE.map(p => p.exec(asked)).find(Boolean)
    if (advice) error('news.advice', `Reads as investment advice ("${advice[0].trim().slice(0, 60)}"); say what the event means for the accounts and the risks instead.`)
    else { const trade = TRADE.exec(text); if (trade) warn('news.advice', `Speaks of a trade in an investment ("${trade[0].slice(0, 60)}"); check that it reports a fact and advises nobody.`) }
    const plain = text.replace(WRONG_NAME, ' '), cites = citedIn(text).filter(id => official.has(id))
    const hits = Array.from(plain.matchAll(WRONG)), at = (m: RegExpMatchArray) => m.index ?? 0
    const accused = hits.filter(m => !GENERAL_BEFORE.test(plain.slice(0, at(m))) && !suffered(plain.slice(0, at(m)), m[0]) && !GENERAL_AFTER.test(plain.slice(at(m))))
    if (accused.length === 0) {
      if (hits.length > 0) warn('news.fairness', `"${hits[0][0]}" is said of nobody; check that no reader takes it as said of the company: "${text.slice(0, 100)}".`)
      else if (KNEW.test(plain)) warn('news.fairness', `Says what somebody knew${cites.length === 0 ? ', without an official source' : '; check that the source says so'}: "${text.slice(0, 100)}".`)
      else if (MISSTATED.test(plain)) warn('news.fairness', `Speaks of a misstatement; check that the sentence does not make a mistake sound like a wrong: "${text.slice(0, 100)}".`)
      continue
    }
    const wrong = accused[0][0]
    if (top) { error('news.fairness', `The title or the summary uses "${wrong}"; a word for wrongdoing stands only in the text, beside the official source that used it.`); continue }
    if (cites.length === 0) { error('news.fairness', `"${wrong}" stands in a sentence without an official source: "${text.slice(0, 100)}".`); continue }
    // The source it cites must use such a word itself; whether it says the same is for the person who signs.
    const cited = sources.filter(x => cites.indexOf(x.id) >= 0).map(x => `${x.title}. ${x.passage}`.replace(WRONG_NAME, ' '))
    const found = cited.flatMap(x => Array.from(x.matchAll(WRONG), m => ({ word: m[0].toLowerCase().slice(0, 4), denied: denied(x.slice(0, at(m))) }))), theirs = found.map(f => f.word)
    // "It had not breached its covenants" accuses nobody; "it committed fraud" beside a source that "found no fraud" does, and turns it round.
    if (accused.every(m => denied(plain.slice(0, at(m))))) warn('news.fairness', `"${wrong}" is denied here; check that the source says the same, and that the denial does not plant the charge: "${text.slice(0, 100)}".`)
    else if (found.length > 0 && found.every(f => f.denied)) error('news.fairness', `"${wrong}" cites ${cites.join(', ')}, which uses the word only to deny it: "${text.slice(0, 100)}".`)
    else if (theirs.length === 0) error('news.fairness', `"${wrong}" cites ${cites.join(', ')}, whose passage uses no word for wrongdoing: "${text.slice(0, 100)}".`)
    else warn('news.fairness', `"${wrong}": ${theirs.indexOf(wrong.toLowerCase().slice(0, 4)) < 0 ? 'the source uses another word; ' : ''}check that the official source says so, and that the sentence tells an allegation from a finding: "${text.slice(0, 100)}".`)
  }

  // ── Persons ──
  const people = part.personsNamed
  const names: string[] = []
  if (!Array.isArray(people) || people.length > L.persons || !people.every(p => isRecord(p) && Object.keys(p).sort().join(',') === 'name,role' && typeof p.name === 'string' && p.name.trim() !== '' && p.name.length <= L.personChars && typeof p.role === 'string' && p.role.trim() !== '' && p.role.length <= L.roleChars)) {
    if ('personsNamed' in part) error('news.shape', `"personsNamed" must be a list of at most ${L.persons}, each exactly a name and a role (an empty list when nobody is named).`, 'news.personsNamed')
  } else for (const { name, role } of people as { name: string; role: string }[]) {
    names.push(name)
    const all = [...head, ...sentencesOf(bodyText)], has = (s: string | undefined) => s !== undefined && roleKey(s).indexOf(roleKey(role)) >= 0
    const inIt = all.filter(s => designKey(s).indexOf(designKey(name)) >= 0)
    // The sentence after the name counts too when it goes on with "she" or "he".
    const goesOn = all.filter((s, i) => i > head.length && /^(?:She|He|They|Her|His|Their)\b/.test(s) && inIt.indexOf(all[i - 1]) >= 0)
    const secret = [...inIt, ...goesOn].map(s => PRIVATE.exec(s)).find(Boolean)
    if (secret) error('news.persons', `"${secret[0]}" is said beside ${name.slice(0, 60)}: a person's health and family life are left out.`)
    if (inIt.length === 0) error('news.persons', `"personsNamed" lists ${name.slice(0, 60)}, who is not named in the text.`, 'news.personsNamed')
    else if (inIt.some(has)) warn('news.persons', `${name.slice(0, 60)} is named, as ${role.slice(0, 60)}: check that the name is needed and the role is right.`)
    else if (inIt.some(s => all.indexOf(s) > head.length && has(all[all.indexOf(s) - 1]))) warn('news.persons', `${name.slice(0, 60)} is named, and the role ("${role.slice(0, 60)}") stands only in the sentence before; check that a reader sees who it is, that the name is needed and that the role is right.`)
    else error('news.persons', `${name.slice(0, 60)} is named without the role ("${role.slice(0, 60)}") in the same sentence or the one before.`)
  }
  // Of somebody nobody listed: a sentence with a name in it, or with "she" or "he".
  const life = [...head, ...sentencesOf(bodyText)].filter(s => SOMEBODY.test(s)).map(s => PRIVATE.exec(s)).find(Boolean)
  if (life) warn('news.persons', `The item speaks of "${life[0]}"; check that it is said of no person who could be known from it.`)
  for (const n of names) if (head.some(h => holds(h, n))) warn('news.persons', `${n.slice(0, 60)} stands in the title or the summary; check that the story is about the person's public role.`, 'title')
  const bodies = sources.map(x => ` ${designKey(x.publisher)} `)
  for (const m of Array.from([...head, bodyText].join('\n').matchAll(SPEAKER)).slice(0, 5)) {
    const name = designKey(m[1].replace(HONORIFIC, ''))
    if (BODY.test(m[1]) || bodies.some(b => b.indexOf(` ${name} `) >= 0) || names.some(n => ` ${designKey(n)} `.indexOf(` ${name} `) >= 0 || designKey(m[1]).indexOf(designKey(n)) >= 0)) continue
    warn('news.persons', `"${m[1]}" reads like a person and is not in "personsNamed"; if it is one, add the role.`)
  }

  // ── Quotations ──
  const quotedFrom = new Map<string, number>()
  for (const [, blocks] of body) for (const block of blocks) { const text = blocksToText([block]); for (const q of Array.from(text.matchAll(QUOTED))) {
    const n = designKey(q[1].replace(CITE, ' ')).split(' ').filter(Boolean).length
    // The title of a source is its name, not a quotation from it.
    if (n < 3 || sources.some(x => holds(x.title, q[1]))) continue
    const from = sources.filter(x => holds(x.passage, q[1]))
    if (n <= L.quotedTermWords) { if (from.length === 0) warn('news.quotes', `"${q[1]}" stands in no source; check that it is a term and not somebody's words.`); continue }
    if (n >= L.quoteWords) error('news.quotes', `A quotation has ${n} words; it must have fewer than ${L.quoteWords}: "${q[1].slice(0, 60)}".`)
    if (from.length === 0) { error('news.quotes', `A quotation stands in no source word for word: "${q[1].slice(0, 80)}".`); continue }
    const there = citedIn(sentenceRound(text, q.index ?? 0, q[0].length)), mine = from.find(x => there.indexOf(x.id) >= 0)
    if (!mine) error('news.quotes', `The quotation "${q[1].slice(0, 60)}" is from ${from.map(x => x.id).join(' or ')}, which its sentence does not cite.`)
    const id = (mine ?? from[0]).id, theirs = sentencesOf((mine ?? from[0]).passage), whole = theirs.find(s => holds(s, q[1]))
    const added = Array.from(q[1].matchAll(/\[(?!s[0-9]+\])([^\]]{1,40})\]/g), m => m[1]), turning = added.find(x => /\b(?:not|no|never|none|without)\b/i.test(x))
    if (turning !== undefined) error('news.quotes', `The word "${turning}" in square brackets turns the quotation "${q[1].slice(0, 60)}" round; say it in your own words.`)
    else if (added.length > 0) warn('news.quotes', `"${added.join('", "')}" was put into the quotation "${q[1].slice(0, 60)}"; check that it changes nothing of its meaning.`)
    if (!whole && /\u2026|\.{3}|\[/.test(q[1])) warn('news.quotes', `The quotation "${q[1].slice(0, 60)}" joins words of more than one sentence; check that it says what the source says.`)
    else if (whole && TURNED.test(designKey(whole).split(designKey(q[1].split(/\u2026|\.{3}|\[/)[0]))[0])) warn('news.quotes', `In the source, words before "${q[1].slice(0, 60)}" may turn its meaning round; check it against the whole sentence: "${whole.slice(0, 120)}".`)
    quotedFrom.set(id, (quotedFrom.get(id) ?? 0) + 1)
  } }
  for (const h of head) for (const q of Array.from(h.matchAll(QUOTED))) {
    const n = designKey(q[1]).split(' ').filter(Boolean).length
    if (n >= 3 && !sources.some(x => holds(x.passage, q[1]) || holds(x.title, q[1]))) add('news.quotes', n > L.quotedTermWords ? 'error' : 'warning', `The title or the summary quotes words that stand in no source: "${q[1].slice(0, 80)}".`, 'title')
  }
  for (const m of Array.from([...head, bodyText].join('\n').matchAll(SINGLE)).slice(0, 5)) if (designKey(m[1]).split(' ').length >= 3) warn('news.quotes', `Single quotation marks stand round "${m[1].slice(0, 60)}"; a quotation is written in double marks, so that it can be checked.`)
  quotedFrom.forEach((n, id) => { if (n > 1) error('news.quotes', `Source ${id} is quoted ${n} times; quote it once and say the rest in your own words.`) })

  // ── Own words ──
  const own = bodyText.replace(QUOTED, ' \u2022 ')
  for (const s of sources) {
    const n = designKey(s.passage).split(' ').length
    if (n < LESSON_LIMITS.copiedRunFloor) continue
    if (copiesRun(own, s.passage, Math.min(LESSON_LIMITS.copiedRunWords, n))) error('news.own-words', `The item repeats ${LESSON_LIMITS.copiedRunWords} words or more of source ${s.id}; say it in your own words.`)
    else if (n >= LESSON_LIMITS.sharePassageWords && copiedShare(own, s.passage, LESSON_LIMITS.shareRunWords) > LESSON_LIMITS.shareLimit) error('news.own-words', `The item repeats more than a quarter of the passage of source ${s.id} in pieces; say it in your own words.`)
    else if (copiesRun(own, s.passage, LESSON_LIMITS.flaggedRunWords)) warn('news.own-words', `The item repeats ${LESSON_LIMITS.flaggedRunWords} words or more of source ${s.id} word for word; check that it is said in our own words.`)
  }
}
