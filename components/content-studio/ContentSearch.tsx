'use client'

// P-2 (D434): the one search every Content Studio box uses. The owner types an
// ID, an address or a few words of a title; one match is chosen at once,
// several are listed to click (at most 10). A late answer is ignored when a
// newer search or a Clear came after it. State lives in memory only.
import { useRef, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { jsonPost, searchBody, type FoundItem } from './view'
import { BUTTON, C } from './styles'

export function useContentSearch(apiBase: string, kinds: 'notes' | 'notes-and-sets' | 'notes-and-lessons') {
  const [matches, setMatches] = useState<FoundItem[] | null>(null)
  const [more, setMore] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const latest = useRef(0)

  const clear = () => {
    latest.current += 1
    setMatches(null)
    setMore(false)
    setMessage(null)
    setSearching(false)
  }

  /** Searches; answers the one match when there is exactly one, else null (and lists several or says none). */
  const search = async (typed: string): Promise<FoundItem | null> => {
    clear()
    const mine = latest.current
    if (typed.trim() === '') return null
    setSearching(true)
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(searchBody(typed, kinds)))
      if (mine !== latest.current) return null
      if (!res.ok) {
        if (!res.signedOut) setMessage(WORDING.somethingWrong)
        return null
      }
      const found = (await res.json()) as { matches: FoundItem[]; more: boolean }
      if (mine !== latest.current) return null
      if (found.matches.length === 0) setMessage(WORDING.findNone)
      else if (found.matches.length === 1) return found.matches[0]
      else {
        setMatches(found.matches)
        setMore(found.more)
      }
      return null
    } catch {
      if (mine === latest.current) setMessage(WORDING.somethingWrong)
      return null
    } finally {
      if (mine === latest.current) setSearching(false)
    }
  }

  return { matches, more, message, searching, search, clear }
}

/** The list of matches to choose from: the same card rows as the Plan tab. */
export function MatchList({ matches, more, disabled, onPick, intro }: {
  matches: FoundItem[]
  more: boolean
  disabled: boolean
  onPick: (item: FoundItem, from: HTMLElement) => void
  intro?: string
}) {
  return (
    <div className="mt-3">
      <p className="text-xs mb-2" style={C.muted}>{intro ?? WORDING.findChoose}</p>
      <ul className="flex flex-col gap-2">
        {matches.map(m => (
          <li key={m.contentId} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <p className="text-sm font-semibold text-white break-words">{m.title}</p>
              <div className="flex items-center gap-2 flex-wrap mt-1">
                {m.kind === 'set' && <span className="text-xs px-2 py-0.5" style={C.pill}>{WORDING.findKindSet}</span>}
                {m.kind === 'lesson' && <span className="text-xs px-2 py-0.5" style={C.pill}>{WORDING.findKindLesson}</span>}
                {m.kind !== 'set' && m.subjectTitle && <span className="text-xs px-2 py-0.5" style={C.pill}>{m.subjectTitle}</span>}
                <span className="text-xs font-mono" style={C.muted}>{m.contentId}</span>
              </div>
            </div>
            <button type="button" className={BUTTON} style={C.idle} disabled={disabled} onClick={e => onPick(m, e.currentTarget)}>
              {WORDING.findChooseButton}
            </button>
          </li>
        ))}
      </ul>
      {more && <p className="text-xs mt-2" style={C.muted}>{WORDING.findMore}</p>}
    </div>
  )
}
