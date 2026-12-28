// SC-1 + SC-5 (D691, D722–D724): the pure helpers for scholarship sources and
// pasted AI answers — which host is the official site, which pages belong to
// the same organisation, and turning an answer into a draft. No database, no
// network, no AI client: safe in the admin screen's browser code.
import { withoutMadeWithAi } from '@/lib/content-engine/packs/made-with-ai'
import { inputFrom, isHttpsUrl, type ScholarshipInput } from '@/lib/scholarships-rules'

/**
 * True when a source's host belongs to the official site: the same host, a
 * sub-host of it, or the official host is exactly "www." + that host. A
 * parent such as "de" (of "www.daad.de") or "github.io" is never enough.
 */
export function sameSite(sourceHost: string, officialHost: string): boolean {
  return sourceHost === officialHost || sourceHost.endsWith('.' + officialHost) || officialHost === 'www.' + sourceHost
}

/** Second-level labels that are generic under a country code (ac.uk, edu.au, go.kr, gov.uk …): the organisation is one label further left. */
const GENERIC_SECOND_LEVEL = new Set(['ac', 'co', 'com', 'edu', 'gov', 'go', 'govt', 'gc', 'gv', 'or', 'org', 'net', 'ne', 'mil', 'nic', 'gob', 'gouv', 'lg', 'ed', 're', 'nhs', 'sch', 'res'])
/** Shared hosting where every customer gets a sub-host: the organisation is the customer's own sub-host. */
const SHARED_HOSTING = [
  'github.io', 'gitlab.io', 'netlify.app', 'vercel.app', 'pages.dev', 'workers.dev', 'r2.dev', 'web.app', 'firebaseapp.com', 'appspot.com', 'herokuapp.com', 'onrender.com', 'fly.dev',
  'blogspot.com', 'wordpress.com', 'substack.com', 'medium.com', 'weebly.com', 'wixsite.com', 'squarespace.com', 'myshopify.com', 'readthedocs.io', 'notion.site', 'webflow.io',
  'azurewebsites.net', 'azurestaticapps.net', 'azureedge.net', 'blob.core.windows.net', 'web.core.windows.net', 'cloudfront.net', 'digitaloceanspaces.com',
  'storage.googleapis.com', 'sharepoint.com', 'google.com', 'sites.google.com',
]

/**
 * The organisation's own domain of a host: www2.daad.de → daad.de,
 * study.unimelb.edu.au → unimelb.edu.au, arts.hku.hk → hku.hk,
 * x.github.io → x.github.io (shared hosting stays per customer). Null for a
 * host that is only a public suffix (de, co.uk, github.io). SC-5b: the
 * LONGEST shared-hosting ending decides (sites.google.com before google.com);
 * every Amazon storage or service host is its own organisation, and so is
 * every blog under any country's blogspot address.
 */
export function organisationDomain(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, '')
  const labels = h.split('.')
  if (labels.length < 2 || labels.some(l => l === '')) return null
  // Amazon's hosts (bucket.s3.eu-west-2.amazonaws.com …) have no fixed depth: each full host stands alone.
  if (h.endsWith('.amazonaws.com')) return h
  // blogspot.com, blogspot.co.uk, blogspot.de …: the blog's own label and everything after it.
  // SC-5c: only when what follows the label is a plain ending (com, de) or a country's generic pair (co.uk, com.au);
  // a host that merely has a label "blogspot" somewhere else is judged by the ordinary rules below.
  const blog = labels.lastIndexOf('blogspot')
  const after = blog >= 0 ? labels.slice(blog + 1) : []
  if (after.length === 1 || (after.length === 2 && after[1].length === 2 && GENERIC_SECOND_LEVEL.has(after[0]))) return blog >= 1 ? labels.slice(blog - 1).join('.') : null
  const shared = SHARED_HOSTING.filter(sfx => h === sfx || h.endsWith('.' + sfx)).sort((a, b) => b.length - a.length)[0]
  if (shared) {
    const n = shared.split('.').length + 1
    return labels.length >= n ? labels.slice(-n).join('.') : null
  }
  const tld = labels[labels.length - 1]
  const n = tld.length === 2 && GENERIC_SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2
  return labels.length >= n ? labels.slice(-n).join('.') : null
}

/** True when two hosts belong to the same organisation (SC-5: sibling sites such as www2.daad.de and www.daad.de). */
export function sameOrganisation(a: string, b: string): boolean {
  const x = organisationDomain(a)
  return x !== null && x === organisationDomain(b)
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
 * page is always the one the admin gave; a source on another organisation's
 * site is dropped (counted), so a draft never cites a third-party site.
 */
export function parseDraft(text: string, url: string): DraftResult {
  const host = draftHost(url)
  if (!host) return { ok: false, reason: 'not-official' }
  const raw = jsonIn(text)
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'no-json' }
  // No text of a listing says how it was written: such a sentence is left out, the rest of the draft stays.
  const said = Object.fromEntries(Object.entries(raw as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? withoutMadeWithAi(v) : v]))
  const draft = inputFrom({ ...said, officialUrl: url })
  // SC-5: a page of the same organisation (www2.daad.de for www.daad.de) is official too.
  const kept = draft.sources.filter(s => { const h = draftHost(s.url); return h !== null && (sameSite(h, host) || sameOrganisation(h, host)) })
  const dropped = draft.sources.length - kept.length
  if (draft.applyUrl && !isHttpsUrl(draft.applyUrl)) draft.applyUrl = ''
  return { ok: true, draft: { ...draft, sources: kept }, dropped }
}
