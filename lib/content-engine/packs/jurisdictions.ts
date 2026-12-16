// Jurisdiction packs: rules only, no facts (owner decision D335). Every rate,
// threshold or date must come from the source note or the brief.
import type { Jurisdiction } from '../types'

export const JURISDICTION_PACKS: Readonly<Record<Jurisdiction, string>> = {
  'uk-ifrs': `JURISDICTION — UK AND IFRS:
- Use IFRS as the default reporting framework.
- Use UK tax or UK law only when the brief says the content is about UK tax or UK law.
- Tie every tax figure to the "valid as at" date in the brief and say so in the text.
- Never invent a rate, threshold or date: use only figures from the source note or the brief, or write around them.`,
  ethiopia: `JURISDICTION — ETHIOPIA:
- Use IFRS as adopted in Ethiopia only where the source note says so.
- Use Ethiopian tax, commercial law and public-sector rules ONLY as the source note or the brief states them.
- NEVER invent a rate, threshold, proclamation number or date.
- Tie every tax figure to the "valid as at" date in the brief and say so in the text.
- Take the ETICPA level and module from the brief.`,
  // QF-4c: a qualification of the US market (admin Subjects list, market "us").
  'us-gaap': `JURISDICTION — UNITED STATES:
- Use US GAAP as the reporting framework; cite a standard by its FASB Accounting Standards Codification topic only where the source note or the brief does.
- Use US federal tax (the Internal Revenue Code) ONLY as the source note or the brief states it; state and local taxes differ by state — never generalise one state's rule.
- Use US auditing standards only as the source note or the brief states them (private-company audits and public-company audits follow different standard setters).
- Write US English spelling and dollar amounts ($).
- NEVER invent a rate, threshold, section number or date.
- Tie every tax figure to the "valid as at" date in the brief and say so in the text.`,
  // QF-4c: a qualification of another market (Canada, Australia and New Zealand).
  'local-gaap': `JURISDICTION — THE QUALIFICATION'S OWN COUNTRY:
- Use the reporting framework, tax law and auditing standards of the qualification's own country ONLY as the source note or the brief states them; where they do not, write the principle without country-specific figures.
- NEVER invent a rate, threshold, section number or date.
- Tie every tax figure to the "valid as at" date in the brief and say so in the text.`,
}

/**
 * Every ETICPA ATQ module with a study page, in the site's order (tests check
 * the module pages and that every mock-exam module is here). Notes can be made
 * for each; the mock exams stay limited to their own list.
 */
export const ETICPA_MODULES: readonly { level: string; module: string }[] = [
  { level: 'level-1', module: 'introduction-to-accounting' },
  { level: 'level-1', module: 'cost-accounting' },
  { level: 'level-1', module: 'business-skills' },
  { level: 'level-1', module: 'ethiopian-business-law' },
  { level: 'level-2', module: 'financial-accounting' },
  { level: 'level-2', module: 'management-accounting' },
  { level: 'level-2', module: 'assurance-controls-ethics' },
  { level: 'level-2', module: 'ethiopian-taxation' },
  { level: 'level-2', module: 'ethiopian-public-sector-accounting' },
]

/** The ETICPA levels. level-3 has no open module today. */
export const ETICPA_LEVELS: readonly string[] = ['level-1', 'level-2', 'level-3']
