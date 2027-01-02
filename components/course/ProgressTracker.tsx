// components/course/ProgressTracker.tsx
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { currentLessonSlugs } from '@/lib/course-display'

// WK1: the page shows the marks in several places (the bar, the list, the button), each with its own reading, and the
// browser tells only OTHER tabs of a change. So a change made here is told to this page too: the marks themselves are
// sent, not read again, so that a mark the device refuses to keep still counts on this page (WK2).
const CHANGED = 'ab-course-progress'
const tellPage = (courseSlug: string, marks: { current: string[] }) => {
  setTimeout(() => window.dispatchEvent(new CustomEvent(CHANGED, { detail: { courseSlug, marks: marks.current } })), 0)
}
// The courses whose newest marks the device refused: what it holds is older than the page, so it is not read again.
const refused = new Set<string>()
const keep = (courseSlug: string, marks: string[]) => {
  try { localStorage.setItem(getKey(courseSlug), JSON.stringify(marks)); refused.delete(courseSlug) } catch { refused.add(courseSlug) }
}

const getKey = (courseSlug: string) => `course_progress_${courseSlug}`

export function useProgress(courseSlug: string, allLessonSlugs: string[]) {
  const [completed, setCompleted] = useState<string[]>([])
  const [mounted, setMounted]     = useState(false)
  const last = useRef<string[]>([]) // the marks after the newest change made here

  useEffect(() => {
    // `cleared`: another tab took the marks away. Else an empty store changes nothing here: where the device refuses to keep
    // the marks, those of this page still count.
    const readMarks = (cleared = false) => {
      if (refused.has(courseSlug)) return
      try {
        const stored = localStorage.getItem(getKey(courseSlug))
        if (!stored && !cleared) return
        // W3-5b (D575): ticks saved under a renamed lesson's old address still count.
        const now = stored ? currentLessonSlugs(courseSlug, JSON.parse(stored)) : []
        setCompleted(before => (before.length === now.length && before.every(s => now.includes(s)) ? before : now))
      } catch { /* silent */ }
    }
    readMarks()
    setMounted(true)
    // MB5G: a lesson marked in another tab counts here at once, and when this page is shown again.
    const other = (e: StorageEvent) => { if (e.key === null || e.key === getKey(courseSlug)) readMarks(true) }
    const shown = () => { if (document.visibilityState === 'visible') readMarks() }
    const back = () => readMarks()
    const here = (e: Event) => {
      const { courseSlug: about, marks } = (e as CustomEvent<{ courseSlug: string; marks: string[] }>).detail
      if (about === courseSlug) setCompleted(before => (before.length === marks.length && before.every(s => marks.includes(s)) ? before : marks))
    }
    window.addEventListener('storage', other)
    window.addEventListener(CHANGED, here)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', shown)
    return () => {
      window.removeEventListener('storage', other)
      window.removeEventListener(CHANGED, here)
      window.removeEventListener('pageshow', back)
      document.removeEventListener('visibilitychange', shown)
    }
  }, [courseSlug])

  const markComplete = useCallback((lessonSlug: string) => {
    setCompleted(prev => {
      last.current = prev
      if (prev.includes(lessonSlug)) return prev
      const next = [...prev, lessonSlug]
      last.current = next
      keep(courseSlug, next)
      return next
    })
    tellPage(courseSlug, last)
  }, [courseSlug])

  const isComplete  = useCallback((s: string) => completed.includes(s), [completed])
  const progressPct = allLessonSlugs.length > 0
    ? Math.round((completed.filter(s => allLessonSlugs.includes(s)).length / allLessonSlugs.length) * 100)
    : 0

  const resetProgress = useCallback(() => {
    try { localStorage.removeItem(getKey(courseSlug)); refused.delete(courseSlug) } catch { refused.add(courseSlug) }
    setCompleted([])
    last.current = []
    tellPage(courseSlug, last)
  }, [courseSlug])

  const resetChapter = useCallback((chapterLessonSlugs: string[]) => {
    setCompleted(prev => {
      const next = prev.filter(s => !chapterLessonSlugs.includes(s))
      last.current = next
      keep(courseSlug, next)
      return next
    })
    tellPage(courseSlug, last)
  }, [courseSlug])

  const resetLesson = useCallback((lessonSlug: string) => {
    setCompleted(prev => {
      const next = prev.filter(s => s !== lessonSlug)
      last.current = next
      keep(courseSlug, next)
      return next
    })
    tellPage(courseSlug, last)
  }, [courseSlug])

  return { completed, markComplete, isComplete, progressPct, mounted, resetProgress, resetChapter, resetLesson }
}

// ── Mark Complete Button ──────────────────────────────────────────────────────

interface MarkCompleteButtonProps {
  courseSlug: string; lessonSlug: string; allLessonSlugs: string[]; nextHref?: string
}

export default function MarkCompleteButton({ courseSlug, lessonSlug, allLessonSlugs, nextHref }: MarkCompleteButtonProps) {
  const { isComplete, markComplete, mounted } = useProgress(courseSlug, allLessonSlugs)
  const [completing, setCompleting] = useState(false)

  if (!mounted) return null
  const done = isComplete(lessonSlug)

  function handleClick() {
    if (completing || done) return
    setCompleting(true)
    markComplete(lessonSlug)
    if (nextHref) {
      setTimeout(() => { window.location.href = nextHref }, 750)
    } else {
      setTimeout(() => setCompleting(false), 750)
    }
  }

  if (done) {
    return (
      <div className="inline-flex items-center gap-2.5 h-12 px-6 rounded-xl text-sm font-bold"
        style={{ background: 'rgba(20,180,163,0.12)', color: '#0b7b71', border: '1.5px solid rgba(20,180,163,0.3)' }}>
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
        </svg>
        Lesson Complete
      </div>
    )
  }

  if (completing) {
    return (
      <div className="inline-flex items-center gap-2.5 h-12 px-7 rounded-xl text-sm font-bold"
        style={{ background: 'linear-gradient(135deg, #0b7b71 0%, #08665e 100%)', color: '#fff', boxShadow: '0 4px 16px rgba(20,180,163,0.4)' }}>
        <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
        Saving...
      </div>
    )
  }

  return (
    <button
      onClick={handleClick}
      className="inline-flex items-center gap-2.5 h-12 px-7 rounded-xl text-sm font-bold transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
      style={{ background: 'linear-gradient(135deg, #C9982A 0%, #c49215 100%)', color: '#0C1A3D', boxShadow: '0 4px 16px rgba(212,160,23,0.35)' }}
    >
      Mark as complete
      {nextHref && (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3" />
        </svg>
      )}
    </button>
  )
}

// ── Course Reset Button (sidebar footer) ──────────────────────────────────────

interface ResetProgressButtonProps { courseSlug: string; allLessonSlugs: string[] }

export function ResetProgressButton({ courseSlug, allLessonSlugs }: ResetProgressButtonProps) {
  const { resetProgress, mounted, completed } = useProgress(courseSlug, allLessonSlugs)
  if (!mounted) return null
  const hasProgress = completed.length > 0

  if (!hasProgress) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'rgba(255,255,255,0.7)' }}>
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
        No progress yet
      </span>
    )
  }

  return (
    <button
      onClick={() => {
        if (window.confirm('Reset all progress for this entire course? This cannot be undone.')) {
          resetProgress()
          window.location.reload()
        }
      }}
      className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all duration-150 hover:-translate-y-0.5"
      style={{ background: 'rgba(244,63,94,0.12)', color: '#be123c', border: '1px solid rgba(244,63,94,0.25)' }}
    >
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
      Course Reset
    </button>
  )
}

// ── Lesson Reset Button (below Ready to continue card) ────────────────────────

interface ResetLessonButtonProps {
  courseSlug: string; lessonSlug: string; allLessonSlugs: string[]
}

export function ResetLessonButton({ courseSlug, lessonSlug, allLessonSlugs }: ResetLessonButtonProps) {
  const { resetLesson, mounted, isComplete } = useProgress(courseSlug, allLessonSlugs)
  if (!mounted) return null
  if (!isComplete(lessonSlug)) return null

  return (
    <button
      onClick={() => {
        if (window.confirm('Mark this lesson as incomplete?')) {
          resetLesson(lessonSlug)
          window.location.reload()
        }
      }}
      className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all duration-150 hover:-translate-y-0.5"
      style={{ background: 'rgba(244,63,94,0.08)', color: '#be123c', border: '1px solid rgba(244,63,94,0.2)' }}
    >
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
      Reset Lesson
    </button>
  )
}

// ── Lesson Status Dot ─────────────────────────────────────────────────────────

interface LessonStatusProps {
  courseSlug: string; lessonSlug: string; allLessonSlugs: string[]; isActive: boolean; lessonNumber: number
}

export function LessonStatusDot({ courseSlug, lessonSlug, allLessonSlugs, isActive, lessonNumber }: LessonStatusProps) {
  const { isComplete, mounted } = useProgress(courseSlug, allLessonSlugs)
  const done = mounted && isComplete(lessonSlug)

  if (done) {
    return (
      <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: '#0b7b71' }}>
        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
        </svg>
      </span>
    )
  }

  return (
    <span
      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[0.6rem] font-bold"
      style={{
        background: isActive ? '#C9982A' : 'rgba(255,255,255,0.08)',
        color:      isActive ? '#0C1A3D' : 'rgba(255,255,255,0.7)',
        border:     isActive ? 'none'    : '1px solid rgba(255,255,255,0.1)',
      }}
    >
      {lessonNumber}
    </span>
  )
}

// ── Course Progress Bar ───────────────────────────────────────────────────────

interface CourseProgressBarProps { courseSlug: string; allLessonSlugs: string[] }

export function CourseProgressBar({ courseSlug, allLessonSlugs }: CourseProgressBarProps) {
  const { progressPct, mounted } = useProgress(courseSlug, allLessonSlugs)
  if (!mounted) return null
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-28 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${progressPct}%`, background: '#C9982A' }} />
      </div>
      <span className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.7)' }}>{progressPct}% done</span>
    </div>
  )
}

// ── Reset Chapter Button ──────────────────────────────────────────────────────

interface ResetChapterButtonProps {
  courseSlug: string; allLessonSlugs: string[]; chapterLessonSlugs: string[]
}

export function ResetChapterButton({ courseSlug, allLessonSlugs, chapterLessonSlugs }: ResetChapterButtonProps) {
  const { resetChapter, mounted, completed } = useProgress(courseSlug, allLessonSlugs)
  if (!mounted) return null
  const chapterHasProgress = chapterLessonSlugs.some(s => completed.includes(s))
  if (!chapterHasProgress) return null

  return (
    <button
      type="button"
      onClick={() => {
        if (window.confirm('Reset progress for this chapter only? Other chapters are not affected.')) {
          resetChapter(chapterLessonSlugs)
          window.location.reload()
        }
      }}
      title="Reset this chapter"
      className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center transition-all duration-150 hover:scale-110"
      style={{ background: 'rgba(244,63,94,0.15)', border: '1px solid rgba(244,63,94,0.25)' }}
    >
      <svg className="w-3 h-3" style={{ color: '#fb7185' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    </button>
  )
}

// ── Position Ring (retained for compatibility) ────────────────────────────────

interface PositionRingProps { current: number; total: number }

export function PositionRing({ current, total }: PositionRingProps) {
  const pct  = total > 0 ? Math.round((current / total) * 100) : 0
  const r    = 16
  const circ = 2 * Math.PI * r
  const dash = (pct / 100) * circ
  return (
    <div className="relative w-10 h-10 shrink-0">
      <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
        <circle cx="20" cy="20" r={r} fill="none" stroke="#C9982A" strokeWidth="3"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[0.6rem] font-bold" style={{ color: '#88671c' }}>
        {pct}%
      </span>
    </div>
  )
}

// ── Reset Chapter Inline Button (content area) ───────────────────────────────

interface ResetChapterInlineButtonProps {
  courseSlug: string
  allLessonSlugs: string[]
  chapterLessonSlugs: string[]
}

export function ResetChapterInlineButton({ courseSlug, allLessonSlugs, chapterLessonSlugs }: ResetChapterInlineButtonProps) {
  const { resetChapter, mounted, completed } = useProgress(courseSlug, allLessonSlugs)
  if (!mounted) return null
  const chapterHasProgress = chapterLessonSlugs.some(s => completed.includes(s))
  if (!chapterHasProgress) return null

  return (
    <button
      onClick={() => {
        if (window.confirm('Reset all lessons in this chapter? Other chapters are not affected.')) {
          resetChapter(chapterLessonSlugs)
          window.location.reload()
        }
      }}
      className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all duration-150 hover:-translate-y-0.5"
      style={{ background: 'rgba(244,63,94,0.08)', color: '#be123c', border: '1px solid rgba(244,63,94,0.2)' }}
    >
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
      Chapter Reset
    </button>
  )
}
