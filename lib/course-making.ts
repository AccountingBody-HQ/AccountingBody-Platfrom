// What the makings of the course system share on the server (release B3b):
// the ONE way a making's record is kept, held, claimed, paid for and
// cancelled, for the lessons and the assessments. A tool gives its own
// sentences; the writes are the same for both. (The design tool keeps its
// own writes: they also empty texts and close records. The ONE count of a course's AI requests stands beside `call` in
// lib/course-planner/http.ts: `courseRequests`, `countedFor`.)
import { costAdded, type CourseTool } from '@/lib/course-money'
import { Refusal, call, changedOne, claim, db, idleMarker, markerOf } from '@/lib/course-planner/http'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'

/** The sentences a tool says when a making's record is no longer its own. */
export interface MakingWords {
  /** An answer came back to a record that was closed or taken over meanwhile. */
  lost: string
  /** The same, for a PASTED answer (nothing was asked of the platform's AI). */
  pasteLost: string
  /** The record was closed or taken over BEFORE the AI was asked. */
  gone: string
  /** Another press holds the claim. */
  busy: string
  /** The making is closed. */
  over: string
}
export interface MakingJob { id: string; marker: string }

export function makingStore(tool: CourseTool, words: MakingWords) {
  const running = (jobId: string, change: Record<string, unknown>) => db().from('production_jobs').update(change).eq('id', jobId).eq('state', 'running')
  return {
    /** Closes a running making as cancelled, whoever holds a claim; what it cost stays in its record. */
    async cancel(jobId: string): Promise<void> {
      await changedOne(running(jobId, { state: 'cancelled', finished_at: new Date().toISOString(), error_code: 'cancelled' }).select('id'), `${tool}: the making was not cancelled`)
    },
    /** What a paid request cost, ADDED to its record the moment the answer is back; false when it could not be added. */
    paidFor(job: MakingJob, micros: number): Promise<boolean> {
      return costAdded(tool, micros, () => call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost'))
    },
    /** Keeps the making under the claim this call holds and gives the claim back. A record closed or taken over meanwhile is not written. */
    async keep(job: MakingJob, mine: string, making: unknown, pasted = false): Promise<void> {
      const turn = (markerOf(mine) as { turn: number }).turn
      const kept = await changedOne(running(job.id, { steps: [making], error_code: idleMarker(turn + 1) }).eq('error_code', mine).select('id'), `${tool}: the making was not kept`)
      if (!kept) throw new Refusal(409, pasted ? words.pasteLost : words.lost)
    },
    /** Writes the making under the claim this call holds and KEEPS the claim: a request is counted before the AI is asked. */
    async hold(job: MakingJob, mine: string, making: unknown): Promise<void> {
      const held = await changedOne(running(job.id, { steps: [making] }).eq('error_code', mine).select('id'), `${tool}: the making was not held`)
      if (!held) throw new Refusal(409, words.gone)
    },
    /** The claim is the planner's shared one; a busy or closed making says the tool's own sentence. */
    async claim(job: MakingJob): Promise<string> {
      try {
        return await claim(job)
      } catch (error) {
        if (error instanceof Refusal && error.error === PW.stepBusy) throw new Refusal(409, words.busy)
        if (error instanceof Refusal && error.error === PW.makingOver) throw new Refusal(409, words.over)
        throw error
      }
    },
  }
}
