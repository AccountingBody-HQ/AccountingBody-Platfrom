'use client'
// MK1: the tick boxes of the newsletter's choices page. What is ticked is kept only when the button is pressed.
import { useState } from 'react'
import { useFocusOnShow } from '@/lib/form-a11y'
import { SERVER_PROBLEM_TEXT } from '@/lib/message-rules'
import { TOPICS, TOPIC_WORDS, type Topic } from '@/lib/newsletter-topics'

const WORDS: Record<string, string> = {
  'nothing-chosen': 'Tick at least one. To get nothing at all, use “Unsubscribe” at the foot of any newsletter e-mail or of this page.',
  'not-on-the-list': 'This subscription is no longer on our list, so nothing was changed. You can subscribe again at the foot of any page.',
  'invalid-link': 'This link is not valid, so nothing was changed. Use the newest newsletter e-mail.',
}

export default function ChoicesForm({ token, kept, site }: { token: string; kept: Topic[] | null; site: string }) {
  const [ticked, setTicked] = useState<Topic[]>(kept ?? [...TOPICS])
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState('')
  const [said, setSaid] = useState('')
  const savedLine = useFocusOnShow<HTMLParagraphElement>(said !== '')

  const turn = (topic: Topic) => { setSaid(''); setFault(''); setTicked(now => (now.includes(topic) ? now.filter(t => t !== topic) : [...now, topic])) }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setSaid(''); setFault('')
    if (ticked.length === 0) { setFault(WORDS['nothing-chosen']); return }
    setBusy(true)
    try {
      const res = await fetch('/api/newsletter-choices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, topics: ticked }) })
      const data = await res.json()
      if (res.ok && data.success) setSaid(`Saved. From now on you get ${data.said === 'everything' ? 'every newsletter e-mail' : `the newsletter e-mails that cover ${data.said}`}.`)
      else setFault(WORDS[data.error] ?? SERVER_PROBLEM_TEXT)
    } catch {
      setFault('We could not reach the site, so nothing was saved. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <fieldset>
        <legend className="text-sm text-slate-600 leading-relaxed mb-5">
          Tick what you want to hear about from {site}. You get an e-mail when it covers at least one of the things you ticked.
        </legend>
        <div className="space-y-4">
          {TOPICS.map(topic => (
            <label key={topic} className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" name="topics" value={topic} checked={ticked.includes(topic)} onChange={() => turn(topic)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-400 text-navy-950 focus:ring-2 focus:ring-navy-950" />
              <span className="text-sm leading-relaxed">
                <span className="font-semibold text-navy-950">{TOPIC_WORDS[topic].name}</span>
                <span className="text-slate-600">: {TOPIC_WORDS[topic].more}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite">
        {said && <p ref={savedLine} tabIndex={-1} className="mt-6 text-sm font-medium text-navy-950 leading-relaxed">{said}</p>}
      </div>
      {fault && <p role="alert" className="mt-6 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-4 leading-relaxed">{fault}</p>}
      <button type="submit" disabled={busy}
        className="mt-6 h-12 px-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 disabled:opacity-60 transition-colors">
        {busy ? 'Saving…' : 'Save my choice'}
      </button>
      <p className="mt-4 text-sm text-slate-600 leading-relaxed">We keep your choice with your subscription until you change it or leave.</p>
    </form>
  )
}
