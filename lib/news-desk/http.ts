// The News desk's server (release D1c), signed in only. The browser never sends a prompt: every request rebuilds the brief,
// compiles it anew and holds the answer to the engine's gate. Every change of a kept item names the text it was made for
// (`text_mark`), and the rules of migrations 0070 and 0071 stand behind it. The facts check reads all that this mark covers and
// a visitor reads: the title and the summary too. A published item is corrected only with a check of the PROPOSED text, kept in the
// same write. To withdraw or to delete, the row alone is needed: no later change of a rule can keep a text on the site. The AI is asked only by
// `generate`, `facts-generate` and `proposed-generate`, once a press, and its whole answer goes back to the page: nothing
// that was paid for is lost by a save that fails.
import { revalidateTag } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { because } from '@/lib/ai-why'
import { checkClaimsAnswer, compileClaimsPrompt, compilePrompt, extractJson, isCheckPrompt, type CheckPrompt, isCompiled, runGate, sentencesOf, validateBlocks, blocksToText, sectionsFor, blueprintFor, type Brief, type ClaimsInput, type ClaimsResult, type CompiledPrompt, type NewsOutput } from '@/lib/content-engine'
import { citedSources } from '@/lib/content-engine/lesson-gate'
import { askAi } from '@/lib/content-studio/ai'
import { CHECK_MODEL, MAX_ANSWER_CHARS, MAX_OUTPUT_TOKENS_CHECK, MAX_OUTPUT_TOKENS_DOCUMENT, OUTSIDE_AI_MODEL, STUDIO_MODEL } from '@/lib/content-studio/config'
import { CHECK_PRICES, estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { slugOfTitle } from '@/lib/course-planner/plan'
import { NEWS_CACHE_TAG, londonDay, newsFromRow } from '@/lib/news-public'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { readLeads } from './feeds'
import { DESK_WORDING as W } from './wording'

type Row = Record<string, unknown>
const MAX_BODY = 1500000, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const LIST = 'id, slug, kind, status, title, happened_on, text_mark, checked_mark, published_at, updated_at'
const WHOLE = 'id, slug, kind, status, title, summary, key_terms, sections, sources, happened_on, subject, show_on_sites, text_mark, corrections, interest, brief, facts_check, checked_mark, checked_at, published_at'
/** The fields of each request, `action` included; nothing else is taken. */
const FIELDS: Record<string, readonly string[]> = {
  prompt: ['item'], check: ['item', 'answer'], generate: ['item'], save: ['item', 'answer', 'door'],
  'facts-prompt': ['id', 'mark'], 'facts-generate': ['id', 'mark'], 'facts-save': ['id', 'mark', 'answer', 'door', 'of'],
  'proposed-prompt': ['id', 'mark', 'title', 'summary', 'texts'], 'proposed-generate': ['id', 'mark', 'title', 'summary', 'texts'], 'proposed-check': ['id', 'mark', 'title', 'summary', 'texts', 'answer', 'door', 'of'],
  edit: ['id', 'mark', 'title', 'summary', 'texts'], correct: ['id', 'mark', 'title', 'summary', 'texts', 'answer', 'door', 'of', 'reason', 'name'], declare: ['id', 'mark', 'interest', 'reason', 'name'], publish: ['id', 'mark', 'checked', 'name', 'interest'], withdraw: ['id', 'mark', 'reason'], remove: ['id', 'mark'],
}
class Refusal extends Error { constructor(readonly status: number, readonly error: string, readonly more: Row = {}) { super('news desk: refused'); this.name = 'Refusal' } }
const bad = () => new Refusal(400, W.somethingWrong)
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRecord) : [])
const db = () => getServerSupabase('admin').from('news_items')

// ── The brief ──
/** The day the sources were read: today, or the day of the prompt that the page shows, so that an answer asked for before midnight can be kept after it. */
function readOnOf(raw: unknown): string {
  const now = Date.now(), days = Array.from({ length: 8 }, (_, n) => londonDay(new Date(now - n * 86400000).toISOString()))
  if (raw === '') return days[0]
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw > days[0]) throw bad()
  if (!days.includes(raw)) throw new Refusal(409, W.oldPrompt)
  return raw
}
/** The address a title makes; a title without Latin letters or figures makes none, and one address is a page of the site. */
function addressOf(title: string): string { const slug = slugOfTitle(title); return slug === 'corrections' ? '' : slug }
/** The form's item → the engine's brief and the sources as the pages show them; or what is missing, in words. */
export function briefOf(raw: unknown): { brief: Brief; compiled: CompiledPrompt; sources: Row[] } {
  if (!isRecord(raw) || Object.keys(raw).sort().join() !== 'audience,day,event,kind,readOn,sources,subject') throw bad()
  const list = rowsOf(raw.sources)
  if (!Array.isArray(raw.sources) || list.length !== raw.sources.length || list.some(s => Object.keys(s).sort().join() !== 'address,kind,passage,publisher,title')) throw bad()
  const today = readOnOf(raw.readOn), clean = (v: unknown) => str(v).replace(/\u0000/g, '').trim()
  const wrong = list.flatMap((s, i) => { try { return new URL(clean(s.address)).protocol === 'https:' && clean(s.address).length <= 2000 ? [] : [W.badAddress(i + 1)] } catch { return [W.badAddress(i + 1)] } })
  const made = compilePrompt({
    contentType: raw.kind, topic: clean(raw.event).slice(0, 300), level: 'acca', subject: raw.subject, jurisdiction: 'uk-ifrs',
    ...(raw.subject === 'taxation' ? { validAsAt: clean(raw.day) } : {}),
    news: { event: clean(raw.event), happenedOn: clean(raw.day), audience: clean(raw.audience), kinds: list.map(s => s.kind) },
    sources: list.map((s, i) => ({ id: `s${i + 1}`, title: clean(s.title), publisher: clean(s.publisher), readOn: today, passage: clean(s.passage) })),
  })
  if (!isCompiled(made) || wrong.length > 0) throw new Refusal(400, W.briefWrong, { problems: [...wrong, ...(isCompiled(made) ? [] : made.findings.map(f => f.message))] })
  if (made.blueprintId !== 'news-brief' && made.blueprintId !== 'news-analysis') throw bad()
  return { brief: made.brief, compiled: made, sources: list.map((s, i) => ({ mark: `s${i + 1}`, title: clean(s.title), publisher: clean(s.publisher), address: clean(s.address), readOn: today, kind: s.kind })) }
}
function answerOf(v: unknown): string {
  if (typeof v !== 'string' || v.length > MAX_ANSWER_CHARS) throw bad()
  if (v.trim() === '') throw new Refusal(400, W.pasteFirst)
  return v
}
/** The gate's word on an answer: what must change, what to look at, and the item when nothing must. */
function judged(answer: unknown, compiled: CompiledPrompt) {
  const card = runGate(answer, compiled), said = (severity: string) => card.findings.filter(f => f.severity === severity).map(f => f.message)
  return { problems: said('error'), warnings: said('warning'), score: card.score, output: card.ok && card.output && 'news' in card.output ? (card.output as NewsOutput) : null }
}
const previewOf = (kind: string, o: NewsOutput, sources: Row[]): string => newsFromRow({ slug: 'x', kind: kind === 'news-analysis' ? 'analysis' : 'brief', status: 'published', title: o.title, summary: o.summary, sections: o.news.sections, sources, published_at: new Date().toISOString() })?.html ?? ''

// ── An item that is kept ──
interface Kept { row: Row; brief: Brief; compiled: CompiledPrompt; persons: { name: string; role: string }[] }
async function rowOf(id: unknown, mark?: unknown): Promise<Row> {
  if (typeof id !== 'string' || !UUID.test(id)) throw bad()
  const { data, error } = await db().select(WHOLE).eq('id', id).limit(1).maybeSingle()
  if (error) throw Object.assign(new Error('news item read failed'), { code: errorCode(error) })
  if (!data) throw new Refusal(404, W.notFound)
  const row = data as unknown as Row
  if (mark !== undefined && row.text_mark !== mark) throw new Refusal(409, W.changed)
  return row
}
/** The item with its brief; null when the rules of a brief have changed since it was written. */
function keptIn(row: Row): Kept | null {
  const kept = isRecord(row.brief) ? row.brief : {}, compiled = compilePrompt(kept.brief)
  if (!isCompiled(compiled)) return null
  return { row, brief: compiled.brief, compiled, persons: rowsOf(kept.persons).map(p => ({ name: str(p.name), role: str(p.role) })) }
}
const HEAD = 'head'
/** The title and the summary as the check reads them: each sentence on its own line, with every source the item cites, because each must be borne out by one of them. */
export function headText(title: string, summary: string, sections: unknown): string {
  const marks = citedSources(sections).map(id => `[${id}]`).join('')
  return sentencesOf([title, summary].map((text, n) => ({ id: String(n), title: '-', text }))).map(t => `${t.text} ${marks}`).join('\n')
}
/** What the fact check reads: the title, the summary, every section but the list of sources, in the pages' own words, and the passages. */
function claimsOf(k: Kept, title = str(k.row.title), summary = str(k.row.summary), sections = rowsOf(k.row.sections)): ClaimsInput {
  return { lessonKey: 'l1', title, sources: k.brief.sources ?? [], sections: [{ id: HEAD, title: 'Title and summary', text: headText(title, summary, sections) }, ...sectionsFor(blueprintFor(k.brief.contentType)).filter(s => s.id !== 'sources-used').flatMap(s => { const text = blocksToText(validateBlocks(sections.find(x => x.id === s.id)?.blocks, 'news').blocks); return text.trim() === '' ? [] : [{ id: s.id, title: s.title, text }] })] }
}
/** The check as the screen shows it: what must be mended, and what a person looks at. */
const officialOf = (b: Brief): ReadonlySet<string> => new Set((b.sources ?? []).filter((_, i) => b.news?.kinds[i] === 'official').map(s => s.id))
/** `official`: the ids of the official sources, to show a title or a summary that the press alone bears out. */
export function factsOf(result: unknown, official?: ReadonlySet<string>): { yes: number; bad: Row[]; look: Row[]; unread: number } | null {
  if (!isRecord(result) || !Array.isArray(result.statements)) return null
  const r = result as unknown as ClaimsResult, line = (s: { text: string; section: string }, why: string, note = '') => ({ text: s.section === HEAD ? s.text.replace(/\s*(?:\[s\d+\])+$/, '') : s.text, why, note })
  // Borne out, but by another source than the one it cites: the citation is wrong, and a reader who follows it finds nothing.
  const elsewhere = r.statements.filter(s => s.verdict === 'supported' && s.cites.length > 0 && !s.sources.some(x => s.cites.includes(x)))
  return {
    yes: r.statements.filter(s => s.verdict === 'supported').length,
    bad: r.statements.filter(s => s.verdict === 'not-supported' || s.verdict === 'calculation-wrong').map(s => line(s, s.verdict, s.note)),
    unread: typeof r.unlisted === 'number' ? r.unlisted : 0,
    look: [...r.statements.filter(s => official !== undefined && s.section === HEAD && s.verdict === 'supported' && !s.sources.some(x => official.has(x))).map(s => line(s, 'press')), ...elsewhere.map(s => line(s, 'elsewhere', s.note)), ...r.statements.filter(s => s.verdict === 'no-source').map(s => line(s, s.verdict, s.note)), ...r.missed.map(s => line(s, 'missed')), ...r.aside.map(s => line(s, s.why))],
  }
}
type Part = { at: string; section: string; what: 'text' | 'heading' | 'term' | 'caption' | 'cell'; text: string }
/** The texts of an item that can be changed on the screen, each with its place: every word of its sections. */
function textsOf(sections: Row[]): Part[] {
  return sections.flatMap(s => rowsOf(s.blocks).flatMap((b, i): Part[] => {
    const part = (what: Part['what'], text: unknown, more = '') => ({ at: `${str(s.id)}.${i}${more}`, section: str(s.id), what, text: str(text) }), list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
    if (b.type === 'paragraph' || b.type === 'key_point') return [part('text', b.text)]
    if (b.type === 'heading') return [part('heading', b.text)]
    if (b.type === 'definition') return [part('term', b.term, '.term'), part('text', b.text)]
    if (b.type === 'list') return list(b.items).map((t, j) => part('text', t, `.${j}`))
    if (b.type === 'table') return [part('caption', b.caption), ...list(b.columns).map((t, j) => part('cell', t, `.c${j}`)), ...list(b.rows).flatMap((r, j) => list(r).map((t, n) => part('cell', t, `.${j}.${n}`)))]
    return []
  }))
}
/** The sections with the texts of the boxes. An emptied box takes its paragraph, heading, definition or entry out; an emptied caption takes the table out, and a row whose cells are all emptied goes; the last entry of a list stands as a paragraph; a heading that is left with nothing under it goes too. */
function withTexts(sections: Row[], texts: Map<string, string>): Row[] {
  return sections.map(s => { const was = rowsOf(s.blocks), now = was.map((b, i): Row[] => {
    const at = `${str(s.id)}.${i}`, word = (more: string, old: unknown) => texts.get(`${at}${more}`) ?? old
    if (b.type === 'list' && Array.isArray(b.items)) { const items = b.items.map((t, j) => word(`.${j}`, t)).filter(t => t !== ''); return items.length > 1 ? [{ ...b, items }] : items.map(text => ({ type: 'paragraph', text })) }
    if (!texts.has(at)) return [b]
    if (texts.get(at) === '') return []
    if (b.type === 'definition') return [{ ...b, term: word('.term', b.term), text: texts.get(at) }]
    if (b.type === 'table') return [{ ...b, caption: texts.get(at), columns: (b.columns as unknown[]).map((t, j) => word(`.c${j}`, t)), rows: (b.rows as unknown[][]).map((r, j) => r.map((t, n) => word(`.${j}.${n}`, t))).filter(r => r.some(t => t !== '')) }]
    return [{ ...b, text: texts.get(at) }]
  })
    const heads = (b: Row | undefined) => b === undefined || b.type === 'heading', after = (i: number) => now.slice(i + 1).find(x => x.length > 0)?.[0]
    return { ...s, blocks: now.flatMap((x, i) => (x.length > 0 && x[0].type === 'heading' && !heads(was[i + 1]) && heads(after(i)) ? [] : x)) }
  })
}
/** One write of a kept item, for the text the page showed. The database's own rules answer with a sentence. */
async function change(row: Row, values: Row, status: 'draft' | 'published', checked?: string): Promise<void> {
  const asked = db().update(values).eq('id', str(row.id)).eq('text_mark', str(row.text_mark)).eq('status', status)
  // Who signs a check signs the one that was shown: another check of the same text, kept since, is not it.
  const { data, error } = await (checked === undefined ? asked : asked.eq('checked_at', checked)).select('id')
  if (error) {
    const code = errorCode(error)
    if (code === '23505') throw new Refusal(409, W.taken)
    if (code === 'NW003') throw new Refusal(409, W.needsCheck)
    if (code === 'NW007') throw new Refusal(409, W.needsMending)
    if (code === 'NW008') throw new Refusal(409, W.reasonOrDay)
    if (code === 'NW009') throw new Refusal(409, W.fullList)
    if (/^NW00[1-6]$/.test(code)) throw new Refusal(409, W.refusedByRule)
    throw Object.assign(new Error('news item write failed'), { code })
  }
  if (!Array.isArray(data) || data.length !== 1) throw new Refusal(409, W.changed)
}
/** After a write that a visitor sees; it never turns the success into an error, and says when the pages will show the change only later. */
function refreshNews(): { late?: string } {
  try { revalidateTag(NEWS_CACHE_TAG, { expire: 0 }); return {} } catch (error) { console.error('[news desk] cache refresh failed'); reportServerError('admin news cache refresh failed', error, { area: 'admin' }); return { late: W.late } }
}
const nameOf = (v: unknown): string => { const n = str(v).replace(/\s+/g, ' ').trim(); if (n.length < 2 || n.length > 120) throw new Refusal(400, W.needsName); return n }
const reasonOf = (v: unknown): string => { const r = str(v).replace(/\s+/g, ' ').trim(); if (r.length < 10 || r.length > 500) throw new Refusal(400, W.needsReason); return r }
const interestOf = (v: unknown): string => { const i = str(v).replace(/\s+/g, ' ').trim().replace(/^none\.?$/i, 'none'); if (i.length < 2 || i.length > 400) throw new Refusal(400, W.needsInterest); return i }
const correction = (row: Row, text: string): Row[] => [...rowsOf(row.corrections), { on: londonDay(new Date().toISOString()), text }]

/** The words the page proposes for a kept item, held to the gate as a whole; every text of the item is named, and none besides. */
function proposed(k: Kept, body: Row) {
  const given = rowsOf(body.texts), known = textsOf(rowsOf(k.row.sections)), at = new Map(given.map(t => [str(t.at), str(t.text).trim()] as const))
  if (given.length !== known.length || at.size !== known.length || known.some(t => !at.has(t.at))) throw bad()
  const sections = withTexts(rowsOf(k.row.sections), at), title = str(body.title).trim(), summary = str(body.summary).trim()
  if (title === k.row.title && summary === k.row.summary && known.every(t => at.get(t.at) === t.text)) throw new Refusal(400, W.nothingNew)
  const j = judged({
    engine: 'ab-content-engine', promptId: k.compiled.promptId, promptVersion: k.compiled.promptVersion, blueprint: k.compiled.blueprintId, contentType: k.brief.contentType, title, summary, keyTerms: k.row.key_terms, validAsAt: k.brief.validAsAt ?? null, sourceSectionsCovered: [],
    news: { personsNamed: k.persons.filter(p => JSON.stringify([title, summary, sections]).includes(p.name)), sourcesCited: citedSources(sections), sections },
  }, k.compiled)
  if (!j.output) throw new Refusal(409, W.refused, { problems: j.problems })
  const values = { title, summary, sections: j.output.news.sections, quality_score: j.score, brief: { brief: k.brief, persons: j.output.news.personsNamed, warnings: j.warnings } }
  return { values, warnings: j.warnings, input: claimsOf(k, title, summary, j.output.news.sections as unknown as Row[]) }
}
/** The check's prompt as the desk gives it. The answer speaks of the sentences by number, so it must name the prompt whose numbers they are. */
const checkText = (p: CheckPrompt): string => `${p.text}\n\nTHIS PROMPT\nThe JSON object described above has one more field, its last: "prompt": "${p.promptId}", copied exactly. An answer without it cannot be used.`
/** The prompt an answer names, read from the same JSON as its judgements. */
function promptIn(answer: string): string { const v = extractJson(answer).value; return isRecord(v) ? str(Object.entries(v).find(([k]) => k.toLowerCase() === 'prompt')?.[1]).trim() : '' }
/** A check's answer, read against the text it is of, as it is kept; or what is wrong with it. `of`: the prompt a paid answer was asked with, kept beside it by the page. */
function factsRead(answer: unknown, input: ClaimsInput, promptId: string, door: unknown, of: unknown): Row {
  const text = answerOf(answer), named = (door === 'generate' ? str(of) : '') || promptIn(text)
  if (named !== promptId) throw new Refusal(409, named === '' ? W.checkOfNothing : W.checkOfOther)
  const read = checkClaimsAnswer(text, input)
  if (!read.ok || !read.result) throw new Refusal(409, W.factsRefused, { problems: read.problems })
  // The title and the summary are what most people read: a check that says nothing of one of their sentences is no check of this item.
  const left = read.result.missed.filter(s => s.section === HEAD)
  if (left.length > 0) throw new Refusal(409, W.factsRefused, { problems: [W.headLeftOut(left.map(s => s.at).join(', '))] })
  return { ...read.result, answered: promptId, model: door === 'copy' ? OUTSIDE_AI_MODEL : CHECK_MODEL, prompt: promptId }
}

/** Whether the kept check is of the item as it stands: of its words, by the rules a check has now, and an answer to that very prompt (a check kept before ND3 does not say so). */
function checkStands(row: Row, k: Kept): boolean {
  const prompt = compileClaimsPrompt(claimsOf(k))
  return row.checked_mark !== null && row.checked_mark === row.text_mark && isRecord(row.facts_check) && isCheckPrompt(prompt) && row.facts_check.answered === prompt.promptId
}
const costOf = (text: string): string => formatUsd(estimateUsd([text.length], MAX_OUTPUT_TOKENS_CHECK, CHECK_PRICES))
function viewOf(r: Row): Row {
  const k = keptIn(r), prompt = k && compileClaimsPrompt(claimsOf(k))
  return {
    id: r.id, slug: r.slug, status: r.status, title: r.title, summary: r.summary, mark: r.text_mark, interest: r.interest, stale: k === null, checked: r.checked_at,
    warnings: isRecord(r.brief) && Array.isArray(r.brief.warnings) ? r.brief.warnings.filter(w => typeof w === 'string') : [],
    html: newsFromRow({ ...r, status: 'published', published_at: str(r.published_at) || new Date().toISOString() })?.html ?? '', texts: textsOf(rowsOf(r.sections)),
    facts: factsOf(r.facts_check, k ? officialOf(k.brief) : undefined), factsFresh: k !== null && checkStands(r, k),
    factsCost: prompt && isCheckPrompt(prompt) ? costOf(checkText(prompt)) : '',
  }
}

async function act(body: Row): Promise<NextResponse> {
  const action = str(body.action), fields = Object.hasOwn(FIELDS, action) ? FIELDS[action] : null
  if (!fields || Object.keys(body).sort().join() !== ['action', ...fields].sort().join()) throw bad()
  if ('door' in body && body.door !== 'copy' && body.door !== 'generate') throw bad()
  if (action === 'prompt' || action === 'check' || action === 'generate' || action === 'save') {
    const made = briefOf(body.item)
    if (action === 'prompt') return reply({ prompt: made.compiled.text, readOn: made.sources[0].readOn, cost: formatUsd(estimateUsd([made.compiled.text.length], MAX_OUTPUT_TOKENS_DOCUMENT)) })
    if (action === 'generate') return asked(made.compiled.text, MAX_OUTPUT_TOKENS_DOCUMENT, STUDIO_MODEL)
    const j = judged(answerOf(body.answer), made.compiled)
    if (j.output && addressOf(j.output.title) === '') { j.problems.push(W.badTitle); j.output = null }
    const o = j.output
    if (action === 'check') return reply({ problems: j.problems, warnings: j.warnings, ready: o !== null, title: o?.title ?? '', summary: o?.summary ?? '', html: o ? previewOf(made.brief.contentType, o, made.sources) : '' })
    if (!o) throw new Refusal(409, W.refused, { problems: j.problems })
    const { data, error } = await db().insert({
      slug: addressOf(o.title), kind: made.brief.contentType === 'news-analysis' ? 'analysis' : 'brief', title: o.title.trim(), summary: o.summary.trim(), key_terms: o.keyTerms.slice(0, 12), sections: o.news.sections, sources: made.sources, happened_on: made.brief.news!.happenedOn, subject: made.brief.subject,
      brief: { brief: made.brief, persons: o.news.personsNamed, warnings: j.warnings }, prompt_id: made.compiled.promptId, prompt_version: made.compiled.promptVersion, model: body.door === 'copy' ? OUTSIDE_AI_MODEL : STUDIO_MODEL, quality_score: j.score,
    }).select('id').single()
    if (error) { if (errorCode(error) === '23505') throw new Refusal(409, W.taken); throw Object.assign(new Error('news item insert failed'), { code: errorCode(error) }) }
    return reply({ id: (data as Row).id }, 201)
  }
  const row = await rowOf(body.id, body.mark), status = str(row.status)
  if (action === 'withdraw') {
    await change(row, { status: 'withdrawn', corrections: correction(row, reasonOf(body.reason)) }, 'published')
    return reply({ success: true, ...refreshNews() })
  }
  if (action === 'remove') {
    // A draft that was never on the site; the database refuses any other.
    const { data, error } = await db().delete().eq('id', str(row.id)).eq('text_mark', str(row.text_mark)).eq('status', 'draft').select('id')
    if (error) throw Object.assign(new Error('news draft delete failed'), { code: errorCode(error) })
    if (!Array.isArray(data) || data.length !== 1) throw new Refusal(409, W.changed)
    return reply({ success: true })
  }
  if (action === 'declare') {
    if (status !== 'published') throw new Refusal(409, W.refusedByRule)
    if (rowsOf(row.corrections).length >= 50) throw new Refusal(409, W.fullList)
    const interest = interestOf(body.interest), reason = reasonOf(body.reason), name = nameOf(body.name)
    // Who signs anew signs the whole item: not while its own check says that something is wrong.
    if (row.checked_mark === row.text_mark && (factsOf(row.facts_check)?.bad.length ?? 0) > 0) throw new Refusal(409, W.needsMending)
    if (interest === row.interest) throw new Refusal(400, W.sameInterest)
    // The words stand, so their check stands; who declares it signs the item anew.
    await change(row, { interest, corrections: correction(row, reason), signed_by: name, signed_at: new Date().toISOString() }, 'published')
    return reply({ success: true, ...refreshNews() })
  }
  const k = keptIn(row)
  if (!k) throw new Refusal(409, W.stale)
  if (action.startsWith('facts-')) {
    if (status === 'withdrawn') throw new Refusal(409, W.refusedByRule)
    const input = claimsOf(k), prompt = compileClaimsPrompt(input)
    if (!isCheckPrompt(prompt)) throw new Refusal(409, W.factsRefused, { problems: prompt.problems })
    if (action === 'facts-prompt') return reply({ prompt: checkText(prompt) })
    if (action === 'facts-generate') return asked(checkText(prompt), MAX_OUTPUT_TOKENS_CHECK, CHECK_MODEL, prompt.promptId)
    await change(row, { facts_check: factsRead(body.answer, input, prompt.promptId, body.door, body.of), checked_at: new Date().toISOString() }, status as 'draft' | 'published')
    return reply({ success: true })
  }
  if (action === 'edit') {
    if (status !== 'draft') throw new Refusal(409, W.refusedByRule)
    const p = proposed(k, body)
    await change(row, p.values, 'draft')
    return reply({ success: true, warnings: p.warnings })
  }
  if (action === 'correct' || action.startsWith('proposed-')) {
    if (status !== 'published') throw new Refusal(409, W.refusedByRule)
    if (action === 'correct' && rowsOf(row.corrections).length >= 50) throw new Refusal(409, W.fullList)
    const reason = action === 'correct' ? reasonOf(body.reason) : '', name = action === 'correct' ? nameOf(body.name) : ''
    const p = proposed(k, body), prompt = compileClaimsPrompt(p.input)
    if (!isCheckPrompt(prompt)) throw new Refusal(409, W.factsRefused, { problems: prompt.problems })
    if (action === 'proposed-prompt') return reply({ prompt: checkText(prompt), cost: costOf(checkText(prompt)), warnings: p.warnings })
    if (action === 'proposed-generate') return asked(checkText(prompt), MAX_OUTPUT_TOKENS_CHECK, CHECK_MODEL, prompt.promptId)
    const read = factsRead(body.answer, p.input, prompt.promptId, body.door, body.of), facts = factsOf(read, officialOf(k.brief))
    if (action === 'proposed-check') return reply({ facts, warnings: p.warnings })
    if (!facts || facts.bad.length > 0) throw new Refusal(409, W.needsMending)
    const now = new Date().toISOString()
    // The words, their check, the correction and the signature stand or fall together.
    await change(row, { ...p.values, facts_check: read, checked_at: now, corrections: correction(row, reason), signed_by: name, signed_at: now }, 'published')
    return reply({ success: true, warnings: p.warnings, ...refreshNews() })
  }
  // Publish.
  if (status !== 'draft') throw new Refusal(409, W.changed)
  const name = nameOf(body.name), interest = interestOf(body.interest), facts = factsOf(row.facts_check)
  if (!facts || !checkStands(row, k)) throw new Refusal(409, W.needsCheck)
  if (facts.bad.length > 0) throw new Refusal(409, W.needsMending)
  if (typeof body.checked !== 'string' || body.checked !== row.checked_at) throw new Refusal(409, W.otherCheck)
  await change(row, { status: 'published', signed_by: name, signed_at: new Date().toISOString(), interest }, 'draft', body.checked)
  return reply({ success: true, ...refreshNews() })
}

/** One request to the AI. Its answer goes back whole; a cut-off one is marked, and shown, because it was paid for. */
async function asked(text: string, most: number, model: string, of = ''): Promise<NextResponse> {
  const answer = await askAi(text, most, model)
  if (!answer.ok) return reply({ error: answer.noKey ? W.aiNoKey : because(W.aiFailed, answer.why) }, 502)
  const cut = answer.stopReason === 'max_tokens' ? { cut: W.aiCut } : {}
  return reply({ raw: answer.text, ...(of ? { of } : {}), ...cut })
}

export async function handleNewsDesk(req: NextRequest): Promise<NextResponse> {
  try {
    if (req.method === 'GET') {
      if (req.nextUrl.searchParams.has('leads')) return reply(await readLeads())
      const id = req.nextUrl.searchParams.get('id')
      if (id !== null) return reply({ item: viewOf(await rowOf(id)) })
      const { data, error } = await db().select(LIST).order('updated_at', { ascending: false }).limit(200)
      if (error) throw Object.assign(new Error('news list read failed'), { code: errorCode(error) })
      return reply({ items: rowsOf(data).map(r => ({ id: r.id, slug: r.slug, kind: r.kind, status: r.status, title: r.title, happenedOn: r.happened_on, publishedOn: londonDay(str(r.published_at)), checked: r.checked_mark !== null && r.checked_mark === r.text_mark })) })
    }
    const raw = await req.text()
    let body: unknown = null
    if (raw.length <= MAX_BODY) try { body = JSON.parse(raw) } catch { body = null }
    if (!isRecord(body)) throw bad()
    return await act(body)
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.error, ...error.more }, error.status)
    console.error('[news desk] request failed:', errorCode(error))
    reportServerError('admin news desk request failed', error, { area: 'admin' })
    return reply({ error: W.somethingWrong }, 500)
  }
}
