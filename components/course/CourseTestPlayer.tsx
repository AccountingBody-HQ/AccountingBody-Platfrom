'use client'

// A test of a planned course with what follows it (release B5): the question player and, under the course's final
// test, the certificate of completion. The score lives in this page only; which lessons are complete is what the lesson
// pages already keep on this device. Nothing is sent, and nothing new is stored.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import QuizBankRenderer, { type QuizBankData } from '@/components/QuizBankRenderer'
import { useProgress } from '@/components/course/ProgressTracker'
import { orderedAnew } from '@/lib/test-order'
import { CERTIFICATE_WORDING as W, certificateFile, certificateName, certificateState, nameProblem } from '@/lib/course-certificate'

export interface CertificateCourse { slug: string; title: string; lessons: string[]; time: string; site: string }

export default function CourseTestPlayer({ data, course }: { data: QuizBankData; /** Given on the course's final test only. */ course: CertificateCourse | null }) {
  const [score, setScore] = useState<number | null>(null)
  // D635: another order at each try. The first one is laid when the page is alive, so that the server's page and this one agree.
  const [now, setNow] = useState(data)
  const anew = useCallback(() => setNow({ ...data, quizQuestions: orderedAnew(data.quizQuestions ?? []) }), [data])
  useEffect(() => { anew() }, [anew])
  const onScore = useCallback((s: number | null) => { setScore(s); if (s === null) anew() }, [anew])
  return (
    <>
      {course && <p className="text-sm text-slate-600 mt-4">{W.below}</p>}
      <QuizBankRenderer data={now} onScore={onScore} />
      {course && <Offer course={course} score={score} />}
    </>
  )
}

/** ONE box, under the questions. Before the test (`score` null): what the certificate needs. After it: the certificate, or what is still missing, said in the same live region. The lessons' marks are read again when another tab changes them and when the page is shown again (useProgress). */
function Offer({ course, score }: { course: CertificateCourse; score: number | null }) {
  const { completed, mounted } = useProgress(course.slug, course.lessons)
  const [typed, setTyped] = useState('')
  const [state, setState] = useState<'idle' | 'making' | 'made' | 'failed'>('idle')
  const box = useRef<HTMLElement | null>(null)
  const id = useId()
  if (!mounted) return null
  const at = certificateState(score, course.lessons, completed), name = certificateName(typed)

  const make = async () => {
    if (!name || !box.current) return
    setState('making')
    try {
      const { certificatePdf } = await import('@/lib/certificate-pdf')
      const display = getComputedStyle(box.current.querySelector('h2') ?? box.current).fontFamily, body = getComputedStyle(box.current).fontFamily
      const et = /ethiotax/i.test(course.site)
      const pdf = await certificatePdf({ name, course: course.title, lessons: course.lessons.length, time: course.time, day: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), site: course.site }, { ink: et ? '#1A4731' : '#0C1A3D', gold: '#C9982A', display, body })
      const link = document.createElement('a'), url = URL.createObjectURL(pdf)
      link.href = url; link.download = certificateFile(course.slug); link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setState('made')
    } catch {
      setState('failed')
    }
  }

  return (
    <section ref={box} aria-label={W.offerTitle} className="mt-6 mb-6 rounded-2xl bg-white border border-slate-200 p-5 sm:p-6">
      <h2 className="font-display text-navy-950 text-lg">{W.offerTitle}</h2>
      <div aria-live="polite">
        {score === null && <p className="text-sm text-slate-700 mt-1">{W.offer}</p>}
        {at === 'lessons' && <p className="text-sm text-slate-700 mt-2">{W.lessonsOpen(course.lessons.filter(l => completed.includes(l)).length, course.lessons.length)}</p>}
        {at === 'score' && score !== null && <p className="text-sm text-slate-700 mt-1">{W.notYet(score)}</p>}
        {at === 'ready' && <p className="text-sm text-slate-700 mt-1">{W.passed}</p>}
      </div>
      {at === 'ready' && (
        <form className="mt-4 flex flex-col gap-3 max-w-md" onSubmit={e => { e.preventDefault(); void make() }}>
          <div>
            <label htmlFor={id} className="block text-sm font-semibold text-navy-950 mb-1">{W.name}</label>
            <input id={id} type="text" autoComplete="name" maxLength={160} value={typed} onChange={e => { setTyped(e.target.value); setState('idle') }} aria-describedby={`${id}-privacy`} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-base text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950" />
            <p id={`${id}-privacy`} className="text-xs text-slate-600 mt-1.5">{W.privacy}</p>
          </div>
          <p id={`${id}-needed`} aria-live="polite" className="text-xs text-slate-600">{nameProblem(typed)}</p>
          <button type="submit" aria-describedby={`${id}-needed`} disabled={!name || state === 'making'} className="self-start min-h-11 px-5 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">{state === 'making' ? W.making : W.make}</button>
          <p aria-live="polite" className="text-sm text-slate-700">{state === 'made' ? W.made : state === 'failed' ? W.failed : ''}</p>
        </form>
      )}
    </section>
  )
}
