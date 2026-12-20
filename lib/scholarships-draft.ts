// SC-1 (D691): "Draft from official page". The admin gives the provider's
// official https page; the AI reads ONLY that site (web fetch limited to its
// host) and returns one JSON object in our own words. Nothing is published:
// the result fills the form as a draft for the admin to check (D678: official
// sources only, every listing approved by the admin). The same prompt is
// offered for "Copy prompt" (the owner's own AI, D379 pattern). The key is
// read and the client made inside the call (CLAUDE.md §5); neither the prompt
// nor the answer is ever logged.
import Anthropic from '@anthropic-ai/sdk'
import { reportServerError } from '@/lib/report-error'
import { AI_TIMEOUT_MS, STUDIO_MODEL } from '@/lib/content-studio/config'
import {
  SCHOLARSHIP_FIELDS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_KINDS, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS,
  inputFrom, isHttpsUrl, type ScholarshipInput,
} from '@/lib/scholarships-rules'

export const DRAFT_MAX_OUTPUT_TOKENS = 4000
/** At most this many pages of the official site are read for one draft. */
export const DRAFT_MAX_FETCHES = 4
/** A fetched page is cut to about this many tokens (a long page costs time and money). */
export const DRAFT_MAX_CONTENT_TOKENS = 40000
/** A long turn that pauses ("pause_turn") is continued at most this many times. */
export const DRAFT_MAX_CONTINUES = 2

/**
 * True when a source's host belongs to the official site: the same host, a
 * sub-host of it, or the official host is exactly "www." + that host. A
 * parent such as "de" (of "www.daad.de") or "github.io" is never enough.
 */
export function sameSite(sourceHost: string, officialHost: string): boolean {
  return sourceHost === officialHost || sourceHost.endsWith('.' + officialHost) || officialHost === 'www.' + sourceHost
}

/** The host the draft may read: the official page's own host (lower case). */
export function draftHost(url: string): string | null {
  if (!isHttpsUrl(url)) return null
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function draftPrompt(url: string, today: string): string {
  return [
    `Read the official scholarship page ${url} (and, if needed, other pages of the same website only).`,
    'Write ONE JSON object and nothing else, describing the scholarship for a directory for accounting and finance students.',
    'Rules: use ONLY what the official pages say; write every text in your own plain English words (never copy sentences);',
    'leave a field empty ("" or [] or null) when the pages do not say it; never guess dates, amounts or countries.',
    'Fields:',
    '{"title": string, "provider": string (who funds it), "kind": one of ' + JSON.stringify(SCHOLARSHIP_KINDS) + ',',
    ' "levels": array of ' + JSON.stringify(SCHOLARSHIP_LEVELS) + ', "fields": array of ' + JSON.stringify(SCHOLARSHIP_FIELDS) + ' ("any" when any subject),',
    ' "funding": one of ' + JSON.stringify(SCHOLARSHIP_FUNDING) + ', "summary": at most 2 sentences, "benefits": what it pays for,',
    ' "eligibility": who can apply, "howToApply": the steps, "destinationRegion": one of ' + JSON.stringify(SCHOLARSHIP_REGIONS) + ',',
    ' "destinationCountries": ISO 3166-1 alpha-2 codes of where you study, "eligibleAll": true only if citizens of every country may apply,',
    ' "eligibleCountries": ISO alpha-2 codes of eligible citizenships when the page lists them, "eligibilityNote": short note such as "Commonwealth citizens",',
    ' "opensOn": "YYYY-MM-DD" or null, "deadline": "YYYY-MM-DD" or null, "deadlineNote": e.g. "varies by university", "recurring": true if it runs every year,',
    ' "usualOpenMonth": 1-12 or null, "officialUrl": "' + url + '", "applyUrl": https address or "",',
    ' "sources": [{"label": short page name, "url": the https page you read, "readOn": "' + today + '"}] — every page you used}',
  ].join('\n')
}

/** The JSON object inside an answer (the first { … last }), or null. */
function jsonIn(text: string): unknown {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    return JSON.parse(text.slice(a, b + 1))
  } catch {
    return null
  }
}

export type DraftResult = { ok: true; draft: ScholarshipInput; dropped: number } | { ok: false; reason: 'no-json' | 'not-official' }

/**
 * An AI answer (or pasted "Copy prompt" answer) → a draft input. The official
 * page is always the one the admin gave; a source on another host is dropped
 * (counted), so a draft never cites a third-party site.
 */
export function parseDraft(text: string, url: string): DraftResult {
  const host = draftHost(url)
  if (!host) return { ok: false, reason: 'not-official' }
  const raw = jsonIn(text)
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'no-json' }
  const draft = inputFrom({ ...(raw as Record<string, unknown>), officialUrl: url })
  const kept = draft.sources.filter(s => { const h = draftHost(s.url); return h !== null && sameSite(h, host) })
  const dropped = draft.sources.length - kept.length
  if (draft.applyUrl && !isHttpsUrl(draft.applyUrl)) draft.applyUrl = ''
  return { ok: true, draft: { ...draft, sources: kept }, dropped }
}

export type DraftAnswer = { ok: true; text: string } | { ok: false }

/** One AI request with web fetch limited to the official page's host; a paused turn is continued (at most DRAFT_MAX_CONTINUES times). */
export async function askDraft(url: string, today: string): Promise<DraftAnswer> {
  const key = process.env.ANTHROPIC_API_KEY
  const host = draftHost(url)
  if (!key || !host) return { ok: false }
  try {
    const client = new Anthropic({ apiKey: key, timeout: AI_TIMEOUT_MS, maxRetries: 0 })
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: draftPrompt(url, today) }]
    let text = ''
    for (let turn = 0; turn <= DRAFT_MAX_CONTINUES; turn++) {
      const message = await client.messages.create({
        model: STUDIO_MODEL,
        max_tokens: DRAFT_MAX_OUTPUT_TOKENS,
        tools: [{ type: 'web_fetch_20250910', name: 'web_fetch', allowed_domains: [host], max_uses: DRAFT_MAX_FETCHES, max_content_tokens: DRAFT_MAX_CONTENT_TOKENS }],
        messages,
      })
      text += message.content.map(block => (block.type === 'text' ? block.text : '')).join('')
      if (message.stop_reason !== 'pause_turn') break
      messages.push({ role: 'assistant', content: message.content })
    }
    if (text.trim() === '') return { ok: false }
    return { ok: true, text }
  } catch (error) {
    reportServerError('admin scholarship draft AI call failed', error, { area: 'admin' })
    return { ok: false }
  }
}
