'use client'
// The reply to somebody who wrote to us (PA1; it stood in AdminActions). The server reads the address and the name from
// the record. The written words stay until the reply is sent, also when the window is closed, and one written reply has
// one key, so that a second press after a lost answer never sends it twice.
import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminFetch } from '@/lib/admin-fetch'
import { REPLY_WORDS, type PersonTable } from '@/lib/admin-records'

interface ReplyButtonProps { table: PersonTable; id: string; email: string; subject?: string; name?: string | null }

export default function ReplyButton({ table, id, email, subject, name }: ReplyButtonProps) {
  const router = useRouter(), field = useId()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [said, setSaid] = useState<{ words: string; ok: boolean } | null>(null)
  // The last press got no answer: what was written then may have gone out.
  const unsure = useRef(false)
  const key = useRef(''), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), text = useRef<HTMLTextAreaElement>(null)
  const close = () => { setOpen(false); button.current?.focus() }

  useEffect(() => { if (open) text.current?.focus() }, [open])

  if (!email) return null
  const line = (subject || 'Re: Your enquiry').replace(/\s+/g, ' ').trim()

  // Escape closes; Tab stays inside the window.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return }
    if (e.key !== 'Tab' || !box.current) return
    const all = Array.from(box.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea'))
    const first = all[0], last = all[all.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  const send = async () => {
    if (sending || !message.trim()) return
    if (!key.current) key.current = crypto.randomUUID()
    setSending(true); setSaid(null)
    try {
      const res = await adminFetch('/api/roodber8/reply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ table, id, subject: line, message, key: key.current }),
      })
      const body = await res.json().catch(() => null) as { error?: unknown; noted?: unknown } | null
      if (!res.ok || !body) { setSaid({ words: typeof body?.error === 'string' ? body.error : REPLY_WORDS.maybe, ok: false }); unsure.current = body === null || body.error === REPLY_WORDS.maybe; return }
      setSaid({ words: body.noted === false ? REPLY_WORDS.notNoted : REPLY_WORDS.noted, ok: true })
      setMessage(''); key.current = ''; unsure.current = false; close(); router.refresh()
    } catch {
      unsure.current = true
      setSaid({ words: REPLY_WORDS.maybe, ok: false })
    } finally { setSending(false) }
  }

  return (
    <>
      <button ref={button} onClick={() => { setSaid(null); setOpen(true) }}
        className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors"
        style={{ background: 'rgba(37,99,235,0.1)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>
        ✉ {message.trim() ? 'Reply (not sent yet)' : 'Reply'}
      </button>
      <span role="status" className={!open && said ? 'text-xs font-semibold' : 'sr-only'} style={{ color: said?.ok ? '#34d399' : '#f87171' }}>{!open && said ? said.words : ''}</span>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }}>
          <div ref={box} role="dialog" aria-modal="true" aria-labelledby={field + '-h'} onKeyDown={onKey}
            className="w-full max-w-lg rounded-2xl p-6 space-y-4" style={{ background: '#0d1424', border: '1px solid #1a2238' }}>
            <div className="flex items-center justify-between">
              <h2 id={field + '-h'} className="text-white font-bold text-sm">Reply to {name || email}</h2>
              <button onClick={close} aria-label="Close" className="text-slate-400 hover:text-white text-lg leading-none">×</button>
            </div>
            <div className="rounded-lg px-3 py-2 text-xs break-words" style={{ background: 'rgba(255,255,255,0.04)', color: '#94a3b8' }}>
              <span className="font-semibold">To:</span> {email}<br/>
              <span className="font-semibold">Subject:</span> {line}<br/>
              The e-mail begins “Dear {name?.trim() || 'there'},” and ends with our name.
            </div>
            <label htmlFor={field} className="sr-only">Your reply</label>
            <textarea id={field} ref={text} rows={7} value={message} maxLength={20000} disabled={sending}
              onChange={e => { setMessage(e.target.value); key.current = ''; if (unsure.current) setSaid({ words: REPLY_WORDS.changed, ok: false }) }}
              placeholder="Type your reply here…"
              className="w-full rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', border: '1px solid #1a2238' }} />
            {said && <p role="alert" className="text-xs" style={{ color: said.ok ? '#34d399' : '#f87171' }}>{said.words}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={close} className="text-xs font-semibold px-4 py-2 rounded-lg"
                style={{ background: 'rgba(255,255,255,0.06)', color: '#94a3b8' }}>
                {message.trim() ? 'Close and keep the text' : 'Close'}
              </button>
              <button onClick={send} disabled={sending || !message.trim()}
                className="text-xs font-semibold px-4 py-2 rounded-lg disabled:opacity-50"
                style={{ background: '#2563eb', color: '#fff' }}>
                {sending ? 'Sending…' : 'Send Reply'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
