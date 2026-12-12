// Job page display helpers (RJ-1, owner plan D472). Shown text only: stored
// rows are never changed by these helpers.

// Some job boards add a reference tag such as "J-18808-Ljbffr" to the very
// end of a description. It means nothing to a reader, so it is removed from
// the END of the text only (never from the middle).
const TRAILING_BOARD_TAG = /\s*\bJ-\d{3,7}-Ljbffr\s*$/

export function stripTrailingBoardTag(text: string): string {
  return text.replace(TRAILING_BOARD_TAG, '')
}

// The work-mode fact on a job page. Only "remote: yes/no" is stored, so a
// hybrid job used to show "On-site". The importer's own rule
// (lib/ingestion/normalise.ts, saysHybrid) is reused here: the word "hybrid"
// in the title or the location text means hybrid, and a remote job stays
// "Remote".
export type WorkMode = 'Remote' | 'Hybrid' | 'On-site'

export function workModeLabel(job: { location_remote: boolean; title: string; location_text: string }): WorkMode {
  if (job.location_remote) return 'Remote'
  return /\bhybrid\b/.test(`${job.title} ${job.location_text}`.toLowerCase()) ? 'Hybrid' : 'On-site'
}

// ── Description shape (RJ-2) ───────────────────────────────────────────────
// Stored descriptions are plain text, one paragraph per line. These rules give
// that text back its shape on the job page, and are deliberately narrow: a
// line that matches none of them stays an ordinary paragraph, exactly as before.
//   - a section heading: a short line ending in ":" with no sentence inside it
//     (e.g. "What You'll Do:"), or a common heading word on its own line
//     (e.g. "Responsibilities"); shown without the colon;
//   - a list item: a line starting with a bullet ("• ", "- ", "* " …); lines in
//     a row form one list;
//   - a lead label: "Label: rest of the sentence" with a short label that
//     starts with a capital letter; the label is shown in bold.
export type DescriptionItem = { lead: string | null; text: string }
export type DescriptionBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'para'; lead: string | null; text: string }
  | { kind: 'list'; items: DescriptionItem[] }

const HEADING_MAX = 60
const HEADING_WORDS = new Set([
  'about the role', 'about the job', 'about you', 'about us', 'about the company', 'the role', 'the opportunity',
  'responsibilities', 'key responsibilities', 'main responsibilities', 'duties', 'key duties', 'what you will do', "what you'll do",
  'requirements', 'key requirements', 'qualifications', 'skills', 'skills and experience', 'experience',
  'what you will bring', "what you'll bring", 'who you are', 'essential', 'desirable', 'nice to have',
  'benefits', 'what we offer', "what's on offer", 'how to apply',
])
const BULLET = /^(?:[•·▪●◦‣]|[-–*])\s+/
// Small words a title may keep in lower case.
const TITLE_SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'for', 'in', 'of', 'on', 'or', 'our', 'the', 'to', 'with', 'your'])
const LEAD = /^([A-Z][^.:!?]{0,47}):\s+(\S.*)$/

// A lead label is written like a title ("Month-End Close", "Experience"):
// every word but a few small ones starts with a capital, a digit or "&", so a
// sentence that happens to hold a colon stays plain (RJ-3, D478).
function isTitleWords(words: string[]): boolean {
  return words.every(w => TITLE_SMALL_WORDS.has(w) || /^[A-Z0-9&]/.test(w))
}

function splitLead(line: string): DescriptionItem {
  const m = LEAD.exec(line)
  const words = m ? m[1].trim().split(/\s+/) : []
  if (!m || words.length > 7 || !isTitleWords(words)) return { lead: null, text: line }
  return { lead: m[1].trim(), text: m[2] }
}

function headingText(line: string): string | null {
  if (BULLET.test(line)) return null
  const bare = line.replace(/\s*:$/, '')
  if (HEADING_WORDS.has(bare.toLowerCase().replace(/[’‘]/g, "'"))) return bare
  if (line.length <= HEADING_MAX && line.endsWith(':') && !/[.!?:;]/.test(bare) && /[A-Za-z]{2}/.test(bare)) return bare
  return null
}

// A short title-style line with no colon (e.g. "Join Our Global Mission",
// "Employment Terms") is a heading too (RJ-3, D478) — but only when what comes
// next is body text (a line of 60+ characters) or another such heading, so a
// lone short line, or one at the very end, stays a plain paragraph.
const TITLE_MAX = 40
const BODY_MIN = 60

function looksLikeTitle(line: string): boolean {
  if (line.length > TITLE_MAX || BULLET.test(line) || /[.,;:!?…"“”()]/.test(line) || !/^[A-Z]/.test(line)) return false
  const words = line.split(/\s+/)
  return words.length <= 6 && isTitleWords(words)
}

// A line that is only a bullet mark (an empty list item in the source, D477)
// shows nothing.
const BARE_BULLET = /^(?:[•·▪●◦‣]|[-–*])$/

export function describeDescription(text: string): DescriptionBlock[] {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l !== '' && !BARE_BULLET.test(l))
  // From the end: a title-style line is a heading when the next line is body
  // text or another title-style heading.
  const titleHeading: boolean[] = new Array(lines.length).fill(false)
  for (let i = lines.length - 2; i >= 0; i--) {
    const next = lines[i + 1]
    titleHeading[i] = looksLikeTitle(lines[i]) && (next.length >= BODY_MIN || titleHeading[i + 1])
  }
  const blocks: DescriptionBlock[] = []
  lines.forEach((line, i) => {
    const heading = headingText(line) ?? (titleHeading[i] ? line : null)
    if (heading !== null) {
      blocks.push({ kind: 'heading', text: heading })
      return
    }
    if (BULLET.test(line)) {
      const item = splitLead(line.replace(BULLET, ''))
      const last = blocks[blocks.length - 1]
      if (last && last.kind === 'list') last.items.push(item)
      else blocks.push({ kind: 'list', items: [item] })
      return
    }
    blocks.push({ kind: 'para', ...splitLead(line) })
  })
  return blocks
}
