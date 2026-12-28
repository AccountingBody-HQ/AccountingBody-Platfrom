'use client'

// A video on a public page (release C1). Until the visitor presses play this is a button and text of our own: no
// frame, picture or script of YouTube is on the page. The words of the video stand beneath it for everyone.
import { useRef, useState } from 'react'
import type { PublicVideo } from '@/lib/media-public'
import { clockOf, paragraphsOf, playerAddress } from '@/lib/media-video'
import { VIDEO_WORDING as W } from '@/lib/media-wording'

export default function VideoPlayer({ video, title }: { video: PublicVideo; title: string }) {
  const [playing, setPlaying] = useState(false)
  const frame = useRef<HTMLIFrameElement | null>(null)
  return (
    <section aria-label={W.title} className="mb-10 rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="relative w-full aspect-video bg-navy-950">
        {playing ? (
          <iframe ref={frame} src={playerAddress(video.id)} title={W.frame(title)} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="absolute inset-0 w-full h-full" onLoad={() => frame.current?.focus()} />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-white focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-gold-500">
            <span className="w-16 h-16 rounded-full bg-gold-500 flex items-center justify-center" aria-hidden="true">
              <svg className="w-7 h-7 text-navy-950 ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
            </span>
            <span className="font-semibold">{W.play}</span>
            <span className="text-sm text-white/80">{W.length(clockOf(video.seconds))}</span>
          </button>
        )}
      </div>
      <div className="px-5 py-4">
        <p className="text-xs text-slate-600 leading-relaxed">{W.notice}</p>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-navy-950 py-1">{W.moreTitle}</summary>
          <div className="mt-2 space-y-3 text-sm text-slate-700 leading-relaxed">{paragraphsOf(video.transcript).map((p, i) => <p key={i}>{p}</p>)}</div>
        </details>
      </div>
    </section>
  )
}
