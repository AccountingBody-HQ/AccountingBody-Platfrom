'use client'
// The top of the Courses screen (CS1): the Content Studio's heading and tool row, the screen's own heading, and "New
// course" with its two ways: plan it in the Course Planner, or build it from notes that already exist. The second way
// makes an empty draft and opens it in the course editor. State lives in memory only.
import { useState, type ReactNode } from 'react'
import Link from '@/components/QuietLink'
import { useRouter } from 'next/navigation'
import { BookOpen, Plus } from 'lucide-react'
import StudioTools from '@/components/content-studio/StudioTools'
import { useAsk } from '@/components/content-studio/useAsk'
import { BUTTON, C, CARD, FIELD, HEADING } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'

export const SITES = [{ code: 'ab', label: 'AccountingBody' }, { code: 'et', label: 'EthioTax' }] as const

export default function CoursesTop({ base, apiUrl, open: openAtFirst = false, children }: { base: string; apiUrl: string; open?: boolean; children?: ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(openAtFirst)
  const [title, setTitle] = useState('')
  const [sites, setSites] = useState<string[]>(['ab'])
  const [making, setMaking] = useState(false)
  const [error, setError] = useState('')
  const { askLeave, question } = useAsk(title.trim() !== '' && !making)

  const make = async () => {
    setMaking(true)
    setError('')
    try {
      const res = await adminFetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, sites }) })
      const body = (await res.json()) as { id?: string; error?: string }
      if (res.ok && body.id) { router.push(`${base}/courses/${body.id}`); return }
      if (!res.signedOut) setError(body.error ?? 'The course could not be created. Please try again.')
    } catch {
      setError('No answer came back. Look at the list below before you try again.')
    }
    setMaking(false)
  }

  return (
    <>
      <StudioTools base={base} current="courses" unsaved={title.trim() !== '' && !making} ask={askLeave} />
      {question}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-6">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-3"><BookOpen size={20} style={C.gold} aria-hidden="true" />Courses</h2>
          <p className="text-sm mt-1" style={C.muted}>Every course in one list: plan, build, change and publish.</p>
        </div>
        <button type="button" className={BUTTON} style={C.active} aria-expanded={open} aria-controls="new-course" onClick={() => setOpen(o => !o)}>
          <Plus size={14} aria-hidden="true" />New course
        </button>
      </div>
      <div id="new-course" hidden={!open}>
        {open && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6">
            <section className={CARD} style={C.card} aria-labelledby="new-planned">
              <h3 id="new-planned" className={`${HEADING} mb-2`}>Plan a full course</h3>
              <p className="text-xs mb-4" style={C.muted}>For a new course with its own lessons and assessments. You say what it is for, keep its sources, approve its design, and sign it off before it is published.</p>
              <Link href={`${base}/course-planner?course=new`} className={`${BUTTON} w-fit`} style={C.active}>Open the Course Planner</Link>
            </section>
            <form className={CARD} style={C.card} aria-labelledby="new-built" onSubmit={e => { e.preventDefault(); void make() }}>
              <h3 id="new-built" className={`${HEADING} mb-2`}>Build from our notes</h3>
              <p className="text-xs mb-4" style={C.muted}>For a course that puts study notes you already have in order. It starts as a draft that visitors do not see.</p>
              <label htmlFor="new-title" className={`${HEADING} block mb-1`}>Course title</label>
              <input id="new-title" className={FIELD} style={C.input} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} aria-describedby="new-title-help" />
              <p id="new-title-help" className="text-xs mt-1 mb-3" style={C.muted}>The course gets its web address from this title. The address does not change later.</p>
              <fieldset className="mb-4">
                <legend className={`${HEADING} mb-1`}>Show it on</legend>
                <div className="flex items-center gap-4 flex-wrap">
                  {SITES.map(s => (
                    <label key={s.code} className="flex items-center gap-2 text-sm text-white py-1">
                      <input type="checkbox" checked={sites.includes(s.code)} onChange={e => setSites(was => e.target.checked ? [...was, s.code] : was.filter(x => x !== s.code))} />{s.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <button type="submit" className={BUTTON} style={C.active} disabled={making || !title.trim() || sites.length === 0}>{making ? 'Creating…' : 'Create the draft'}</button>
              <div role="alert">{error && <p className="rounded-xl p-3 mt-3 text-xs" style={C.danger}>{error}</p>}</div>
            </form>
          </div>
        )}
      </div>
      {children}
    </>
  )
}
