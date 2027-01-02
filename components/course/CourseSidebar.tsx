// components/course/CourseSidebar.tsx
'use client'

import { lessonsBefore } from '@/lib/lesson-numbers'
import { useEffect, useState } from 'react'
import Link from '@/components/QuietLink'
import { LessonStatusDot, ResetProgressButton, ResetChapterButton } from '@/components/course/ProgressTracker'

interface Lesson {
  _id: string
  title: string
  slug: { current: string }
}

interface Chapter {
  _key: string
  chapterTitle: string
  lessons: Lesson[]
}

interface CourseSidebarProps {
  courseSlug: string
  chapters: Chapter[]
  totalLessons: number
  currentLessonSlug: string
  allLessons: string[]
  brandBg?: string
}

export default function CourseSidebar({
  courseSlug,
  chapters,
  totalLessons,
  currentLessonSlug,
  allLessons,
  brandBg = '#081428',
}: CourseSidebarProps) {
  // Remembering open chapters is a convenience: a browser that blocks storage
  // simply starts with the default and remembers nothing. Kept for this tab
  // only (sessionStorage, D633); the old lasting copy is removed.
  const storageKey = `sidebar_open_${courseSlug}`
  const remember = (value: Record<number, boolean>) => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* storage blocked */ }
  }
  // The chapter of this lesson is open, the others are closed.
  const here = chapters.findIndex(ch => ch.lessons?.some(l => l.slug?.current === currentLessonSlug))
  const [openChapters, setOpenChapters] = useState<Record<number, boolean>>(() => Object.fromEntries(chapters.map((_, i) => [i, i === here])))
  // CA1: what this tab remembers is read AFTER the first drawing. Read during it, the browser's list differed from the one
  // the server had sent, and React threw the whole lesson page away and drew it again (error 418), on every lesson once a
  // chapter had been opened or closed. The chapter a learner is in is always shown open when he arrives.
  useEffect(() => {
    const recall = () => {
      try { localStorage.removeItem(storageKey) } catch { /* storage blocked */ }
      let stored: string | null = null
      try { stored = sessionStorage.getItem(storageKey) } catch { /* storage blocked */ }
      if (!stored) return
      try {
        const kept: unknown = JSON.parse(stored)
        if (kept && typeof kept === 'object') setOpenChapters(now => Object.fromEntries(Object.keys(now).map(k => [k, Number(k) === here || (kept as Record<string, unknown>)[k] === true])))
      } catch { /* ignore */ }
    }
    recall()
  }, [storageKey, here])

  const toggle = (i: number) =>
    setOpenChapters(prev => {
      const next = { ...prev, [i]: !prev[i] }
      remember(next)
      return next
    })

  const allOpen = Object.values(openChapters).every(Boolean)
  const toggleAll = () => {
    const next = Object.fromEntries(chapters.map((_, i) => [i, !allOpen]))
    remember(next)
    setOpenChapters(next)
  }

  return (
    <aside
      className="hidden lg:flex flex-col shrink-0 self-stretch"
      style={{
        width: 'clamp(240px, 24vw, 340px)',
        background: brandBg,
        position: 'sticky',
        top: 'calc(4rem + 56px)',
        maxHeight: 'calc(100vh - 4rem - 56px)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.05)' }}>
        <div className="flex items-center justify-between mb-1">
          <p className="text-[0.6rem] font-black uppercase tracking-[0.15em]" style={{ color: '#C9982A' }}>
            Course Content
          </p>
          <button
            onClick={toggleAll}
            className="flex items-center gap-1 px-2 py-1 rounded-lg transition-all hover:opacity-80"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
            title={allOpen ? 'Collapse all chapters' : 'Expand all chapters'}
          >
            <svg
              className="w-3 h-3 transition-transform duration-200"
              style={{ color: 'rgba(212,160,23,0.7)', transform: allOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
            </svg>
            <span className="text-[0.55rem] font-bold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.7)' }}>
              {allOpen ? 'Collapse' : 'Expand'}
            </span>
          </button>
        </div>
        <p className="text-xs" style={{ color: 'rgba(255,255,255,0.7)' }}>
          {chapters.length} chapters · {totalLessons} lessons
        </p>
      </div>

      {/* Chapter list */}
      <div className="flex-1 overflow-y-auto">
        {chapters.map((chapter, ci) => {
          const isOpen = openChapters[ci] !== false
          const chapterLessonSlugs = chapter.lessons?.map(l => l.slug?.current ?? '') ?? []

          return (
            <div key={chapter._key}>
              {/* Chapter header: the chapter's button, and beside it, never inside it, the button that resets the chapter */}
              <div className="flex items-start gap-1 pr-4 mt-1" style={{ background: 'rgba(255,255,255,0.03)', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
              <button
                type="button"
                onClick={() => toggle(ci)}
                aria-expanded={isOpen}
                className="flex-1 min-w-0 flex items-start gap-2 pl-4 py-3 text-left transition-opacity hover:opacity-80"
              >
                <div
                  className="w-5 h-5 rounded flex items-center justify-center text-[0.55rem] font-black shrink-0 mt-0.5"
                  style={{ background: '#C9982A', color: '#0C1A3D' }}
                >
                  {ci + 1}
                </div>
                <p
                  className="text-[0.65rem] font-black uppercase tracking-[0.1em] leading-snug flex-1 min-w-0 text-left"
                  style={{ color: '#C9982A', overflowWrap: 'break-word', wordBreak: 'break-word' }}
                >
                  {chapter.chapterTitle}
                </p>
                  <svg
                    className="w-3 h-3 transition-transform duration-200 shrink-0 ml-1 mt-1"
                    style={{ color: 'rgba(212,160,23,0.5)', transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                  </svg>
              </button>
              <div className="shrink-0 pt-2.5">
                <ResetChapterButton courseSlug={courseSlug} allLessonSlugs={allLessons} chapterLessonSlugs={chapterLessonSlugs} />
              </div>
              </div>

              {/* Lessons */}
              {isOpen && (
                <div className="pb-1">
                  {chapter.lessons?.map((l, li) => {
                    const isActive = l.slug?.current === currentLessonSlug
                    return (
                      <Link
                        key={l._id}
                        href={`/free-courses/${courseSlug}/learn/${l.slug.current}`}
                        className="flex items-start gap-3 pl-5 pr-4 py-2.5 transition-all duration-150"
                        style={{
                          background: isActive ? 'rgba(212,160,23,0.1)' : 'transparent',
                          borderLeft: isActive ? '3px solid #C9982A'    : '3px solid transparent',
                        }}
                      >
                        <div className="mt-0.5 shrink-0">
                          <LessonStatusDot
                            courseSlug={courseSlug}
                            lessonSlug={l.slug.current}
                            allLessonSlugs={allLessons}
                            isActive={isActive}
                            lessonNumber={lessonsBefore(chapters, ci) + li + 1}
                          />
                        </div>
                        <span
                          className="text-sm leading-snug flex-1 min-w-0"
                          style={{
                            color:        isActive ? '#ffffff' : 'rgba(255,255,255,0.55)',
                            fontWeight:   isActive ? 700 : 400,
                            overflowWrap: 'break-word',
                            wordBreak:    'break-word',
                          }}
                        >
                          {l.title}
                        </span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Footer — Course Reset */}
      <div className="px-5 py-3 border-t flex items-center justify-between" style={{ borderColor: 'rgba(255,255,255,0.05)' }}>
        <span className="text-[0.6rem] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.7)' }}>
          Progress
        </span>
        <ResetProgressButton courseSlug={courseSlug} allLessonSlugs={allLessons} />
      </div>
    </aside>
  )
}
