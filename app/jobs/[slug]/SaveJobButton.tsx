'use client'

import { useSavedJobs } from '@/app/jobs/saved/useSavedJobs'

// The listings cards' Save button, on the job page (RJ-1, D472): the same
// hook, the same API and the same stored data — nothing new is kept on the
// visitor's device.

function BookmarkIcon({ saved }: { saved: boolean }) {
  return (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
    </svg>
  )
}

export function SaveJobButton({ jobId, jobTitle, brandColor }: { jobId: string; jobTitle: string; brandColor: string }) {
  const { savedIds, pending, error, toggle } = useSavedJobs()
  const saved = savedIds.has(jobId)
  const busy = pending.has(jobId)

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => toggle(jobId)}
        disabled={busy}
        aria-pressed={saved}
        aria-busy={busy}
        aria-label={saved ? `Saved: remove ${jobTitle} from saved jobs` : `Save ${jobTitle} to saved jobs`}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${saved ? 'border-gold-200 bg-gold-50 text-gold-700' : 'border-slate-200 hover:bg-slate-50'}`}
        style={saved ? undefined : { color: brandColor }}
      >
        <BookmarkIcon saved={saved} />
        <span>{saved ? 'Saved' : 'Save'}</span>
      </button>
      {error && (
        <p role="alert" className="absolute right-0 top-full mt-2 z-10 w-64 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  )
}
