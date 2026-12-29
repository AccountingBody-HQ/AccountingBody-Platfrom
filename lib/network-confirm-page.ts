// lib/network-confirm-page.ts — the small page the link of the first e-mail opens (A1-3). The address is
// confirmed only when its ONE button is pressed (a POST), so a mail service that opens links by machine
// cannot confirm an address. The page stands alone: no site script, no statistics, no outside file, so the
// token in its address is seen by nothing else. Pure: it returns the whole page as text.
import { escapeHtml } from '@/lib/html-escape'
import { goldOn } from '@/lib/email-colours'

export interface ConfirmPageBrand { name: string; color: string }

export const CONFIRM_PAGE_WORDS = {
  heading: 'Confirm Your Email Address',
  application: 'Press the button below to confirm your email address. Your application is complete only once you do.',
  payroll: 'Press the button below to confirm your email address. Your registration is complete only once you do.',
  button: 'Confirm my email address',
  notYou: (brand: string) => `If you did not apply to ${brand}, you can close this page.`,
} as const

export function confirmPageHtml(brand: ConfirmPageBrand, opts: { token: string; door: string | null; payroll: boolean }): string {
  const w = CONFIRM_PAGE_WORDS
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Confirm your email address — ${escapeHtml(brand.name)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
  <main style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:${brand.color};padding:32px 40px;">
      <p style="color:${goldOn(brand.color)};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${escapeHtml(brand.name)}</p>
      <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${w.heading}</h1>
    </div>
    <div style="padding:32px 40px;">
      <p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 24px;">${opts.payroll ? w.payroll : w.application}</p>
      <form method="post" style="margin:0 0 24px;">
        <input type="hidden" name="token" value="${escapeHtml(opts.token)}">
        ${opts.door ? `<input type="hidden" name="door" value="${escapeHtml(opts.door)}">` : ''}
        <button type="submit" style="background:#C9982A;color:#0C1A3D;font-family:Georgia,serif;font-size:15px;font-weight:700;padding:14px 28px;border:0;border-radius:8px;cursor:pointer;">${w.button}</button>
      </form>
      <p style="color:#64748b;font-size:13px;line-height:1.6;margin:0;">${escapeHtml(w.notYou(brand.name))}</p>
    </div>
  </main>
</body>
</html>`
}
