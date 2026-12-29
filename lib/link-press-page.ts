// lib/link-press-page.ts — the small page that a link of an e-mail opens when the link would change something (LK1).
// Many mail services open every link of an e-mail by machine to look for harm. A link that acts when it is opened is then
// pressed by nobody: an address counts as confirmed, a hiring brief is confirmed, or cancelled and deleted. So opening
// the link changes nothing; it shows this page, and its ONE button (a POST) does the thing.
// The page stands alone: no site script, no statistics, no outside file, so the token in its address is seen by nothing
// else. Pure: it returns the whole page as text. The first of its kind is the network application's (A1-3).
import { NextResponse } from 'next/server'
import { escapeHtml } from '@/lib/html-escape'
import { goldOn } from '@/lib/email-colours'

export interface PressPageBrand { name: string; color: string }
export interface PressPage {
  heading: string
  /** What it is about, for example the role and the company of a brief; left out when empty. */
  about?: string
  text: string
  button: string
  note: string
  /** The hidden fields the button sends: the token, and what else the route needs to know. */
  fields: Readonly<Record<string, string>>
}

export function pressPageHtml(brand: PressPageBrand, page: PressPage): string {
  const fields = Object.entries(page.fields).map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`).join('\n        ')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(page.heading)} — ${escapeHtml(brand.name)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
  <main style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:${brand.color};padding:32px 40px;">
      <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${escapeHtml(brand.name)}</p>
      <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${escapeHtml(page.heading)}</h1>
    </div>
    <div style="padding:32px 40px;">
      ${page.about ? `<p style="color:#1e293b;font-size:15px;font-weight:700;line-height:1.5;margin:0 0 12px;overflow-wrap:anywhere;">${escapeHtml(page.about)}</p>\n      ` : ''}<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">${escapeHtml(page.text)}</p>
      <form method="post" style="margin:0 0 24px;">
        ${fields}
        <button type="submit" style="background:#C9982A;color:#0C1A3D;font-family:Georgia,serif;font-size:15px;font-weight:700;padding:14px 28px;border:0;border-radius:8px;cursor:pointer;">${escapeHtml(page.button)}</button>
      </form>
      <p style="color:#64748b;font-size:13px;line-height:1.6;margin:0;">${escapeHtml(page.note)}</p>
    </div>
  </main>
</body>
</html>`
}

export function pressPage(brand: PressPageBrand, page: PressPage): NextResponse {
  return new NextResponse(pressPageHtml(brand, page), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}

/** The text fields a button sent; none for a body that is no form (nobody pressed the page's button). */
export async function pressedFields(req: Request, names: readonly string[]): Promise<Record<string, string | null>> {
  const form = await req.formData().catch(() => null)
  return Object.fromEntries(names.map((n) => { const v = form?.get(n); return [n, typeof v === 'string' && v !== '' ? v : null] }))
}

/** A hiring brief's e-mail says that its confirm and edit links work for 7 days. Cancelling works for as long as the brief waits. */
export const BRIEF_LINK_MS = 7 * 24 * 60 * 60 * 1000
export const briefLinkFresh = (createdAt: string | null | undefined, now = Date.now()) => !createdAt || now - Date.parse(createdAt) <= BRIEF_LINK_MS

export const PRESS_WORDS = {
  brief: {
    confirm: { heading: 'Confirm Your Hiring Brief', text: 'Press the button below to confirm this brief. Our team reads it only once you do.', button: 'Confirm this brief', note: 'If you did not send this brief, you can close this page.' },
    cancel: { heading: 'Cancel Your Hiring Brief', text: 'Press the button below to cancel this brief. It is then deleted and cannot be brought back.', button: 'Cancel and delete this brief', note: 'If you want to keep the brief, close this page.' },
  },
  register: { heading: 'Confirm Your Email Address', text: 'Press the button below to confirm your email address. Your registration is complete only once you do.', button: 'Confirm my email address', note: (brand: string) => `If you did not register with ${brand}, you can close this page.` },
  newsletter: { heading: 'Confirm Your Subscription', text: 'Press the button below to confirm that you want our emails. You are subscribed only once you do.', button: 'Confirm my subscription', note: 'If you did not ask for this, you can close this page: you will not be subscribed.' },
} as const
