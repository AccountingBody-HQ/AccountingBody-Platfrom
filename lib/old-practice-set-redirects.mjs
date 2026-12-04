// Old practice-set addresses that Google still asks for (Search Console
// "Not found (404)", crawled 18 Nov 2026): each goes, permanently, to the page
// that holds the same topic today — the practice set when one exists, else
// the study note (these three notes have no practice set). Checked on the
// live site on 4 Dec 2026: every source answers 404 and every destination
// answers 200. Plain JavaScript so next.config.mjs can import it.

export const OLD_PRACTICE_SET_REDIRECTS = Object.freeze([
  {
    source: '/practice-questions/control-variances-investment-decisions-and-performance-frameworks',
    destination: '/practice-questions/control-variances-investment-decisions-performance-frameworks-practice-questions',
  },
  {
    source: '/practice-questions/completing-the-audit-going-concern-subsequent-events-and-written-representations',
    destination: '/practice-questions/completing-the-audit-going-concern-subsequent-events-and-written-representations-2',
  },
  { source: '/practice-questions/coefficient-of-variation', destination: '/study/management-accounting/coefficient-of-variation' },
  { source: '/practice-questions/cost-accounting-vs-management-accounting', destination: '/study/management-accounting/cost-accounting-vs-management-accounting' },
  { source: '/practice-questions/cash-flow-vs-profit', destination: '/study/management-accounting/cash-flow-vs-profit' },
])
