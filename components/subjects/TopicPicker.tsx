'use client'
// TP-1 (D602, D607): the topics of a note or practice set. Chosen topics are
// tags; proposals from the item's own words are one click away; any other
// topic is found by typing. At most `max` topics (notes 3, sets 2).
import { useMemo, useState } from 'react'
import { suggestTopics, type SuggestTopic } from '@/lib/topic-suggest'
import { TOPICS_WORDING as W } from '@/lib/topics-wording'

const LABEL = { color: '#475569' }
const MUTED = { color: '#64748b' }

export default function TopicPicker({ value, onChange, topics, subjects, title, excerpt, headings, subjectSlug, max, C }: {
  value: readonly string[]; onChange: (next: string[]) => void
  topics: readonly SuggestTopic[]; subjects: readonly { slug: string; name: string }[]
  title: string; excerpt?: string; headings?: readonly string[]; subjectSlug?: string; max: number
  C: { active: React.CSSProperties; idle: React.CSSProperties }
}) {
  const [find, setFind] = useState('')
  const full = value.length >= max
  const name = (slug: string) => topics.find(t => t.slug === slug)?.name ?? slug
  const subjectName = (slug: string) => subjects.find(s => s.slug === slug)?.name ?? ''
  const proposals = useMemo(() => suggestTopics({ title, excerpt, headings, subjectSlug, chosen: value }, topics, max), [title, excerpt, headings, subjectSlug, value, topics, max])
  const q = find.trim().toLowerCase()
  const matches = q ? topics.filter(t => t.shown && !value.includes(t.slug) && t.name.toLowerCase().includes(q)).slice(0, 8) : []
  const add = (slug: string) => { if (!full && !value.includes(slug)) onChange([...value, slug]); setFind('') }

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider mb-1.5" style={LABEL}>{W.pickerHeading(max)}</p>
      <div className="flex gap-2 flex-wrap mb-2">
        {value.length === 0 && <span className="text-xs py-1.5" style={MUTED}>{W.pickerNone}</span>}
        {value.map(slug => (
          <button key={slug} type="button" aria-label={W.removeTopic(name(slug))} onClick={() => onChange(value.filter(v => v !== slug))}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={C.active}>
            ✓ {name(slug)} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      {proposals.length > 0 && !full && (
        <div className="flex gap-2 flex-wrap items-center mb-2">
          <span className="text-xs" style={MUTED}>{W.suggested}</span>
          {proposals.map(slug => (
            <button key={slug} type="button" onClick={() => add(slug)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={C.idle}>
              + {name(slug)}
            </button>
          ))}
        </div>
      )}
      {!full && (
        <div className="relative">
          <label htmlFor="topic-find" className="sr-only">{W.findTopic}</label>
          <input id="topic-find" value={find} onChange={e => setFind(e.target.value)} placeholder={W.findTopic}
            className="w-full px-3 py-2 rounded-lg text-sm" style={{ ...C.idle, color: '#e2e8f0' }} />
          {matches.length > 0 && (
            <ul className="mt-1 rounded-lg overflow-hidden" style={C.idle}>
              {matches.map(t => (
                <li key={t.slug}>
                  <button type="button" onClick={() => add(t.slug)} className="w-full text-left px-3 py-1.5 text-sm flex justify-between gap-3" style={{ color: '#e2e8f0' }}>
                    <span>{t.name}</span><span className="text-xs" style={MUTED}>{subjectName(t.subjectSlug)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs mt-1.5" style={MUTED}>{full ? W.pickerFull(max) : W.pickerHelp}</p>
    </div>
  )
}
