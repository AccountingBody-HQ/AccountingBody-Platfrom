// WL1: the one letter a new reader gets by itself, at the press of the confirmation: what we send and how often, a link of his
// own to choose, and three good places to start. Server only. It goes once, to the address that was confirmed a moment ago, and
// it carries the same way out as every issue. What could not be sent is not sent again: the subscription stands either way.
import { escapeHtml } from './html-escape'
import { checkEmailSend } from './email-check'
import { reportServerError } from './report-error'
import { errorCode, newsletterBrand, newsletterEmailHtml, NEWSLETTER_SENDER } from './newsletter-signup'
import { choicesUrl, listUnsubscribeHeaders, unsubscribeUrl, type NewsletterPlatform } from './newsletter-tokens'
import type { IssueMailer } from './newsletter-send'

/** Three places on the reader's own site, each with what is found there. */
export const WELCOME_PLACES: Record<NewsletterPlatform, readonly { name: string; path: string; more: string }[]> = {
  ab: [
    { name: 'Free courses', path: '/free-courses', more: 'whole courses, lesson by lesson, with nothing to sign up for' },
    { name: 'Practice questions', path: '/practice-questions', more: 'every answer explained' },
    { name: 'Jobs', path: '/jobs', more: 'accounting and finance jobs from employers and job boards' },
  ],
  et: [
    { name: 'ETICPA study', path: '/study/eticpa', more: 'the modules of each level, free to read' },
    { name: 'Mock exams', path: '/study/mock-exams', more: 'try yourself before the day' },
    { name: 'Scholarships', path: '/scholarships', more: 'funding for study at home and abroad, with how and when to apply' },
  ],
}

export const WELCOME_WORDS = {
  subject: (site: string) => `Welcome to ${site}: you are on the list`,
  heading: 'You are on the list.',
  text: 'Thank you for confirming. We write about once a week, on jobs, study and exams, news and scholarships. You get all of it unless you choose.',
  choose: 'Choose what we send you',
  places: 'Three good places to start:',
  why: (domain: string) => `You get this e-mail because you have just confirmed your subscription at ${domain}.`,
  leave: 'Unsubscribe',
} as const

/** The letter in both forms; the links are the reader's own. */
export function welcomeLetter(platform: NewsletterPlatform, links: { choices: string; unsubscribe: string }): { subject: string; html: string; text: string } {
  const brand = newsletterBrand(platform), W = WELCOME_WORDS, places = WELCOME_PLACES[platform].map(p => ({ ...p, url: `https://${brand.domain}${p.path}` }))
  const html = newsletterEmailHtml({
    brand,
    heading: W.heading,
    textHtml: escapeHtml(W.text) + '<br><br><strong>' + escapeHtml(W.places) + '</strong><br>' + places.map(p => `<a href="${escapeHtml(p.url)}" style="color:#1d4ed8;">${escapeHtml(p.name)}</a>: ${escapeHtml(p.more)}.`).join('<br>'),
    buttonLabel: escapeHtml(W.choose),
    buttonUrl: escapeHtml(links.choices),
    small: escapeHtml(W.why(brand.domain)) + ` <a href="${escapeHtml(links.unsubscribe)}" style="color:#64748b;">${W.leave}</a>`,
  })
  const text = [W.heading, '', W.text, '', W.places, ...places.map(p => `- ${p.name}: ${p.more}. ${p.url}`), '', `${W.choose}: ${links.choices}`, '', '--', W.why(brand.domain), `${W.leave}: ${links.unsubscribe}`, ''].join('\n')
  return { subject: W.subject(brand.name), html, text }
}

/** Sends it; true when the mail service took it. Never throws: the press of the confirmation has done its work already. */
export async function sendWelcome(resend: IssueMailer, reader: { id: string; email: string; platform: NewsletterPlatform }): Promise<boolean> {
  try {
    const { id, platform } = reader, brand = newsletterBrand(platform)
    const [choices, unsubscribe, headers] = await Promise.all([choicesUrl(id, platform), unsubscribeUrl(id, platform), listUnsubscribeHeaders(id, platform)])
    const letter = welcomeLetter(platform, { choices, unsubscribe })
    return checkEmailSend(await resend.emails.send({ from: `${brand.name} <${NEWSLETTER_SENDER}>`, to: reader.email, ...letter, headers }, { idempotencyKey: `welcome/${id}` }), 'newsletter welcome', true)
  } catch (error) {
    console.error('newsletter welcome not sent', errorCode(error))
    reportServerError('newsletter welcome not sent', error, { area: 'public' })
    return false
  }
}
