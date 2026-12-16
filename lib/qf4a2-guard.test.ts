// QF-4a part 2 guard (D525): no qualification name is typed by hand in public
// page code, outside the places that must keep fixed words. The qualifications a
// visitor sees come from the admin Subjects list (lib/qualification-links.ts,
// lib/study-subjects.ts). A ratchet: every public file is counted (code lines
// that name ACCA, CIMA, ICAEW, AAT or US CPA; comments not counted); the files
// below are the known, reviewed exceptions with their exact counts. A new typed
// name anywhere — or a count going up — fails here, so it is a decision, not an
// accident. A count going down is good news: lower the number in the same change.
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const NAME = /\b(ACCA|CIMA|ICAEW|AAT|US CPA)\b/

// Reviewed exceptions (file → code lines naming a qualification), and why.
const ALLOWED: Record<string, number> = {
  // Home page (H-batch, D561): every qualification list follows the admin list; left are EthioTax's
  // job-market credentials (recruitment) and its "ETICPA or ACCA exams" example line.
  'app/page.tsx': 3,
  // Site keywords (search-engine metadata words, not a list of what we teach).
  'app/layout.tsx': 2,
  // Legal wording (owner-only).
  'app/disclaimer/page.tsx': 1,
  'app/terms/page.tsx': 1,
  // Jobs: job-market qualifications, form and filter values (a fixed list is right; QF-4a STUDY).
  'app/firms-freelancers/join/page.tsx': 2,
  'app/freelancing-pathways/FreelancingPathwaysClient.tsx': 3,
  'app/jobs/JobsHubClient.tsx': 1,
  'app/jobs/ethiopian-professionals/page.tsx': 6,
  'app/jobs/find-work/FindWorkClient.tsx': 2,
  'app/jobs/hire-talent/HireTalentClient.tsx': 1,
  'app/jobs/listings/page.tsx': 3,
  'app/jobs/listings/structured-data.tsx': 1,
  'app/jobs/listings/urlState.ts': 1,
  'app/jobs/post-a-job/PostAJobClient.tsx': 1,
  'app/jobs/post-a-job/page.tsx': 1,
  'app/get-help/page.tsx': 1,
  // A fact about who writes the lessons (members of these bodies), not a list of what we teach.
  'app/free-courses/page.tsx': 1,
  // AB Press (locked, CLAUDE.md §6).
  'components/book/BookTemplate.tsx': 2,
  'components/book/FrontmatterTemplate.tsx': 1,
  'components/book/PracticeKitTemplate.tsx': 1,
  // EthioTax's own wording (ETICPA and ACCA practice; D394).
  'components/layout/Footer.tsx': 2,
  'components/layout/nav-data.ts': 1,
  // Unused component (no page imports it).
  'components/ui/Badge.tsx': 7,
}

// Files QF-4a part 2 moved to the list: none may name a qualification by hand again.
const FOLLOW_THE_LIST = [
  'app/study/page.tsx', 'app/not-found.tsx', 'app/about/page.tsx', 'app/search/SearchClient.tsx', 'app/search/page.tsx',
  'app/calculators/page.tsx', 'app/calculators/layout.tsx', 'app/articles/[slug]/page.tsx', 'app/study/[category]/[slug]/page.tsx',
  'components/layout/Navigation.tsx', 'components/layout/NavigationWrapper.tsx', 'lib/llms-txt.ts', 'app/llms.txt/route.ts',
]

/** Code lines naming a qualification (whole-line comments and comment blocks not counted). */
function namedLines(src: string): number {
  let inBlock = false
  let n = 0
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (inBlock) {
      if (line.includes('*/')) inBlock = false
      continue
    }
    if (line.startsWith('/*') || line.startsWith('{/*')) {
      if (!line.includes('*/')) inBlock = true
      continue
    }
    if (line.startsWith('//') || line.startsWith('*')) continue
    if (NAME.test(line)) n += 1
  }
  return n
}

const tracked = (args: string[]) => execFileSync('git', ['ls-files', ...args], { encoding: 'utf8' }).split('\n').filter(Boolean)

/** The admin area's folder (found, never typed): the app/* folder whose layout calls requireAdmin. */
function adminFolder(): string {
  const layouts = tracked(['app/*/layout.tsx']).filter(f => readFileSync(f, 'utf8').includes('requireAdmin'))
  expect(layouts).toHaveLength(1)
  return layouts[0].replace(/layout\.tsx$/, '')
}

function publicFiles(): string[] {
  const admin = adminFolder()
  return tracked(['app', 'components'])
    .filter(f => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter(f => !f.startsWith('app/api/') && !f.startsWith(admin))
}

describe('QF-4a part 2 guard: qualification names come from the admin list', () => {
  it('no public file names a qualification by hand outside the reviewed exceptions (exact counts)', () => {
    const found: Record<string, number> = {}
    for (const f of publicFiles()) {
      const n = namedLines(readFileSync(f, 'utf8'))
      if (n > 0) found[f] = n
    }
    expect(found).toEqual(ALLOWED)
  })

  it('the files moved to the list name no qualification by hand', () => {
    for (const f of FOLLOW_THE_LIST) expect([f, namedLines(readFileSync(f, 'utf8'))]).toEqual([f, 0])
  })

  it('the counter skips comments and counts code (sensitivity)', () => {
    expect(namedLines("// ACCA\n/* CIMA\n AAT */\nconst a = 'ICAEW'\n  * AAT\n{/* ACCA */}\nx('US CPA')")).toBe(2)
    expect(namedLines("const x = 'ACCAS'\nconst y = 'aat'")).toBe(0)
  })
})
