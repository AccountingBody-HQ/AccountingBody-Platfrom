// lib/provider-rules.ts — what may be saved about a source of jobs, and how its key is put into a request (PA2).
// A source names the setting (environment variable) that holds its key. Only names made for sources are read: with any name
// allowed, "Test" would send one of our own secrets to whatever address stands in the source.

export const PROVIDER_NOT_SAVED = 'Not saved, or no answer came. Load the page again and look before you repeat it.'

const KEY_NAME = /^(?:PROVIDER|ADZUNA)_[A-Z0-9_]{2,50}$/
export const isProviderKeyName = (name: unknown): name is string => typeof name === 'string' && KEY_NAME.test(name)
const secretOf = (config: Record<string, unknown>): string | undefined => (isProviderKeyName(config.env_var) ? process.env[config.env_var] || undefined : undefined)
const word = (v: unknown): string | undefined => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(v) ? v : undefined)

/** Puts the source's key into the request, as its settings say. The import and "Test" use this one place. */
export function applyProviderAuth(authType: string, config: Record<string, unknown>, url: URL, headers: Record<string, string>): void {
  const secret = authType === 'none' ? undefined : secretOf(config)
  if (!secret) return
  if (authType === 'api_key' || authType === 'api_key_query') { const name = word(config.param_name ?? 'api_key'); if (name) url.searchParams.set(name, secret) }
  else if (authType === 'api_key_header') { const name = word(config.header_name); if (name) headers[name] = secret }
  else if (authType === 'bearer') headers.Authorization = `Bearer ${secret}`
  else if (authType === 'basic') headers.Authorization = `Basic ${Buffer.from(secret).toString('base64')}`
}

const AUTH_TYPES = ['none', 'api_key', 'api_key_query', 'api_key_header', 'bearer', 'basic']
const PAGING = ['none', 'page', 'offset', 'cursor', 'page_number']
/** Whole numbers with their limits: [the field, how it is called on the screen, least, most]. */
const NUMBERS: readonly (readonly [string, string, number, number])[] = [
  ['priority', 'Priority', 1, 100], ['fetch_interval_minutes', 'The time between two runs', 60, 43200], ['fetch_offset_minutes', 'The offset', 0, 1440],
  ['max_pages_per_run', 'Pages per run', 1, 20], ['rate_limit_rpm', 'Requests per minute', 1, 6000], ['rate_limit_daily', 'Requests per day', 1, 1_000_000], ['keyword_cursor', 'The keyword position', 0, 100_000],
]
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The first thing that is wrong with the values sent for a source, in words for the screen; null when all is well. Only what was sent is judged, and only as the forms send it. */
/** TB1: the names a job's source may have (the rule of the jobs table). A job source with any other name would bring in nothing at all. */
export const PROVIDER_SOURCES = ['careerjet', 'adzuna', 'scrape', 'manual', 'jobicy', 'reed', 'indeed', 'remotive', 'talent', 'generic', 'generic-rest'] as const
/** The name a source's jobs are kept under: its own, or the adapter's. The jobs table knows no "rss": a feed without a name of its own is kept as "generic" (WL1). */
export const sourceNameOf = (p: { source_name?: string | null; adapter_key: string }): string => p.source_name || (p.adapter_key === 'rss' ? 'generic' : p.adapter_key)

export function providerProblem(sent: Record<string, unknown>): string | null {
  const has = (k: string) => sent[k] !== undefined && sent[k] !== null
  if (has('status') && sent.status !== 'active' && sent.status !== 'paused') return 'The state is “active” or “paused”.'
  if (has('source_name') && sent.source_name !== '' && !(PROVIDER_SOURCES as readonly unknown[]).includes(sent.source_name)) return `The source name must be one of: ${PROVIDER_SOURCES.join(', ')}. Any other name would bring in no job at all. Left empty, the adapter's own name is taken (for a feed, rss: generic).`
  if (has('auth_type') && !AUTH_TYPES.includes(String(sent.auth_type))) return 'This kind of key is not known.'
  if (has('pagination_style') && !PAGING.includes(String(sent.pagination_style))) return 'This way of paging is not known.'
  for (const [field, name, least, most] of NUMBERS) {
    // An emptied box is no number, but for the two limits, where it says that there is none (PA5).
    if (sent[field] === undefined || (sent[field] === null && field.startsWith('rate_limit'))) continue
    const n = typeof sent[field] === 'number' || (typeof sent[field] === 'string' && String(sent[field]).trim() !== '') ? Number(sent[field]) : NaN
    if (!Number.isInteger(n) || n < least || n > most) return `${name} must be a whole number from ${least.toLocaleString('en-GB')} to ${most.toLocaleString('en-GB')}.`
  }
  if (has('source_score')) { const n = Number(sent.source_score); if (!(n >= 0 && n <= 1)) return 'The score of the source must be from 0 to 1.' }
  for (const [field, name] of [['request_config', 'The request settings'], ['auth_config', 'The key settings'], ['field_mapping', 'The field mapping']] as const) {
    if (!has(field) || isRecord(sent[field])) continue
    if (typeof sent[field] === 'string') { if (!sent[field].trim()) continue; try { if (isRecord(JSON.parse(sent[field]))) continue } catch { /* told below */ } }
    return `${name} cannot be read: they must be JSON between { and }. Nothing was saved.`
  }
  const auth = typeof sent.auth_config === 'string' && sent.auth_config.trim() ? JSON.parse(sent.auth_config) as unknown : sent.auth_config
  if (isRecord(auth)) for (const k of Object.keys(auth).filter(k => /(?:^|_)env(?:_var)?$/.test(k))) {
    if (!isProviderKeyName(auth[k])) return `“${k}” must name a setting made for a source: it begins with PROVIDER_ or ADZUNA_ and has capital letters, figures and _ only. Nothing was saved.`
  }
  return null
}
