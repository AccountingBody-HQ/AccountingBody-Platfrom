// W3-5 (D570): how a course's title and counts show on the public pages.
//   - Accounting Body shows a course title WITHOUT its ETICPA level bracket ("(ETICPA ATQ Level 1)",
//     "(ATQ Level 2)"): ETICPA labels are EthioTax only (D318). EthioTax shows the title as stored.
const ETICPA_BRACKET = /\s*\((?:ETICPA\b|ATQ\b)[^)]*\)\s*$/i

/** A course title as this brand shows it. */
export function courseTitleFor(title: string, isEthioTax: boolean): string {
  if (isEthioTax) return title
  const shown = title.replace(ETICPA_BRACKET, '').trim()
  return shown || title
}

/** "1 lesson", "18 lessons". */
export function countLabel(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
