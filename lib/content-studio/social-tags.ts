// The qualification in a Studio social post (QF-4c, D525): its name and
// hashtag come from the admin Subjects list, so a qualification added there
// is posted under its own name ("US CPA", #USCPA). Today's four keep exactly
// their name and hashtag (ACCA, #ACCA …); ETICPA keeps #ETICPA. A note or a
// set with no qualification is posted without one (no 'ACCA' default). Pure.
import { examBodyTagStyle } from '@/lib/study-styles'
import type { Subject } from '@/lib/subjects-rules'

/** The display name of a row's first qualification tag: the list's name, else the tag in capitals; '' when it has none. */
export function socialQualificationName(examBody: readonly string[] | null | undefined, subjects: readonly Subject[]): string {
  const tag = examBody?.find(t => typeof t === 'string' && t.trim() !== '')?.trim()
  if (!tag) return ''
  return examBodyTagStyle(tag, subjects)?.name ?? tag.toUpperCase()
}

/** A hashtag of letters and digits only ("US CPA" → "#USCPA"); '' when nothing is left. */
export function hashtagOf(name: string): string {
  const word = name.replace(/[^A-Za-z0-9]/g, '')
  return word ? `#${word}` : ''
}

/** At most five hashtags: #Accounting, the qualification's (when it has one), #AccountingBody, then the topic's. */
export function buildHashtags(qualificationName: string, topic: string, isPq = false): string {
  const qualificationTag = hashtagOf(qualificationName)
  const tags = new Set(['#Accounting', ...(qualificationTag ? [qualificationTag] : []), '#AccountingBody'])
  if (isPq) tags.add('#PracticeQuestions')
  const topicLower = topic.toLowerCase()
  if (topicLower.includes('tax')) tags.add('#Taxation')
  if (topicLower.includes('audit')) tags.add('#Audit')
  if (topicLower.includes('financial') && topicLower.includes('report')) tags.add('#FinancialReporting')
  if (topicLower.includes('management')) tags.add('#ManagementAccounting')
  if (topicLower.includes('finance') || topicLower.includes('financial management')) tags.add('#FinancialManagement')
  if (topicLower.includes('currency') || topicLower.includes('forex') || topicLower.includes('exchange')) tags.add('#ForeignExchange')
  if (topicLower.includes('ias') || topicLower.includes('ifrs')) tags.add('#IFRS')
  return Array.from(tags).slice(0, 5).join(' ')
}
