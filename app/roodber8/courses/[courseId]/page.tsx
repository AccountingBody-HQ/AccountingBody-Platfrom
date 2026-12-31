/* eslint-disable @typescript-eslint/no-explicit-any */
'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import AddNotes, { type Place } from '@/components/courses/AddNotes'
import { ANSWER_WAIT_MS, COURSE_MAYBE_DELETED, keepTyped, NO_ANSWER, NoAnswer, refusalOf, Refused, titlesOf, typedTitles, whatFailed } from '@/components/courses/editor-view'
import { COURSE_GONE } from '@/lib/course-kinds'
import StudioTools from '@/components/content-studio/StudioTools'
import FilesStage, { type FileLesson } from '@/components/course-planner/FilesStage'
import { useAsk } from '@/components/content-studio/useAsk'
import {
  ArrowLeft, Trash2, Plus, ChevronDown, ChevronUp,
  ArrowUp, ArrowDown, AlertTriangle, Loader2, BookOpen,
  ExternalLink, Search, X, CheckCircle2,
} from 'lucide-react'

/** CF1: a course of this screen has no lesson that a file could name. One list, so the block is not made anew at every stroke. */
const NO_FILE_LESSONS: readonly FileLesson[] = []

// ── Types ────────────────────────────────────────────────────────────────────

interface ArticleLink {
  id: string; title: string; slug: string
  excerpt?: string; read_time?: number; article_order: number
  published?: boolean
}
interface LessonRow {
  id: string; title: string; slug: string; lesson_order: number
  articles: ArticleLink[]
}
interface ChapterRow {
  id: string; chapter_title: string; chapter_order: number
  lessons: LessonRow[]
}
interface CourseData {
  id: string; title: string; slug: string; description: string
  level: string; status: string; is_featured: boolean
  show_on_sites: string[]; canonical_owner: string; planned?: boolean
}

interface ArticleSearchResult {
  id: string; title: string; slug: string
  excerpt?: string; category_title?: string; read_time?: number; published?: boolean
}

// ── Style constants ───────────────────────────────────────────────────────────

const C = {
  card:    { background: '#0d1424', border: '1px solid #1a2238', borderRadius: 16 },
  input:   { background: '#111827', border: '1px solid #1f2937', borderRadius: 10, color: '#fff' },
  active:  { background: 'rgba(212,160,23,0.12)', border: '1px solid #C9982A', color: '#fff' },
  idle:    { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#94a3b8' },
  danger:  { background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: '#f87171' },
  success: { background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', color: '#10b981' },
  warning: { background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', color: '#f59e0b' },
}

const LEVELS = ['beginner', 'intermediate', 'advanced']
const STATUSES = ['draft', 'published', 'archived']
// One press shows the course to every visitor or takes it away, so it is asked first.
const STATUS_ASKS: Record<string, string> = {
  published: 'Publish this course? Visitors see it within a minute.',
  draft: 'Hide this course from visitors while you work on it? If it is published, it leaves the site within a minute.',
  archived: 'Take this course off the site and put it away? You can publish it again later.',
}
const STATUS_GO: Record<string, string> = { published: 'Yes, publish it', draft: 'Yes, hide it', archived: 'Yes, put it away' }
const SHOW_ON_SITES_OPTIONS = [{ code: 'ab', label: 'AccountingBody' }, { code: 'et', label: 'EthioTax' }]
const CANONICAL_OPTIONS = [{ value: 'accountingbody', label: 'AccountingBody' }, { value: 'ethiotax', label: 'EthioTax' }]

// ── Small helpers ─────────────────────────────────────────────────────────────

function SaveStatus({ saving, saved, error }: { saving?: boolean; saved?: boolean; error?: string }) {
  if (saving) return <Loader2 size={12} className="animate-spin" style={{ color: '#C9982A' }} />
  if (error) return <span className="text-xs" style={{ color: '#f87171' }}>{error}</span>
  if (saved) return <span className="text-xs font-semibold" style={{ color: '#10b981' }}>✓ Saved</span>
  return null
}

function FieldInput({
  label, value, onChange, onBlur, multiline = false, rows = 3, status,
}: {
  label: string; value: string; onChange: (v: string) => void; onBlur?: () => void
  multiline?: boolean; rows?: number; status?: React.ReactNode
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#8a98b3' }}>{label}</p>
        {status}
      </div>
      {multiline ? (
        <textarea
          aria-label={label}
          rows={rows}
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          className="w-full px-3 py-2 text-sm resize-none focus:outline-none"
          style={C.input}
        />
      ) : (
        <input
          aria-label={label}
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          className="w-full px-3 py-2 text-sm focus:outline-none"
          style={C.input}
        />
      )}
    </div>
  )
}

function ConfirmModal({
  title, message, onConfirm, onCancel, loading,
}: {
  title: string; message: string
  onConfirm: () => void; onCancel: () => void; loading?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-label={title} onKeyDown={e => { if (e.key === 'Escape' && !loading) onCancel() }}
      style={{ background: 'rgba(0,0,0,0.7)' }}>
      <div className="rounded-2xl p-6 max-w-md w-full mx-4" style={C.card}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(239,68,68,0.12)' }}>
            <AlertTriangle size={18} style={{ color: '#f87171' }} />
          </div>
          <h3 className="text-white font-bold text-base">{title}</h3>
        </div>
        <p className="text-sm mb-6" style={{ color: '#94a3b8' }}>{message}</p>
        <div className="flex gap-3 justify-end">
          <button autoFocus onClick={onCancel} disabled={loading}
            className="px-5 py-2 rounded-xl text-sm font-semibold"
            style={C.idle}>
            Cancel
          </button>
          <button onClick={onConfirm} disabled={loading}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold"
            style={{ background: '#dc2626', color: '#fff' }}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Article search panel ──────────────────────────────────────────────────────

function ArticleSearchPanel({ onSelect }: { onSelect: (article: ArticleSearchResult) => void }) {
  const [query, setQuery]       = useState('')
  const [results, setResults]   = useState<ArticleSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  useEffect(() => {
    setSearchError('')
    if (!query.trim()) { setResults([]); return }
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await adminFetch(`/api/roodber8/articles/search?q=${encodeURIComponent(query)}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        setResults(data.articles ?? [])
      } catch (e: unknown) {
        setResults([])
        setSearchError(e instanceof Error ? e.message : 'The notes could not be searched just now. Please try again.')
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: '#111827', border: '1px solid #1f2937' }}>
        <Search size={13} style={{ color: '#8a98b3' }} />
        <input
          aria-label="Search notes to add"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search notes by title"
          className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
        />
        {searching && <Loader2 size={13} className="animate-spin" style={{ color: '#C9982A' }} />}
      </div>

      {query.trim() && !searching && results.length === 0 && (
        <p className="text-xs mt-2 px-1" style={{ color: '#8a98b3' }}>{searchError || 'No note has these words in its title.'}</p>
      )}

      {results.length > 0 && (
        <div className="mt-2 rounded-xl border overflow-hidden" style={{ borderColor: '#1f2937' }}>
          {results.map(a => (
            <button
              key={a.id}
              onClick={() => { onSelect(a); setQuery(''); setResults([]) }}
              className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left border-b last:border-0 hover:bg-white/[0.03] transition-colors"
              style={{ borderColor: '#1f2937' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{a.title}{a.published === false && <span style={{ color: '#f59e0b' }}> (not published)</span>}</p>
                <p className="text-xs truncate" style={{ color: '#8a98b3' }}>
                  {a.category_title ?? ''}{a.category_title && a.read_time ? ' · ' : ''}{a.read_time ? `${a.read_time} min` : ''}
                </p>
              </div>
              <Plus size={13} style={{ color: '#C9982A' }} className="shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Chapter card ───────────────────────────────────────────────────────────────

function ChapterCard({
  chapter, index, totalChapters,
  onMoveChapter, onDeleteChapter, onTitleChange, onTitleBlurSave,
  onAddLesson, onMoveLesson, onDeleteLesson,
  onLessonTitleChange, onLessonTitleBlurSave,
  onAddArticle, onRemoveArticle, onMoveArticle,
}: {
  chapter: ChapterRow; index: number; totalChapters: number
  onMoveChapter: (dir: -1 | 1) => void
  onDeleteChapter: () => void
  onTitleChange: (title: string) => void
  onTitleBlurSave: (title: string) => void
  /** `press`: the key of this press, the same until an answer came. */
  onAddLesson: (title: string, press: string) => Promise<void>
  onMoveLesson: (lessonId: string, dir: -1 | 1) => void
  onDeleteLesson: (lessonId: string) => void
  onLessonTitleChange: (lessonId: string, title: string) => void
  onLessonTitleBlurSave: (lessonId: string, title: string) => void
  onAddArticle: (lessonId: string, article: ArticleSearchResult) => void
  onRemoveArticle: (lessonId: string, articleId: string) => void
  onMoveArticle: (lessonId: string, articleId: string, dir: -1 | 1) => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [expandedLessons, setExpandedLessons] = useState<Set<string>>(new Set())
  const [confirmDeleteLesson, setConfirmDeleteLesson] = useState<string | null>(null)
  const [addLessonOpen, setAddLessonOpen] = useState(false)
  const [newLessonTitle, setNewLessonTitle] = useState('')
  const [addingLesson, setAddingLesson] = useState(false)
  /** The key of this new lesson: another title, or a lesson that was added, is another press. */
  const press = useRef('')

  function toggleExpanded(lessonId: string) {
    setExpandedLessons(prev => {
      const next = new Set(prev)
      if (next.has(lessonId)) next.delete(lessonId)
      else next.add(lessonId)
      return next
    })
  }

  async function handleConfirmAddLesson() {
    if (!newLessonTitle.trim()) return
    setAddingLesson(true)
    try {
      await onAddLesson(newLessonTitle.trim(), press.current)
      setNewLessonTitle('')
      setAddLessonOpen(false)
    } catch {
      // Already said above the course; the typed title stays in its box.
    } finally {
      setAddingLesson(false)
    }
  }

  return (
    <div className="rounded-2xl border overflow-hidden" style={C.card}>
      {confirmDelete && (
        <ConfirmModal
          title="Delete this chapter?"
          message={`"${chapter.chapter_title}" and all ${chapter.lessons.length} lesson${chapter.lessons.length !== 1 ? 's' : ''} inside it will be deleted. A copy is kept in the Recycle bin for 90 days.`}
          onConfirm={() => { onDeleteChapter(); setConfirmDelete(false) }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {confirmDeleteLesson && (
        <ConfirmModal
          title="Delete this lesson?"
          message="This lesson and its links to notes will be deleted. A copy is kept in the Recycle bin for 90 days."
          onConfirm={() => { onDeleteLesson(confirmDeleteLesson); setConfirmDeleteLesson(null) }}
          onCancel={() => setConfirmDeleteLesson(null)}
        />
      )}

      {/* Chapter header */}
      <div className="flex items-center gap-1 sm:gap-3 px-4 py-3 border-b" style={{ background: '#111827', borderColor: '#1a2238' }}>
        <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
          style={{ background: '#C9982A', color: '#0C1A3D' }}>
          {index + 1}
        </span>
        <input
          type="text"
          aria-label="Chapter title"
          maxLength={300}
          value={chapter.chapter_title}
          onChange={e => onTitleChange(e.target.value)}
          onBlur={e => onTitleBlurSave(e.target.value)}
          className="flex-1 min-w-0 h-8 px-2 text-sm font-semibold focus:outline-none"
          style={C.input}
        />
        <button aria-label="Move the chapter up" onClick={() => onMoveChapter(-1)} disabled={index === 0}
          className="p-1.5 disabled:opacity-20 transition-colors" style={{ color: '#8a98b3' }}>
          <ArrowUp size={14} />
        </button>
        <button aria-label="Move the chapter down" onClick={() => onMoveChapter(1)} disabled={index === totalChapters - 1}
          className="p-1.5 disabled:opacity-20 transition-colors" style={{ color: '#8a98b3' }}>
          <ArrowDown size={14} />
        </button>
        <button aria-label="Delete the chapter" onClick={() => setConfirmDelete(true)} className="p-1.5 transition-colors" style={{ color: '#f87171' }}>
          <Trash2 size={14} />
        </button>
      </div>

      {/* Lessons */}
      <div className="divide-y" style={{ borderColor: '#1a2238' }}>
        {chapter.lessons.length === 0 ? (
          <p className="text-xs px-4 py-3 italic" style={{ color: '#8a98b3' }}>No lessons yet.</p>
        ) : (
          chapter.lessons.map((lesson, li) => {
            const expanded = expandedLessons.has(lesson.id)
            return (
              <div key={lesson.id} className="px-4 py-3">
                {/* On a phone the title has a line of its own and the controls stand under it: none is cut off. */}
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <span className="text-xs w-5 shrink-0" style={{ color: '#8a98b3' }}>{li + 1}.</span>
                  <input
                    type="text"
                    aria-label="Lesson title"
                    maxLength={300}
                    value={lesson.title}
                    onChange={e => onLessonTitleChange(lesson.id, e.target.value)}
                    onBlur={e => onLessonTitleBlurSave(lesson.id, e.target.value)}
                    className="flex-1 min-w-[11rem] sm:min-w-0 h-8 px-2 text-sm focus:outline-none"
                    style={C.input}
                  />
                  <div className="flex items-center gap-1 shrink-0 ml-7 sm:ml-0">
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-lg shrink-0"
                    style={{ background: 'rgba(59,130,246,0.1)', color: '#60a5fa' }}>
                    {lesson.articles.length} note{lesson.articles.length !== 1 ? 's' : ''}
                  </span>
                  <button aria-label="Move the lesson up" onClick={() => onMoveLesson(lesson.id, -1)} disabled={li === 0}
                    className="p-1.5 disabled:opacity-20 transition-colors" style={{ color: '#8a98b3' }}>
                    <ArrowUp size={13} />
                  </button>
                  <button aria-label="Move the lesson down" onClick={() => onMoveLesson(lesson.id, 1)} disabled={li === chapter.lessons.length - 1}
                    className="p-1.5 disabled:opacity-20 transition-colors" style={{ color: '#8a98b3' }}>
                    <ArrowDown size={13} />
                  </button>
                  <button aria-label="Delete the lesson" onClick={() => setConfirmDeleteLesson(lesson.id)} className="p-1.5 transition-colors" style={{ color: '#f87171' }}>
                    <X size={14} />
                  </button>
                  <button aria-label="Show or hide the notes of the lesson" aria-expanded={expanded} onClick={() => toggleExpanded(lesson.id)} className="p-1.5 transition-colors" style={{ color: '#8a98b3' }}>
                    {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  </div>
                </div>

                {expanded && (
                  <div className="pl-7 mt-2">
                    {lesson.articles.length === 0 ? (
                      <p className="text-xs italic" style={{ color: '#8a98b3' }}>No notes yet. Search below to add one.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {lesson.articles.map((article, ai) => (
                          <div key={article.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                            <span className="text-xs flex-1 truncate text-white">{article.title}</span>
                            {article.published === false && <span className="text-xs shrink-0" style={{ color: '#f59e0b' }}>Not published</span>}
                            {article.read_time != null && (
                              <span className="text-xs shrink-0" style={{ color: '#8a98b3' }}>{article.read_time} min</span>
                            )}
                            <button aria-label="Move the note up" onClick={() => onMoveArticle(lesson.id, article.id, -1)} disabled={ai === 0}
                              className="p-1.5 disabled:opacity-20 transition-colors shrink-0" style={{ color: '#8a98b3' }}>
                              <ArrowUp size={12} />
                            </button>
                            <button aria-label="Move the note down" onClick={() => onMoveArticle(lesson.id, article.id, 1)} disabled={ai === lesson.articles.length - 1}
                              className="p-1.5 disabled:opacity-20 transition-colors shrink-0" style={{ color: '#8a98b3' }}>
                              <ArrowDown size={12} />
                            </button>
                            <button aria-label="Remove the note from the lesson" onClick={() => onRemoveArticle(lesson.id, article.id)}
                              className="p-1.5 transition-colors shrink-0" style={{ color: '#f87171' }}>
                              <X size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <ArticleSearchPanel onSelect={article => onAddArticle(lesson.id, article)} />
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Add lesson */}
      <div className="px-4 py-3 border-t" style={{ borderColor: '#1a2238' }}>
        {addLessonOpen ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newLessonTitle}
              maxLength={300}
              onChange={e => { press.current = crypto.randomUUID(); setNewLessonTitle(e.target.value) }}
              aria-label="Title of the new lesson"
              placeholder="Lesson title"
              className="flex-1 min-w-0 h-9 px-3 text-sm focus:outline-none"
              style={C.input}
              autoFocus
            />
            <button onClick={handleConfirmAddLesson} disabled={addingLesson || !newLessonTitle.trim()}
              className="h-9 px-4 rounded-lg text-xs font-bold disabled:opacity-40"
              style={{ background: '#C9982A', color: '#0C1A3D' }}>
              {addingLesson ? <Loader2 size={13} className="animate-spin" /> : 'Confirm'}
            </button>
            <button onClick={() => { setAddLessonOpen(false); setNewLessonTitle('') }}
              className="h-9 px-4 rounded-lg text-xs font-semibold" style={C.idle}>
              Cancel
            </button>
          </div>
        ) : (
          <button onClick={() => setAddLessonOpen(true)}
            className="text-xs font-bold px-3 py-2 rounded-lg"
            style={{ background: 'rgba(212,160,23,0.08)', border: '1px solid #C9982A', color: '#C9982A' }}>
            + Add Lesson
          </button>
        )}
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function CourseEditorPage() {
  const params   = useParams()
  const router   = useRouter()
  const courseId = params.courseId as string

  const [course, setCourse]     = useState<CourseData | null>(null)
  const [chapters, setChapters] = useState<ChapterRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')

  const [titleDraft, setTitleDraft] = useState('')
  const [descDraft, setDescDraft]   = useState('')

  const [metaSaving, setMetaSaving] = useState<Record<string, boolean>>({})
  const [metaSaved, setMetaSaved]   = useState<Record<string, boolean>>({})
  const [metaError, setMetaError]   = useState<Record<string, string>>({})

  const [addingChapter, setAddingChapter] = useState(false)
  /** The key of the next "Add Chapter": kept until an answer came, so that pressing again can never add it twice. */
  const chapterPress = useRef('')
  useEffect(() => { chapterPress.current = crypto.randomUUID() }, [])
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState(false)
  const [deletingCourse, setDeletingCourse] = useState(false)
  const [deleteCourseError, setDeleteCourseError] = useState('')
  const [notesHeld, setNotesHeld] = useState(false)
  // CF1: a file chosen or a name typed in the files block is held like any other unsaved thing.
  const [filesHeld, setFilesHeld] = useState(false)
  const [savedLevel, setSavedLevel] = useState('')
  // The titles of chapters and lessons as they are saved: leaving a box without a change saves nothing.
  const [savedTitles, setSavedTitles] = useState(() => new Map<string, string>())
  const titlesNow = useRef(savedTitles)
  const keepTitles = useCallback((titles: Map<string, string>) => { titlesNow.current = titles; setSavedTitles(titles) }, [])
  const titleSaved = (id: string, title: string) => keepTitles(new Map(titlesNow.current).set(id, title))
  // One change after the other, in the order of the presses: an older choice never lands on a newer one.
  const line = useRef<Promise<unknown>>(Promise.resolve())
  /** Presses whose answer has not come yet: leaving now would lose those behind the first. */
  const [waiting, setWaiting] = useState(0)
  const holds = notesHeld || filesHeld || waiting > 0 || typedTitles(chapters, savedTitles).size > 0 || (course !== null && (titleDraft.trim() !== course.title.trim() || descDraft.trim() !== course.description.trim()))
  const { askLeave, askAct, question, questionAt } = useAsk(holds)

  // The page as it is saved: read again after many notes were added, and after a change that failed. Quietly: the page stays.
  // Answers whether it could be read: only then may the page say that it shows what is saved. "back" names a title that was refused.
  const fetchCourse = useCallback(async (quiet = false, back?: string): Promise<boolean> => {
    if (!quiet) setLoading(true)
    setLoadError('')
    try {
      const res = await adminFetch(`/api/roodber8/courses/${courseId}`, { signal: AbortSignal.timeout(ANSWER_WAIT_MS) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'This course could not be read just now. Please try again.')
      setCourse(data.course)
      // A level that is none of the three (a qualification's own) stays on offer after another is chosen.
      if (!quiet) setSavedLevel(data.course.level)
      // What is being typed is kept when the page is only read again: the titles of chapters and lessons, the course's own title and its description.
      const read = (data.chapters ?? []) as ChapterRow[], before = titlesNow.current
      setChapters(shown => quiet ? keepTyped(shown, read, before, back) : read)
      keepTitles(titlesOf(read))
      // CS8: the chapter of a press whose answer was lost is on the page now: the next press adds another one.
      if (read.some(ch => ch.id === chapterPress.current)) chapterPress.current = crypto.randomUUID()
      if (!quiet) { setTitleDraft(data.course.title); setDescDraft(data.course.description ?? '') }
      return true
    } catch (e: any) {
      if (!quiet) setLoadError(e.message)
      return false
    } finally {
      setLoading(false)
    }
  }, [courseId, keepTitles])

  useEffect(() => { fetchCourse() }, [fetchCourse])

  /** Reads the course again behind every press that still waits, so that an older state never lands on a newer choice. */
  function readAgain(back?: string): Promise<boolean> {
    const read = line.current.then(() => fetchCourse(true, back))
    line.current = read.catch(() => {})
    return read
  }

  /** A change that failed: the page shows again what is saved, and what is said fits what could be read. */
  async function changeFailed(e: unknown, title?: string) {
    // A title that was refused goes back to the saved one; one that may be saved, or could not be, stays in its box.
    setActionError(whatFailed(e, await readAgain(e instanceof Refused ? title : undefined)))
  }

  function patchAction(action: string, extra: Record<string, unknown> = {}) {
    setActionError('')
    setWaiting(n => n + 1)
    const sent = line.current.then(async () => {
      const res = await adminFetch(`/api/roodber8/courses/${courseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
        signal: AbortSignal.timeout(ANSWER_WAIT_MS),
      }).catch(() => { throw new NoAnswer(NO_ANSWER) })
      if (!res.ok) throw refusalOf(res)
      return res.json()
    })
    line.current = sent.catch(() => {}).then(() => setWaiting(n => n - 1))
    return sent
  }

  // ── Metadata save ──────────────────────────────────────────────────────
  async function saveMetadata(fieldKey: string, patch: Partial<CourseData>, before: CourseData) {
    setMetaSaving(s => ({ ...s, [fieldKey]: true }))
    setMetaError(e => ({ ...e, [fieldKey]: '' }))
    try {
      await patchAction('update_metadata', patch)
      setMetaSaved(s => ({ ...s, [fieldKey]: true }))
      setTimeout(() => setMetaSaved(s => ({ ...s, [fieldKey]: false })), 2000)
    } catch (e: any) {
      // The choice goes back to what is saved, whatever that is by now: the course is read again. A typed text stays in its box.
      const read = await readAgain()
      if (!read) {
        const old = Object.fromEntries(Object.keys(patch).map(k => [k, before[k as keyof CourseData]])) as Partial<CourseData>
        setCourse(c => c ? { ...c, ...old } : c)
      }
      setMetaError(err => ({ ...err, [fieldKey]: whatFailed(e, read) }))
    } finally {
      setMetaSaving(s => ({ ...s, [fieldKey]: false }))
    }
  }

  function updateCourseField(patch: Partial<CourseData>, fieldKey: string) {
    if (!course || Object.entries(patch).every(([k, v]) => JSON.stringify(course[k as keyof CourseData]) === JSON.stringify(v))) return
    setCourse({ ...course, ...patch })
    void saveMetadata(fieldKey, patch, course)
  }

  // ── Chapter handlers ───────────────────────────────────────────────────
  async function handleAddChapter() {
    setAddingChapter(true)
    try {
      const data = await patchAction('add_chapter', { press: chapterPress.current })
      chapterPress.current = crypto.randomUUID()
      titleSaved(data.chapter.id, data.chapter.chapter_title)
      setChapters(prev => prev.some(ch => ch.id === data.chapter.id) ? prev : [...prev, { ...data.chapter, lessons: [] }])
    } catch (e: any) {
      await changeFailed(e)
    } finally {
      setAddingChapter(false)
    }
  }

  function updateChapterTitleLocal(chapterId: string, title: string) {
    setChapters(prev => prev.map(ch => ch.id === chapterId ? { ...ch, chapter_title: title } : ch))
  }

  async function saveChapterTitle(chapterId: string, title: string) {
    if (titlesNow.current.get(chapterId) === title) return
    try {
      await patchAction('update_chapter', { chapterId, chapter_title: title })
      const saved = title.trim()
      titleSaved(chapterId, saved)
      setChapters(prev => prev.map(ch => ch.id === chapterId && ch.chapter_title === title ? { ...ch, chapter_title: saved } : ch))
    } catch (e: any) {
      await changeFailed(e, chapterId)
    }
  }

  async function handleMoveChapter(index: number, direction: -1 | 1) {
    const newIndex = index + direction
    if (newIndex < 0 || newIndex >= chapters.length) return
    const reordered = [...chapters]
    ;[reordered[index], reordered[newIndex]] = [reordered[newIndex], reordered[index]]
    setChapters(reordered)
    try {
      await patchAction('reorder_chapters', { orderedIds: reordered.map(ch => ch.id) })
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  async function handleDeleteChapter(chapterId: string) {
    try {
      await patchAction('delete_chapter', { chapterId })
      setChapters(prev => prev.filter(ch => ch.id !== chapterId))
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  // ── Lesson handlers ────────────────────────────────────────────────────
  function updateLessonTitleLocal(chapterId: string, lessonId: string, title: string) {
    setChapters(prev => prev.map(ch => ch.id !== chapterId ? ch : {
      ...ch, lessons: ch.lessons.map(l => l.id === lessonId ? { ...l, title } : l),
    }))
  }

  async function saveLessonTitle(lessonId: string, title: string) {
    if (titlesNow.current.get(lessonId) === title) return
    try {
      await patchAction('update_lesson', { lessonId, title })
      const saved = title.trim()
      titleSaved(lessonId, saved)
      setChapters(prev => prev.map(ch => ({ ...ch, lessons: ch.lessons.map(l => l.id === lessonId && l.title === title ? { ...l, title: saved } : l) })))
    } catch (e: any) {
      await changeFailed(e, lessonId)
    }
  }

  async function handleAddLesson(chapterId: string, title: string, press: string) {
    const data = await patchAction('add_lesson', { chapterId, title, press }).catch(async (e: unknown) => { await changeFailed(e); throw e })
    titleSaved(data.lesson.id, data.lesson.title)
    setChapters(prev => prev.map(ch => ch.id === chapterId && !ch.lessons.some(l => l.id === data.lesson.id)
      ? { ...ch, lessons: [...ch.lessons, { ...data.lesson, articles: [] }] }
      : ch))
  }

  async function handleDeleteLesson(chapterId: string, lessonId: string) {
    try {
      await patchAction('delete_lesson', { lessonId })
      setChapters(prev => prev.map(ch => ch.id === chapterId
        ? { ...ch, lessons: ch.lessons.filter(l => l.id !== lessonId) }
        : ch))
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  async function handleMoveLesson(chapterId: string, lessonId: string, direction: -1 | 1) {
    const chapter = chapters.find(ch => ch.id === chapterId)
    if (!chapter) return
    const idx = chapter.lessons.findIndex(l => l.id === lessonId)
    const newIdx = idx + direction
    if (idx === -1 || newIdx < 0 || newIdx >= chapter.lessons.length) return
    const lessons = [...chapter.lessons]
    ;[lessons[idx], lessons[newIdx]] = [lessons[newIdx], lessons[idx]]
    setChapters(prev => prev.map(ch => ch.id === chapterId ? { ...ch, lessons } : ch))
    try {
      await patchAction('reorder_lessons', { chapterId, orderedIds: lessons.map(l => l.id) })
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  // ── Article handlers ───────────────────────────────────────────────────
  async function handleAddArticle(chapterId: string, lessonId: string, article: ArticleSearchResult) {
    try {
      await patchAction('add_article', { lessonId, articleId: article.id })
      setChapters(prev => prev.map(ch => ch.id !== chapterId ? ch : {
        ...ch,
        lessons: ch.lessons.map(l => l.id !== lessonId ? l : {
          ...l,
          articles: [...l.articles, {
            id: article.id, title: article.title, slug: article.slug,
            excerpt: article.excerpt, read_time: article.read_time, published: article.published,
            article_order: l.articles.length + 1,
          }],
        }),
      }))
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  async function handleRemoveArticle(chapterId: string, lessonId: string, articleId: string) {
    try {
      await patchAction('remove_article', { lessonId, articleId })
      setChapters(prev => prev.map(ch => ch.id !== chapterId ? ch : {
        ...ch,
        lessons: ch.lessons.map(l => l.id !== lessonId ? l : { ...l, articles: l.articles.filter(a => a.id !== articleId) }),
      }))
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  async function handleMoveArticle(chapterId: string, lessonId: string, articleId: string, direction: -1 | 1) {
    const chapter = chapters.find(ch => ch.id === chapterId)
    const lesson = chapter?.lessons.find(l => l.id === lessonId)
    if (!lesson) return
    const idx = lesson.articles.findIndex(a => a.id === articleId)
    const newIdx = idx + direction
    if (idx === -1 || newIdx < 0 || newIdx >= lesson.articles.length) return
    const articles = [...lesson.articles]
    ;[articles[idx], articles[newIdx]] = [articles[newIdx], articles[idx]]
    setChapters(prev => prev.map(ch => ch.id !== chapterId ? ch : {
      ...ch,
      lessons: ch.lessons.map(l => l.id !== lessonId ? l : { ...l, articles }),
    }))
    try {
      await patchAction('reorder_articles', { lessonId, orderedIds: articles.map(a => a.id) })
    } catch (e: any) {
      await changeFailed(e)
    }
  }

  // ── Many notes at once ──
  /** Null when the notes were added; else what to say in the panel. */
  async function handleAddNotes(articleIds: string[], place: Place, press: string): Promise<string | null> {
    try {
      await patchAction('add_notes', { articleIds, place, press })
    } catch (e: unknown) {
      return whatFailed(e, await readAgain())
    }
    if (!await readAgain()) setActionError('The notes were added. The course could not be read again: reload the page to see them.')
    return null
  }

  // ── Delete course ──────────────────────────────────────────────────────
  async function handleDeleteCourse() {
    setDeletingCourse(true); setDeleteCourseError('')
    try {
      const res = await adminFetch(`/api/roodber8/courses/${courseId}`, { method: 'DELETE', signal: AbortSignal.timeout(ANSWER_WAIT_MS) }).catch(() => { throw new NoAnswer(COURSE_MAYBE_DELETED) })
      if (!res.ok) throw refusalOf(res, COURSE_MAYBE_DELETED)
      router.push('/roodber8/courses')
    } catch (e: any) {
      setDeleteCourseError(e.message)
      setConfirmDeleteCourse(false)
    } finally {
      setDeletingCourse(false)
    }
  }

  // ── Loading / error states ─────────────────────────────────────────────
  if (loading) {
    return (
      <div className="p-4 sm:p-8 flex items-center justify-center min-h-64">
        <Loader2 size={28} className="animate-spin" style={{ color: '#C9982A' }} />
      </div>
    )
  }

  if (loadError || !course) {
    return (
      <div className="p-4 sm:p-8">
        <Link href="/roodber8/courses"
          className="flex items-center gap-2 text-sm font-semibold mb-6"
          style={{ color: '#8a98b3' }}>
          <ArrowLeft size={15} /> Back to Courses
        </Link>
        <div className="rounded-2xl p-6" style={C.danger}>
          <p className="text-inherit font-bold mb-1">This course cannot be shown</p>
          <p className="text-inherit text-sm">{loadError || COURSE_GONE}</p>
        </div>
      </div>
    )
  }

  if (course.planned) {
    return (
      <div className="p-4 sm:p-8">
        <h1 className="text-xl font-bold text-white mb-2 break-words">{course.title}</h1>
        <p className="text-sm mb-4" style={{ color: '#94a3b8' }}>This course is planned in the Course Planner, and is changed there.</p>
        <div className="flex gap-4 flex-wrap text-sm font-semibold">
          <Link href={`/roodber8/course-planner?course=${course.id}`} style={{ color: '#C9982A' }}>Open it in the planner</Link>
          <Link href="/roodber8/courses" style={{ color: '#94a3b8' }}>Back to Courses</Link>
        </div>
      </div>
    )
  }

  // ── Derived values ─────────────────────────────────────────────────────
  const totalLessons = chapters.reduce((sum, ch) => sum + ch.lessons.length, 0)
  const totalArticles = chapters.reduce((sum, ch) => sum + ch.lessons.reduce((s, l) => s + l.articles.length, 0), 0)

  const checks = [
    { label: 'Has title', pass: !!course.title.trim() },
    { label: 'At least 1 chapter', pass: chapters.length > 0 },
    { label: 'All chapters have at least 1 lesson', pass: chapters.length > 0 && chapters.every(ch => ch.lessons.length > 0) },
    { label: 'All lessons have at least 1 note', pass: chapters.length > 0 && chapters.every(ch => ch.lessons.length > 0 && ch.lessons.every(l => l.articles.length > 0)) },
  ]
  const issueCount = checks.filter(c => !c.pass).length

  return (
    <div className="p-4 sm:p-8 max-w-6xl">
      <StudioTools base="/roodber8" current="courses" unsaved={holds} ask={askLeave} />
      {question}

      {confirmDeleteCourse && (
        <ConfirmModal
          title="Delete this course?"
          message={`"${course.title}" and all ${chapters.length} chapter${chapters.length !== 1 ? 's' : ''} and lesson${totalLessons !== 1 ? 's' : ''} will be deleted. A copy is kept in the Recycle bin for 90 days. A course that has files for its learners is deleted only after its files.`}
          onConfirm={handleDeleteCourse}
          onCancel={() => setConfirmDeleteCourse(false)}
          loading={deletingCourse}
        />
      )}

      <Link href="/roodber8/courses"
        className="flex items-center gap-2 text-sm font-semibold mb-6 w-fit"
        style={{ color: '#8a98b3' }}>
        <ArrowLeft size={15} /> Back to Courses
      </Link>

      <h2 className="text-xl font-bold text-white mb-4 break-words">{course.title}</h2>

      <div role="alert">
        {actionError && <p className="rounded-xl px-4 py-3 mb-4 text-sm" style={C.danger}>{actionError}</p>}
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:items-start">

        {/* ── Left panel ── */}
        <div className="w-full lg:w-auto lg:flex-1 min-w-0 space-y-6">

          {/* Metadata editor */}
          <div className="rounded-2xl border p-6 space-y-4" style={C.card}>
            <h2 className="text-lg font-bold text-white">Course Details</h2>

            <FieldInput
              label="Title"
              value={titleDraft}
              onChange={setTitleDraft}
              onBlur={() => { if (titleDraft.trim() === course.title.trim()) setMetaError(e => ({ ...e, title: '' })); else if (titleDraft.trim()) updateCourseField({ title: titleDraft.trim() }, 'title'); else setMetaError(e => ({ ...e, title: 'The course needs a title.' })) }}
              status={<SaveStatus saving={metaSaving.title} saved={metaSaved.title} error={metaError.title} />}
            />

            <FieldInput
              label="Description"
              value={descDraft}
              onChange={setDescDraft}
              onBlur={() => { if (descDraft.trim() !== course.description.trim()) updateCourseField({ description: descDraft.trim() }, 'description') }}
              multiline rows={3}
              status={<SaveStatus saving={metaSaving.description} saved={metaSaved.description} error={metaError.description} />}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#8a98b3' }}>Level</p>
                <SaveStatus saving={metaSaving.level} saved={metaSaved.level} error={metaError.level} />
              </div>
              <div className="flex gap-2">
                {[...LEVELS, ...(savedLevel && !LEVELS.includes(savedLevel.toLowerCase()) ? [savedLevel] : [])].map(l => (
                  <button key={l} aria-pressed={course.level.toLowerCase() === l.toLowerCase()} onClick={() => updateCourseField({ level: l }, 'level')}
                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all"
                    style={course.level.toLowerCase() === l.toLowerCase() ? C.active : C.idle}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#8a98b3' }}>Status</p>
                <SaveStatus saving={metaSaving.status} saved={metaSaved.status} error={metaError.status} />
              </div>
              <div className="flex gap-2">
                {STATUSES.map(s => (
                  <button key={s} aria-pressed={course.status === s} onClick={e => { if (s !== course.status) askAct(() => updateCourseField({ status: s }, 'status'), e.currentTarget, { text: STATUS_ASKS[s], go: STATUS_GO[s], stay: 'Leave it as it is' }, 'status') }}
                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all"
                    style={course.status === s
                      ? (s === 'published' ? C.success : s === 'draft' ? C.active : C.idle)
                      : C.idle}>
                    {s}
                  </button>
                ))}
              </div>
              {questionAt('status') && <div className="mt-3">{questionAt('status')}</div>}
            </div>


            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#8a98b3' }}>Show it on</p>
                <SaveStatus saving={metaSaving.show_on_sites} saved={metaSaved.show_on_sites} error={metaError.show_on_sites} />
              </div>
              <div className="flex gap-2">
                {SHOW_ON_SITES_OPTIONS.map(site => (
                  <button key={site.code} aria-pressed={course.show_on_sites.includes(site.code)}
                    onClick={() => {
                      const next = course.show_on_sites.includes(site.code)
                        ? course.show_on_sites.filter(s => s !== site.code)
                        : [...course.show_on_sites, site.code]
                      updateCourseField({ show_on_sites: next }, 'show_on_sites')
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold transition-all"
                    style={course.show_on_sites.includes(site.code) ? C.active : C.idle}>
                    {site.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#8a98b3' }}>Which site should Google show?</p>
                <SaveStatus saving={metaSaving.canonical_owner} saved={metaSaved.canonical_owner} error={metaError.canonical_owner} />
              </div>
              <div className="flex gap-2">
                {CANONICAL_OPTIONS.map(opt => (
                  <button key={opt.value} aria-pressed={course.canonical_owner === opt.value}
                    onClick={() => updateCourseField({ canonical_owner: opt.value }, 'canonical_owner')}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold transition-all"
                    style={course.canonical_owner === opt.value
                      ? { background: 'rgba(16,185,129,0.12)', border: '1px solid #10b981', color: '#10b981' }
                      : C.idle}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <AddNotes notesUrl="/api/roodber8/courses" chapters={chapters.map(ch => ({ id: ch.id, title: ch.chapter_title, lessons: ch.lessons }))} onAdd={handleAddNotes} onHeld={setNotesHeld} />

          {/* CF1: the files of the course (a workbook, a data set, a form), for the whole course: the same block and the same
              server as a planned course's, which looks into every file before it is stored. */}
          <FilesStage whole apiBase="/api/roodber8/course-planner" courseId={courseId} lessons={NO_FILE_LESSONS} locked={false} onHeld={setFilesHeld} askAct={askAct} questionAt={questionAt} />

          {/* Course structure */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Course Structure</h2>
              <button onClick={handleAddChapter} disabled={addingChapter}
                className="flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl disabled:opacity-40"
                style={{ background: '#C9982A', color: '#0C1A3D' }}>
                {addingChapter ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                Add Chapter
              </button>
            </div>

            {chapters.length === 0 ? (
              <div className="rounded-2xl border p-10 text-center" style={C.card}>
                <BookOpen size={28} className="mx-auto mb-3" style={{ color: '#1a2238' }} />
                <p className="text-white font-semibold mb-1">No chapters yet</p>
                <p className="text-sm" style={{ color: '#7c8aa5' }}>Add your first chapter to start building this course.</p>
              </div>
            ) : (
              chapters.map((chapter, ci) => (
                <ChapterCard
                  key={chapter.id}
                  chapter={chapter}
                  index={ci}
                  totalChapters={chapters.length}
                  onMoveChapter={dir => handleMoveChapter(ci, dir)}
                  onDeleteChapter={() => handleDeleteChapter(chapter.id)}
                  onTitleChange={title => updateChapterTitleLocal(chapter.id, title)}
                  onTitleBlurSave={title => saveChapterTitle(chapter.id, title)}
                  onAddLesson={(title, press) => handleAddLesson(chapter.id, title, press)}
                  onMoveLesson={(lessonId, dir) => handleMoveLesson(chapter.id, lessonId, dir)}
                  onDeleteLesson={lessonId => handleDeleteLesson(chapter.id, lessonId)}
                  onLessonTitleChange={(lessonId, title) => updateLessonTitleLocal(chapter.id, lessonId, title)}
                  onLessonTitleBlurSave={(lessonId, title) => saveLessonTitle(lessonId, title)}
                  onAddArticle={(lessonId, article) => handleAddArticle(chapter.id, lessonId, article)}
                  onRemoveArticle={(lessonId, articleId) => handleRemoveArticle(chapter.id, lessonId, articleId)}
                  onMoveArticle={(lessonId, articleId, dir) => handleMoveArticle(chapter.id, lessonId, articleId, dir)}
                />
              ))
            )}
          </div>
        </div>

        {/* ── Right panel ── */}
        <div className="w-full lg:w-80 shrink-0 space-y-4 lg:sticky lg:top-6">

          {/* Summary */}
          <div className="rounded-2xl border p-5 space-y-3" style={C.card}>
            <h3 className="text-white font-bold text-sm">Course Summary</h3>
            <div className="space-y-1.5 text-sm">
              <p style={{ color: '#94a3b8' }}>Total chapters: <span className="text-white font-semibold">{chapters.length}</span></p>
              <p style={{ color: '#94a3b8' }}>Total lessons: <span className="text-white font-semibold">{totalLessons}</span></p>
              <p style={{ color: '#94a3b8' }}>Total notes: <span className="text-white font-semibold">{totalArticles}</span></p>
            </div>
            <span className="inline-block text-xs font-semibold px-2.5 py-1 rounded-lg capitalize"
              style={course.status === 'published' ? C.success : course.status === 'draft' ? C.active : C.idle}>
              {course.status}
            </span>
            <div className="pt-2 space-y-1.5">
              {course.status === 'published' && (
                <a href={`${course.show_on_sites.includes('ab') ? '' : 'https://ethiotax.com'}/free-courses/${course.slug}`} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: '#60a5fa' }}>
                  View live <ExternalLink size={11} />
                </a>
              )}
            </div>
          </div>

          {/* Validation */}
          <div className="rounded-2xl border p-5 space-y-3" style={C.card}>
            <h3 className="text-white font-bold text-sm">What is still missing</h3>
            <div className="space-y-2">
              {checks.map(c => (
                <div key={c.label} className="flex items-center gap-2 text-xs">
                  {c.pass
                    ? <CheckCircle2 size={14} style={{ color: '#10b981' }} className="shrink-0" />
                    : <AlertTriangle size={14} style={{ color: '#f59e0b' }} className="shrink-0" />}
                  <span style={{ color: c.pass ? '#94a3b8' : '#f59e0b' }}>{c.label}</span>
                </div>
              ))}
            </div>
            <div className="rounded-lg px-3 py-2 text-xs font-bold text-center"
              style={issueCount === 0 ? C.success : C.warning}>
              {issueCount === 0 ? 'Nothing is missing' : `${issueCount} thing${issueCount !== 1 ? 's are' : ' is'} missing`}
            </div>
          </div>

          {/* Delete course */}
          <div>
            {deleteCourseError && (
              <div role="alert" className="rounded-xl px-4 py-3 mb-2 text-sm" style={C.danger}>{deleteCourseError}</div>
            )}
            <button onClick={() => setConfirmDeleteCourse(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold"
              style={C.danger}>
              <Trash2 size={14} /> Delete Course
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
