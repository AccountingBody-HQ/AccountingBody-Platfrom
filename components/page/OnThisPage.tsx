// components/page/OnThisPage.tsx — the PAGE STANDARD jump list for long pages
// (§8; W3-2). Server-safe and client-safe: plain links, no hooks, no storage.
import type { NoteHeading } from '@/lib/note-contents'

export function OnThisPage({ headings }: { headings: NoteHeading[] }) {
  if (headings.length === 0) return null
  return (
    <nav aria-label="On this page" className="mb-10 bg-slate-50 border border-slate-200 rounded-2xl p-5 md:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">On this page</p>
      <ol className="space-y-2 list-decimal list-inside marker:text-slate-500">
        {headings.map(h => (
          <li key={h.id} className="text-sm leading-snug">
            <a
              href={`#${h.id}`}
              className="text-navy-800 hover:text-navy-950 hover:underline underline-offset-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2"
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
