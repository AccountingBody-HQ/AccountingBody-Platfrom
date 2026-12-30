'use client'

// The Content Studio's "Social posting" tab (D414, E5-1): the old Studio page's
// Social Posting panel, moved here with the same server route, the same steps
// and the same texts (all from WORDING). The old page's daily "posted today"
// tick is not carried over: it belonged to the old daily session board. The
// Post button's blue is Facebook's darker shade, so white text reaches 4.5:1.
// State lives in memory only: a reload starts again.
import { useEffect, useState } from 'react'
import { holdsWork } from './leave'
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, RefreshCw, Share2, Sparkles } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { MatchList, useContentSearch } from './ContentSearch'
import Say from './Say'
import { copyText, jsonPost } from './view'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from './styles'

const FACEBOOK_PAGE = 'https://www.facebook.com/profile.php?id=1221866157684247'
const LINKEDIN = 'https://www.linkedin.com'

export default function SocialPoster({ socialUrl, apiBase, onUnsaved, onSays, ask }: { socialUrl: string; apiBase: string; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: (run: () => void, from?: HTMLElement | null) => void }) {
  const [contentId, setContentId] = useState('')
  const [contentType, setContentType] = useState<'article' | 'pq' | null>(null)
  const [contentTitle, setContentTitle] = useState<string | null>(null)
  const [idError, setIdError] = useState<string | null>(null)
  const [includeLink, setIncludeLink] = useState(true)
  const [caption, setCaption] = useState('')
  const [generating, setGenerating] = useState(false)
  const [posting, setPosting] = useState(false)
  const [posted, setPosted] = useState(false)
  const [postId, setPostId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [linkedIn, setLinkedIn] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => { setLinkedIn('idle') }, [caption])
  // P-2 (D434): Find turns an ID, an address or title words into the note or set to post about.
  const finder = useContentSearch(apiBase, 'notes-and-sets')
  const [chosen, setChosen] = useState<string | null>(null)
  const choose = (id: string, title: string) => {
    finder.clear()
    setContentId(id)
    setIdError(null)
    setChosen(WORDING.findChosen(id, title))
  }
  const findContent = async () => {
    setChosen(null)
    const one = await finder.search(contentId)
    if (one) choose(one.contentId, one.title)
  }

  async function generate() {
    const id = contentId.trim().toUpperCase()
    if (!id.startsWith('AB-ART-') && !id.startsWith('AB-QZ-')) {
      setIdError(WORDING.socialIdInvalid)
      return
    }
    setIdError(null)
    setGenerating(true)
    setError(null)
    setCaption('')
    setContentType(null)
    setContentTitle(null)
    try {
      const res = await adminFetch(socialUrl, jsonPost({ action: 'generate', contentId: id, includeLink }))
      if (res.signedOut) return
      const data = await res.json() as { caption?: string; title?: string; error?: string }
      if (!res.ok) { setError(res.said ? data.error ?? WORDING.aiFailed : WORDING.aiFailed); return }
      setCaption(data.caption ?? '')
      setContentType(id.startsWith('AB-ART-') ? 'article' : 'pq')
      setContentTitle(data.title ?? null)
    } catch {
      setError(WORDING.aiFailed)
    } finally {
      setGenerating(false)
    }
  }

  async function post() {
    if (!caption.trim()) return
    setPosting(true)
    setError(null)
    try {
      const res = await adminFetch(socialUrl, jsonPost({ action: 'post', caption, includeLink }))
      if (res.signedOut) return
      const data = await res.json() as { success?: boolean; postId?: string; error?: string }
      // Without a sentence of the route nobody knows whether the post went out: a second press would post it twice (PA5).
      if (!res.ok) { setError(res.said ? data.error ?? WORDING.socialPostUnsure : WORDING.socialPostUnsure); return }
      setPosted(true)
      setPostId(data.postId ?? null)
    } catch {
      setError(WORDING.socialPostUnsure)
    } finally {
      setPosting(false)
    }
  }

  function startAgain() {
    setCaption('')
    setPosted(false)
    setPostId(null)
    setError(null)
    setContentId('')
    finder.clear()
    setChosen(null)
    setContentType(null)
    setContentTitle(null)
    setIncludeLink(true)
  }

  // MH3: tell the Studio whether leaving would lose anything here.
  const held = holdsWork({ answer: posted ? '' : caption, running: generating || posting })
  useEffect(() => { onUnsaved?.(held) }, [held, onUnsaved])
  // MH4: tell the Studio when this tool has said something (an error, a result of a finished call), so its tab can carry a mark while it is hidden.
  const says = error !== null || idError !== null || posted
  useEffect(() => { onSays?.(says) }, [says, onSays])
  // MH4: a press that would replace work this tool holds asks first, through the Studio's ONE question.
  const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1">
        <Share2 size={16} style={C.gold} />
        <h2 className={HEADING}>{WORDING.tabSocial}</h2>
      </div>
      <p className={`${HELP} mb-5`} style={C.muted}>{WORDING.socialHelp}</p>

      <div className="flex flex-col gap-2 mb-5">
        <label htmlFor="cs-s-what" className={HEADING}>{WORDING.socialBoxLabel}</label>
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <input
            id="cs-s-what"
            aria-describedby="cs-s-what-help"
            disabled={generating || posting}
            value={contentId}
            maxLength={300}
            onKeyDown={e => { if (e.key === 'Enter' && !finder.searching && contentId.trim() !== '') void findContent() }}
            onChange={e => { const typedNow = e.target.value; orAsk(() => {
              finder.clear()
              setChosen(null)
              setContentId(typedNow)
              setIdError(null)
              setCaption('')
              setPosted(false)
              setError(null)
              setContentType(null)
              setContentTitle(null)
            }, e.currentTarget) }}
            placeholder={WORDING.socialIdPlaceholder}
            className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`}
            style={C.input}
          />
          <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={generating || posting || finder.searching || contentId.trim() === ''} onClick={() => void findContent()}>
            {finder.searching ? WORDING.finding : WORDING.findButton}
          </button>
          {contentId.trim() !== '' && (
            <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={generating || posting}
              onClick={e => orAsk(() => { finder.clear(); setChosen(null); setContentId(''); setIdError(null); setCaption(''); setPosted(false); setError(null); setContentType(null); setContentTitle(null) }, e.currentTarget)}>{WORDING.planSearchClear}</button>
          )}
        </div>
        {chosen && <p className="text-xs" style={C.successText}>{chosen}</p>}

        {finder.matches && (
          <MatchList matches={finder.matches} more={finder.more} disabled={generating || posting || finder.searching}
            onPick={m => choose(m.contentId, m.title)} />
        )}
        <Say text={finder.message ?? idError} />
        <p id="cs-s-what-help" className="text-xs" style={C.muted}>{WORDING.socialIdHint}</p>
      </div>

      <div className="rounded-xl p-4 mb-4" style={C.input}>
        <div className="flex items-center gap-2 mb-3">
          <div aria-hidden="true" className="w-6 h-6 rounded flex items-center justify-center text-white font-black text-xs" style={{ background: '#1877F2' }}>{WORDING.socialFacebookMark}</div>
          <p className="text-sm font-bold text-white">{WORDING.socialFacebookTitle}</p>
        </div>

        {contentType && (
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            <span className="px-2 py-1 rounded-lg w-fit text-xs font-semibold" style={contentType === 'article' ? C.warning : C.success}>
              {contentType === 'article' ? WORDING.socialArticlePost : WORDING.socialQuestionsPost}
            </span>
            {contentTitle && <span className="text-xs" style={C.muted}>{contentTitle}</span>}
          </div>
        )}

        {!caption && !posted && (
          <label className="flex items-start gap-2 mb-3 cursor-pointer">
            <input
              type="checkbox"
              checked={includeLink}
              onChange={e => {
                setIncludeLink(e.target.checked)
                setCaption('')
                setPosted(false)
                setError(null)
              }}
              className="w-4 h-4 rounded mt-0.5"
            />
            <span>
              <span className="block text-sm font-semibold text-white">{WORDING.socialIncludeLink}</span>
              <span className="block text-xs mt-0.5" style={C.muted}>{WORDING.socialIncludeLinkHelp}</span>
            </span>
          </label>
        )}

        {!caption && !posted && (
          <button type="button" onClick={generate} disabled={generating || !contentId.trim()} className={BUTTON} style={C.active}>
            {generating
              ? <><Loader2 size={15} className="animate-spin" /> {WORDING.socialGenerating}</>
              : <><Sparkles size={15} /> {WORDING.socialGenerate}</>}
          </button>
        )}

        {caption && !posted && (
          <div className="flex flex-col gap-3">
            <textarea
              value={caption}
              onChange={e => setCaption(e.target.value)}
              aria-label={WORDING.socialFacebookTitle}
              disabled={posting}
              className={FIELD}
              style={{ ...C.input, height: 220, resize: 'vertical', lineHeight: 1.7 }}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={post} disabled={posting || !caption.trim()} className={BUTTON} style={{ background: '#166FE5', color: '#fff', border: '1px solid #166FE5' }}>
                {posting
                  ? <><Loader2 size={15} className="animate-spin" /> {WORDING.socialPosting}</>
                  : <><Share2 size={15} /> {WORDING.socialPost}</>}
              </button>
              <button type="button" onClick={e => orAsk(() => { setCaption(''); setPosted(false); setError(null) }, e.currentTarget)} disabled={generating || posting} className={BUTTON} style={C.idle}>
                <RefreshCw size={13} /> {WORDING.socialRegenerate}
              </button>
            </div>
          </div>
        )}

        {posted && (
          <div className="flex flex-col gap-2">
            <Say good news={postId} text={<span className="flex items-center gap-2 text-sm font-bold"><Check size={14} aria-hidden="true" />{WORDING.socialPosted(postId)}</span>} />
            {!includeLink && (
              <div className="rounded-xl p-3 flex items-center gap-2" style={C.warning}>
                <AlertTriangle size={13} className="shrink-0" />
                <p className="text-inherit text-xs">{WORDING.socialLinkReminder}</p>
              </div>
            )}
            <a href={FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline flex items-center gap-1 w-fit" style={C.gold}>
              {WORDING.socialViewOnFacebook} <ExternalLink size={10} />
            </a>
            <button type="button" onClick={startAgain} className={`${BUTTON} mt-2 w-fit`} style={C.idle}>
              <RefreshCw size={13} /> {WORDING.socialPostAnother}
            </button>
          </div>
        )}

        <Say className="mt-2" news={error} text={error && <span className="flex items-center gap-2"><AlertTriangle size={13} className="shrink-0" aria-hidden="true" />{error}</span>} />
      </div>

      <div className="rounded-xl p-4" style={C.input}>
        <div className="flex items-center gap-2 mb-3">
          <div aria-hidden="true" className="w-6 h-6 rounded flex items-center justify-center text-white font-black text-xs" style={{ background: '#0A66C2' }}>{WORDING.socialLinkedInMark}</div>
          <p className="text-sm font-bold text-white">{WORDING.socialLinkedInTitle}</p>
          <span className="text-xs px-2 py-0.5 rounded-lg ml-auto" style={C.warning}>{WORDING.socialLinkedInBadge}</span>
        </div>
        <p className="text-xs mb-3" style={C.muted}>{WORDING.socialLinkedInHelp}</p>
        {caption ? (
          <>
          <button
            type="button"
            onClick={async () => {
              const good = await copyText(caption)
              setLinkedIn(good ? 'copied' : 'failed')
              if (good) window.open(LINKEDIN, '_blank', 'noopener,noreferrer')
            }}
            className={BUTTON}
            style={{ background: '#0A66C2', color: '#fff', border: '1px solid #0A66C2' }}>
            <Copy size={13} /> {WORDING.socialCopyLinkedIn}
          </button>
          <p role="status" className="text-xs mt-2" style={C.successText}>{linkedIn === 'copied' ? WORDING.socialLinkedInCopied : ''}</p>
          {linkedIn === 'failed' && (
            <>
              <p id="cs-s-copy-failed" role="alert" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
              <textarea readOnly aria-labelledby="cs-s-copy-failed" className={`${FIELD} mt-2`} rows={6} style={C.input} value={caption} />
            </>
          )}
          </>
        ) : (
          <p className="text-xs" style={C.muted}>{WORDING.socialLinkedInWait}</p>
        )}
      </div>
    </div>
  )
}
