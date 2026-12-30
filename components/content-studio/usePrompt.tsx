// The prompt of a maker (PA5): it follows the choices, a late answer to older choices is dropped, and one that could not be made
// says so beside its buttons, with a press that asks again. Without that press the buttons stayed off until a choice was changed.
// Client screens only: it holds state.
import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { BUTTON, C, NOTE } from './styles'
import { failure, jsonPost } from './view'

const WAIT_MS = 400
export interface PromptState<T> { prompt: T | null; error: string | null; again: () => void }

/** `key`: the choices as JSON, or '' while they are not whole. `bodyOf` makes the request of them and must be a constant of its file. */
export function usePrompt<T extends object, K>(apiBase: string, key: string, bodyOf: (choices: K) => unknown): PromptState<T> {
  const [got, setGot] = useState<{ key: string; value: T } | null>(null)
  const [failed, setFailed] = useState<{ key: string; text: string } | null>(null)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    setGot(null); setFailed(null)
    if (!key) return
    let live = true
    const timer = setTimeout(() => { void (async () => {
      try {
        const res = await adminFetch(`${apiBase}/prompt`, jsonPost(bodyOf(JSON.parse(key) as K)))
        if (!live) return
        if (!res.ok) {
          // Signed out: the page says so by itself; after signing in again the press beside the buttons is still needed.
          const text = res.signedOut ? WORDING.promptNotRead : await failure(res)
          if (live) setFailed({ key, text })
          return
        }
        const value = (await res.json()) as T
        if (live) setGot({ key, value })
      } catch {
        if (live) setFailed({ key, text: WORDING.promptNotRead })
      }
    })() }, WAIT_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [apiBase, key, turn, bodyOf])
  const again = useCallback(() => setTurn(n => n + 1), [])
  return { prompt: got !== null && got.key === key ? got.value : null, error: failed !== null && failed.key === key ? failed.text : null, again }
}

/** A thing that could not be read, and the press that reads it again. */
export function NotRead({ error, again, className = 'mt-4' }: { error: string | null; again: () => void; className?: string }) {
  return (
    <div aria-live="polite">
      {error !== null && (
        <div className={`${NOTE} ${className}`} style={C.danger}>
          <p className="mb-2 text-inherit">{error}</p>
          <button type="button" className={BUTTON} style={C.idle} onClick={again}><RefreshCw size={14} aria-hidden="true" />{WORDING.tryAgain}</button>
        </div>
      )}
    </div>
  )
}
