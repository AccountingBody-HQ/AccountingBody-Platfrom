'use client'

import { useState, useEffect, useCallback, useId, useRef } from 'react'
import Link from '@/components/QuietLink'
import { TIME_UP_TEXT, announcementAt, examEndAt, momentsPassedAtStart, secondsLeftAt } from '@/lib/mock-exam-timer'
import { addHistory, clearExpiredAttempts, deviceStorage, isPracticeKeeping, lastResult, mockAttemptKey, mockExamId, removeAttempt, saveAttempt, setPracticeKeeping, tidyPracticeStorage, topicScores, type HistoryItem } from '@/lib/practice-store'
import { KEEP_BUTTON_TEXT, MOCK_KEPT_TEXT, keepOfferText } from '@/lib/practice-keep'
import {
  CONTINUE_TEXT, FLAGGED_TEXT, FLAG_TEXT, NOT_SAVING_TEXT, START_NEW_TEXT, TOPIC_HEADING,
  attemptRecord, flaggedLine, lastResultLine, resultHistoryItem, resumeAttempt, toggleFlag, unfinishedAttemptLine,
} from '@/lib/mock-exam-progress'

interface Question {
  questionText: string
  options: string[]
  correctIndex: number
  explanation?: string
  difficulty?: string
  topic: string
}

interface Props {
  level: string
  module: string
  moduleName: string
  backHref: string
  apiPath?: string
  // The subject's question bank is under 50 questions: the intro says so,
  // with no tiles and no start button (lib/mock-exam-subjects.ts).
  notOpen?: boolean
  // QF-2b (D542): the chosen qualification's slug (Accounting Body only); the
  // questions are drawn from the sets that suit it.
  qualification?: string
}

type Phase = 'intro' | 'exam' | 'results'

export default function MockExamClient({ level, module, moduleName, backHref, apiPath = '/api/eticpa/mock-exam', notOpen = false, qualification }: Props) {
  const [phase, setPhase] = useState<Phase>('intro')
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [current, setCurrent] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // poolTotal removed
  const [secondsLeft, setSecondsLeft] = useState(50 * 90) // 90s per question
  // The exam's end time; the seconds left are worked out from it on each tick.
  const endAtRef = useRef(0)
  // Time warnings for screen readers, each said once (lib/mock-exam-timer.ts).
  const saidRef = useRef<Set<number>>(new Set())
  const [announcement, setAnnouncement] = useState('')
  const [reviewIdx, setReviewIdx] = useState<number | null>(null)
  const qHeadingId = useId()
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null)
  const questionHeadingRef = useRef<HTMLHeadingElement>(null)
  // On-device progress (lib/practice-store.ts, D347): flags, an unfinished
  // attempt to continue, the last result, and whether saving failed.
  const [flags, setFlags] = useState<number[]>([])
  const [resumable, setResumable] = useState<{ secondsLeft: number } | null>(null)
  const [last, setLast] = useState<HistoryItem | null>(null)
  const [notSaving, setNotSaving] = useState(false)
  // The visitor chose "Keep my results on this device" (D633); the result is
  // added to the history only then.
  const [keeping, setKeeping] = useState(false)
  // The end time of the attempt already added to the history (added once).
  const recordedRef = useRef(0)

  // Storage is read only after mount, so the first render matches the server.
  useEffect(() => {
    const store = deviceStorage()
    if (!store) return
    const now = Date.now()
    tidyPracticeStorage(store)
    setKeeping(isPracticeKeeping(store))
    clearExpiredAttempts(store, now)
    const saved = resumeAttempt(store, level, module, now)
    setResumable(saved ? { secondsLeft: saved.secondsLeft } : null)
    setLast(lastResult(store, mockExamId(level, module)))
  }, [level, module])

  // Screen-reader and keyboard users land on the new content when the exam starts and when results appear.
  useEffect(() => {
    if (phase === 'results') resultsHeadingRef.current?.focus()
    if (phase === 'exam') questionHeadingRef.current?.focus()
  }, [phase])

  const loadExam = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const apiUrl = apiPath === '/api/mock-exam'
        ? `${apiPath}?category=${module}&count=50${qualification ? `&qualification=${encodeURIComponent(qualification)}` : ''}`
        : `${apiPath}?level=${level}&module=${module}&count=50`
      const res = await fetch(apiUrl, { cache: 'no-store' })
      const data = await res.json()
      if (data.error || !data.questions?.length) { setError(data.error || 'No questions available yet.'); setLoading(false); return }
      setQuestions(data.questions)
      // poolTotal not needed
      setAnswers({})
      setFlags([])
      setNotSaving(false)
      setCurrent(0)
      setReviewIdx(null)
      const now = Date.now()
      endAtRef.current = examEndAt(now, data.questions.length)
      const total = secondsLeftAt(endAtRef.current, now)
      saidRef.current = momentsPassedAtStart(total)
      setAnnouncement('')
      setSecondsLeft(total)
      setPhase('exam')
    } catch {
      setError('Could not load the exam. Please try again.')
    }
    setLoading(false)
  }, [level, module, apiPath, qualification])

  // Continue: the saved questions, answers, flags and question, with the
  // saved end time (time away counts); warnings already passed are not said.
  const continueAttempt = () => {
    const store = deviceStorage()
    const now = Date.now()
    const saved = store ? resumeAttempt(store, level, module, now) : null
    setResumable(null)
    if (!saved) return
    setQuestions(saved.questions)
    setAnswers(saved.answers)
    setFlags(saved.flags)
    setNotSaving(false)
    setCurrent(saved.current)
    setReviewIdx(null)
    endAtRef.current = saved.endAt
    saidRef.current = momentsPassedAtStart(saved.secondsLeft)
    setAnnouncement('')
    setSecondsLeft(saved.secondsLeft)
    setPhase('exam')
  }

  const startNewAttempt = () => {
    const store = deviceStorage()
    if (store) removeAttempt(store, mockAttemptKey(level, module))
    setResumable(null)
    loadExam()
  }

  // One save after every answer, flag and move.
  useEffect(() => {
    if (phase !== 'exam') return
    const store = deviceStorage()
    const now = Date.now()
    const saved = !!store && saveAttempt(store, mockAttemptKey(level, module), attemptRecord(endAtRef.current, questions, answers, flags, current), now)
    if (!saved && now < endAtRef.current) setNotSaving(true)
  }, [phase, questions, answers, flags, current, level, module])

  // Results: the saved attempt goes, and the result is added to the history once.
  useEffect(() => {
    if (phase !== 'results') return
    const store = deviceStorage()
    if (!store) return
    removeAttempt(store, mockAttemptKey(level, module))
    if (!keeping || recordedRef.current === endAtRef.current) return
    recordedRef.current = endAtRef.current
    addHistory(store, resultHistoryItem(level, module, questions, answers, Date.now()))
  }, [phase, level, module, questions, answers, keeping])

  const chooseKeep = () => {
    const store = deviceStorage()
    if (!store || !setPracticeKeeping(store, true)) return
    setKeeping(true)
  }

  useEffect(() => {
    if (phase !== 'exam') return
    const tick = () => {
      const left = secondsLeftAt(endAtRef.current, Date.now())
      setSecondsLeft(left)
      const line = announcementAt(left, saidRef.current)
      if (line) setAnnouncement(line)
      if (left <= 0) {
        if (line !== TIME_UP_TEXT) setAnnouncement(TIME_UP_TEXT)
        setPhase('results')
      }
    }
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [phase])

  // One polite live region kept in every phase, so the time-up line is still
  // heard after the results appear. It speaks only the timer lines.
  const timerLive = <p className="sr-only" aria-live="polite">{announcement}</p>

  const answered = Object.keys(answers).length
  const handleSubmit = () => {
    const unanswered = questions.length - answered
    if (unanswered > 0) {
      const ok = window.confirm(
        `You have ${unanswered} unanswered question${unanswered === 1 ? '' : 's'}. Unanswered questions are marked incorrect. Submit anyway?`
      )
      if (!ok) return
    }
    setPhase('results')
  }
  const score = questions.reduce((acc, q, i) => acc + (answers[i] === q.correctIndex ? 1 : 0), 0)
  const pct = questions.length ? Math.round((score / questions.length) * 100) : 0
  const mins = Math.floor(secondsLeft / 60)
  const secs = secondsLeft % 60

  const GREEN = apiPath === '/api/mock-exam' ? '#0C1A3D' : '#1A4731'
  const GOLD = '#C9982A'
  // Words on the gold: the green #1A4731 is 4.0:1 there, too weak to read; the dark green is 5.7:1.
  const ON_GOLD = apiPath === '/api/mock-exam' ? GREEN : '#0f2d1e'
  // The flag mark and tag: the dark gold already used for the topic label (3:1 or better on the tiles and page).
  const FLAG_GOLD = '#88671c'
  const topics = phase === 'results' ? topicScores(questions, answers) : []

  // ── INTRO ──
  if (phase === 'intro') {
    return (<>
      {timerLive}
      <div className="max-w-2xl mx-auto">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 md:p-10 text-center">
          <div className="w-16 h-16 rounded-2xl mx-auto mb-6 flex items-center justify-center" style={{ backgroundColor: backHref === "/mock-exams" ? "#0C1A3D" : GREEN }}>
            <svg className="w-8 h-8" fill="none" stroke={GOLD} viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
          </div>
          <h1 className="font-display text-2xl md:text-3xl text-navy-950 mb-3">{moduleName} Mock Exam</h1>
          {notOpen ? (
            <p className="text-slate-500 leading-relaxed mb-8">This mock exam is not open yet. Questions are being added to this subject.</p>
          ) : (<>
          <p className="text-slate-500 leading-relaxed mb-8">50 questions randomly selected and balanced across all topics. You have 75 minutes. Every attempt gives you a fresh set.</p>
          <div className="grid grid-cols-3 gap-4 mb-8">
            {[{ v: '50', l: 'Questions' }, { v: '75', l: 'Minutes' }, { v: '60%', l: 'Pass mark' }].map(s => (
              <div key={s.l} className="rounded-xl p-4" style={{ backgroundColor: '#f0f7f4' }}>
                <p className="font-display text-2xl" style={{ color: GREEN }}>{s.v}</p>
                <p className="text-xs text-slate-500 mt-1">{s.l}</p>
              </div>
            ))}
          </div>
          {last && <p className="text-sm text-slate-500 -mt-4 mb-8">{lastResultLine(last)}</p>}
          {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-4">{error}</p>}
          {resumable ? (<>
          <p className="text-sm text-slate-500 mb-4">{unfinishedAttemptLine(resumable.secondsLeft)}</p>
          <button onClick={continueAttempt} disabled={loading}
            className="w-full h-12 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
            style={{ backgroundColor: GOLD, color: ON_GOLD }}>
            {CONTINUE_TEXT}
          </button>
          <button onClick={startNewAttempt} disabled={loading}
            className="w-full h-12 mt-3 rounded-lg text-sm font-semibold border-2 transition-colors disabled:opacity-50"
            style={{ borderColor: GREEN, color: GREEN }}>
            {START_NEW_TEXT}
          </button>
          </>) : (
          <button onClick={loadExam} disabled={loading}
            className="w-full h-12 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
            style={{ backgroundColor: GOLD, color: ON_GOLD }}>
            {loading ? 'Preparing your exam…' : 'Start Mock Exam'}
          </button>
          )}
          </>)}
          <Link href={backHref} className="inline-block mt-4 text-sm text-slate-500 hover:text-slate-600 transition-colors">← {backHref.startsWith("/mock-exams") ? "Back to Mock Exams" : "Back to module"}</Link>
        </div>
      </div>
    </>)
  }

  // ── RESULTS ──
  if (phase === 'results') {
    const passed = pct >= 60
    return (<>
      {timerLive}
      <div className="max-w-3xl mx-auto">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 md:p-10 mb-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">Exam Complete</p>
          <div className="w-28 h-28 rounded-full mx-auto mb-6 flex items-center justify-center border-4"
            style={{ borderColor: passed ? GREEN : GOLD }}>
            <span className="font-display text-3xl" style={{ color: passed ? GREEN : '#88671c' }}>{pct}%</span>
          </div>
          <h1 ref={resultsHeadingRef} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-2">{passed ? 'Well done — you passed!' : 'Keep practising'}</h1>
          <p className="text-slate-500 mb-6">You scored {score} out of {questions.length} ({answered} answered)</p>
          {flags.length > 0 && <p className="text-sm text-slate-500 -mt-3 mb-6">{flaggedLine(flags.length)}</p>}
          {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-4">{error}</p>}
          {keeping ? (
            <p className="text-sm text-slate-500 -mt-3 mb-6">{MOCK_KEPT_TEXT}{' '}
              <Link href="/cookie-policy" className="underline underline-offset-2 hover:text-navy-950">Change this</Link>
            </p>
          ) : (
            <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left sm:flex sm:items-center sm:gap-4">
              <p className="text-sm text-slate-600 sm:flex-1">{keepOfferText(false)}</p>
              <button type="button" onClick={chooseKeep} className="mt-3 sm:mt-0 h-10 px-5 rounded-lg text-sm font-semibold border-2 bg-white transition-colors" style={{ borderColor: GREEN, color: GREEN }}>{KEEP_BUTTON_TEXT}</button>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button onClick={loadExam} disabled={loading} className="h-11 px-6 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50" style={{ backgroundColor: GREEN, color: 'white' }}>{loading ? 'Preparing your exam…' : 'Take a fresh exam'}</button>
            <Link href={backHref} className="h-11 px-6 rounded-lg text-sm font-semibold border-2 inline-flex items-center justify-center transition-colors" style={{ borderColor: GREEN, color: GREEN }}>{backHref.startsWith("/mock-exams") ? "Back to Mock Exams" : "Back to module"}</Link>
          </div>
        </div>
        {topics.length > 1 && (
          <div className="mb-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="bg-slate-50 px-5 py-3 border-b border-slate-200">
              <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">{TOPIC_HEADING}</h2>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="text-left px-5 py-2 text-slate-500 font-medium">Topic</th>
                  <th className="text-right px-5 py-2 text-slate-500 font-medium">Score</th>
                  <th className="text-right px-5 py-2 text-slate-500 font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {topics.map(t => {
                  const tp = Math.round((t.correct / t.total) * 100)
                  return (
                    <tr key={t.topic} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2 text-navy-950 font-medium">{t.topic}</td>
                      <td className="px-5 py-2 text-right text-slate-600">{t.correct}/{t.total}</td>
                      <td className="px-5 py-2 text-right">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tp >= 60 ? 'bg-teal-50 text-teal-700' : 'bg-red-50 text-red-700'}`}>{tp}%</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="space-y-3">
          <h2 className="font-display text-lg text-navy-950 mb-4">Review your answers</h2>
          {questions.map((q, i) => {
            const userAns = answers[i]
            const correct = userAns === q.correctIndex
            const open = reviewIdx === i
            return (
              <div key={i} className="rounded-xl border bg-white overflow-hidden" style={{ borderColor: correct ? '#bbf7d0' : '#fecaca' }}>
                <button onClick={() => setReviewIdx(open ? null : i)} aria-expanded={open} className="w-full flex items-start gap-3 px-5 py-4 text-left">
                  <span aria-hidden="true" className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold text-white" style={{ backgroundColor: correct ? '#15803d' : '#b91c1c' }}>
                    {correct ? '✓' : '✗'}
                  </span>
                  <span className="sr-only">{correct ? 'Correct: ' : 'Incorrect: '}</span>
                  <span className="flex-1 text-sm font-medium text-navy-950">{i + 1}. {q.questionText}</span>
                  {flags.includes(i) && <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full border" style={{ borderColor: FLAG_GOLD, color: FLAG_GOLD }}>{FLAGGED_TEXT}</span>}
                  <svg className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                </button>
                {open && (
                  <div className="px-5 pb-5 space-y-2">
                    {q.options.map((opt, oi) => (
                      <div key={oi} className="text-sm px-3 py-2 rounded-lg border"
                        style={oi === q.correctIndex ? { backgroundColor: '#f0fdf4', borderColor: '#86efac', color: '#15803d' }
                          : oi === userAns ? { backgroundColor: '#fef2f2', borderColor: '#fca5a5', color: '#b91c1c' }
                          : { borderColor: '#e2e8f0', color: '#64748b' }}>
                        {oi === q.correctIndex && <span aria-hidden="true" className="font-bold mr-1">✓</span>}
                        {oi === userAns && oi !== q.correctIndex && <span aria-hidden="true" className="font-bold mr-1">✗</span>}
                        {opt}
                        {oi === q.correctIndex && <span className="sr-only"> (correct answer)</span>}
                        {oi === userAns && <span className="sr-only"> (your answer)</span>}
                      </div>
                    ))}
                    {q.explanation && <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100 mt-3">{q.explanation}</p>}
                    <p className="text-xs text-slate-500 pt-1">Topic: {q.topic}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>)
  }

  // ── EXAM ──
  const q = questions[current]
  const flagged = flags.includes(current)
  return (<>
    {timerLive}
    <div className="max-w-3xl mx-auto">
      {/* The page keeps one h1 while the intro title is unmounted (screen readers only). */}
      <h1 className="sr-only">{moduleName} Mock Exam</h1>
      {/* Status bar */}
      <div className="flex items-center justify-between mb-6 sticky top-0 bg-slate-50 py-3 z-10">
        <span className="text-sm font-semibold text-navy-950" aria-live="polite">Question {current + 1} of {questions.length}</span>
        <span className="text-sm font-bold px-3 py-1 rounded-lg" style={{ backgroundColor: secondsLeft < 300 ? '#fef2f2' : '#f0f7f4', color: secondsLeft < 300 ? '#b91c1c' : GREEN }}>
          {mins}:{secs.toString().padStart(2, '0')}
        </span>
      </div>
      {/* Said once, the first time a save fails. */}
      <p className="text-xs text-slate-500" aria-live="polite">{notSaving && <span className="block -mt-3 mb-6">{NOT_SAVING_TEXT}</span>}</p>

      {/* Progress */}
      <div className="w-full h-1.5 bg-slate-200 rounded-full mb-8 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${((current + 1) / questions.length) * 100}%`, backgroundColor: GREEN }} />
      </div>

      {/* Question */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 md:p-8 mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide mb-4" style={{ color: '#88671c' }}>{q.topic}</p>
        <h2 id={qHeadingId} ref={questionHeadingRef} tabIndex={-1} className="font-display text-lg md:text-xl text-navy-950 leading-snug mb-6">{q.questionText}</h2>
        <div className="space-y-3" role="group" aria-labelledby={qHeadingId}>
          {q.options.map((opt, oi) => {
            const sel = answers[current] === oi
            return (
              <button key={oi} onClick={() => setAnswers(a => ({ ...a, [current]: oi }))} aria-pressed={sel}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 text-left text-sm transition-all"
                style={sel ? { borderColor: GREEN, backgroundColor: '#f0f7f4' } : { borderColor: '#e2e8f0' }}>
                <span className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 text-xs font-bold"
                  style={sel ? { borderColor: GREEN, backgroundColor: GREEN, color: 'white' } : { borderColor: '#cbd5e1', color: '#475569' }}>
                  {String.fromCharCode(65 + oi)}
                </span>
                <span className={sel ? 'text-navy-950 font-medium' : 'text-slate-600'}>{opt}</span>
              </button>
            )
          })}
        </div>
        <button onClick={() => setFlags(f => toggleFlag(f, current))} aria-pressed={flagged}
          className="mt-4 h-10 px-4 rounded-lg text-sm font-semibold border-2 transition-colors"
          style={flagged ? { borderColor: FLAG_GOLD, color: FLAG_GOLD } : { borderColor: GREEN, color: GREEN }}>
          {flagged ? FLAGGED_TEXT : FLAG_TEXT}
        </button>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-4">
        <button onClick={() => setCurrent(c => Math.max(0, c - 1))} disabled={current === 0}
          className="h-11 px-5 rounded-lg text-sm font-semibold border-2 transition-colors disabled:opacity-30"
          style={{ borderColor: GREEN, color: GREEN }}>← Previous</button>
        <span className="text-xs text-slate-500">{answered} of {questions.length} answered</span>
        {current < questions.length - 1 ? (
          <button onClick={() => setCurrent(c => Math.min(questions.length - 1, c + 1))}
            className="h-11 px-5 rounded-lg text-sm font-semibold transition-colors" style={{ backgroundColor: GREEN, color: 'white' }}>Next →</button>
        ) : (
          <button onClick={handleSubmit}
            className="h-11 px-5 rounded-lg text-sm font-semibold transition-colors" style={{ backgroundColor: GOLD, color: ON_GOLD }}>Submit Exam</button>
        )}
      </div>
      {/* Always-available submit */}
      <div className="mt-4 flex flex-col items-center">
        <button onClick={handleSubmit}
          className="h-11 px-6 rounded-lg text-sm font-semibold border-2 transition-colors"
          style={{ borderColor: GOLD, color: GREEN }}>Finish &amp; submit exam</button>
        <p className="text-xs text-slate-500 mt-2 text-center">{answered} of {questions.length} answered — you can submit at any time.</p>
      </div>

      {/* Question grid */}
      <div className="mt-8 pt-6 border-t border-slate-200">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Jump to question</p>
        <div className="flex flex-wrap gap-2">
          {questions.map((_, i) => (
            <button key={i} onClick={() => setCurrent(i)} aria-current={i === current ? 'step' : undefined}
              className="relative w-9 h-9 rounded-lg text-xs font-semibold transition-colors"
              style={i === current ? { backgroundColor: GREEN, color: 'white' }
                : answers[i] !== undefined ? { backgroundColor: '#d1e8db', color: GREEN }
                : { backgroundColor: '#f1f5f9', color: '#475569' }}>
              {i + 1}
              {flags.includes(i) && (<>
                <span aria-hidden="true" className="absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 border-white" style={{ backgroundColor: FLAG_GOLD }} />
                <span className="sr-only"> {FLAGGED_TEXT}</span>
              </>)}
            </button>
          ))}
        </div>
        {/* Legend for the mark (the tiles also say "Flagged" to screen readers). */}
        <p aria-hidden="true" className="mt-3 flex items-center gap-2 text-xs text-slate-500">
          <span className="inline-block w-3 h-3 rounded-full border-2 border-white" style={{ backgroundColor: FLAG_GOLD }} />
          {FLAGGED_TEXT}
        </p>
      </div>
    </div>
  </>)
}
