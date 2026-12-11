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
