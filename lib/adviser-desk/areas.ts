// The open screens of the team's area as the adviser's desk reads them (release DS2; the owner's decision D1368). Each area
// names its table and EVERY column that may pass; a column that is not named does not pass, and a test holds the names
// against a closed list. No author's or signer's name, no key and no setting of a job source, no address of a reader.
import { NOT_A_LESSON_ITEM } from '@/lib/course-kinds'
import { readAdminList } from '@/lib/admin-list'
import { errorCode } from '@/lib/recycle-bin'
import { KEY_ENDS, SETTING_GROUPS } from '@/lib/site-settings'
import { getServerSupabase } from '@/lib/supabase-server'
import { PEOPLE_TABLES } from './access'

type Row = Record<string, unknown>
interface Part { as: string; table: string; by: string; columns: readonly string[]; order: string; down?: true; most: number }
interface Area { screen: string; table: string; title: string; order: string; list: readonly string[]; item: readonly string[]; parts?: readonly Part[]; or?: string; /** Where the owner opens one of them, in the team's area. */ page: (r: Row) => string }

export const DESK_AREAS = {
  articles: { screen: 'articles', table: 'articles', title: 'title', order: 'updated_at', or: NOT_A_LESSON_ITEM, page: r => `articles/${String(r.id)}`,
    list: ['id', 'content_id', 'title', 'slug', 'status', 'category', 'content_type', 'difficulty', 'exam_body', 'show_on_sites', 'quality_score', 'valid_as_at', 'last_reviewed', 'published_at', 'updated_at'],
    item: ['excerpt', 'content', 'seo_title', 'seo_description', 'ai_summary', 'ai_key_terms', 'labels', 'regions', 'topics', 'mcq_url'] },
  questions: { screen: 'questions', table: 'question_sets', title: 'title', order: 'updated_at', page: r => `questions/${String(r.id)}`,
    list: ['id', 'content_id', 'title', 'slug', 'status', 'difficulty', 'topic', 'exam_body', 'question_type', 'article_slug', 'course_id', 'item_key', 'quality_score', 'published_at', 'updated_at'],
    item: ['excerpt', 'seo_title', 'seo_description', 'show_on_sites', 'topics'],
    parts: [{ as: 'questions', table: 'questions', by: 'set_id', order: 'question_order', most: 200, columns: ['question_order', 'type', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_index', 'explanation', 'writing_model_answer', 'writing_explanation', 'primary_topic', 'difficulty', 'points'] }] },
  courses: { screen: 'courses', table: 'courses', title: 'title', order: 'updated_at', page: r => `courses/${String(r.id)}`,
    list: ['id', 'title', 'slug', 'level', 'status', 'kind', 'is_featured', 'show_on_sites', 'live_chapters', 'release_chapters', 'updated_at'], item: ['description'],
    parts: [{ as: 'chapters', table: 'course_chapters', by: 'course_id', order: 'chapter_order', most: 200, columns: ['id', 'chapter_title', 'chapter_order'] }, { as: 'lessons', table: 'course_lessons', by: 'course_id', order: 'lesson_order', most: 1000, columns: ['chapter_id', 'title', 'slug', 'lesson_order', 'lesson_key', 'estimated_time', 'video_url', 'audio_url'] }] },
  scholarships: { screen: 'scholarships', table: 'scholarships', title: 'title', order: 'updated_at', page: () => 'scholarships',
    list: ['id', 'slug', 'title', 'provider', 'kind', 'status', 'levels', 'fields', 'funding', 'destination_countries', 'opens_on', 'deadline', 'recurring', 'last_checked_at', 'link_ok', 'updated_at'],
    item: ['summary', 'benefits', 'eligibility', 'how_to_apply', 'destination_region', 'eligible_all', 'eligible_countries', 'eligibility_note', 'deadline_note', 'usual_open_month', 'official_url', 'apply_url', 'sources', 'published_at', 'link_checked_at', 'link_fail_count'] },
  providers: { screen: 'providers', table: 'job_providers', title: 'name', order: 'updated_at', page: r => `providers/${String(r.slug)}`,
    list: ['id', 'slug', 'name', 'status', 'health_status', 'priority', 'platform_tags', 'last_fetched_at', 'next_fetch_at', 'last_success_at', 'last_error_at', 'last_error_code', 'consecutive_failures', 'jobs_today', 'jobs_last_run', 'total_jobs_ingested', 'data_quality_status', 'last_relevance_rate', 'updated_at'],
    item: ['provider_type', 'adapter_key', 'country_codes', 'keywords', 'fetch_interval_minutes', 'max_pages_per_run', 'rate_limit_daily', 'requests_today', 'avg_response_ms', 'dedup_rate_last_run', 'last_avg_description_length'],
    parts: [{ as: 'runs', table: 'provider_runs', by: 'provider_id', order: 'started_at', down: true, most: 20, columns: ['started_at', 'duration_ms', 'status', 'trigger', 'jobs_fetched', 'jobs_inserted', 'jobs_deduplicated', 'jobs_rejected', 'pages_fetched', 'error_code', 'error_message', 'relevance_rate'] }, { as: 'errors', table: 'provider_errors', by: 'provider_id', order: 'created_at', down: true, most: 20, columns: ['created_at', 'error_type', 'error_code', 'error_message'] }] },
  books: { screen: 'ab-press', table: 'book_publications', title: 'course_title', order: 'generated_at', page: () => 'ab-press',
    list: ['id', 'course_slug', 'course_title', 'book_type', 'edition', 'subtitle', 'platform', 'page_count', 'chapter_count', 'lesson_count', 'article_count', 'question_count', 'kdp_ready', 'generated_at'], item: ['preflight_verdict', 'articles_with_web_elements', 'empty_articles'] },
  newsletter: { screen: 'newsletter', table: 'newsletter_sends', title: 'subject', order: 'created_at', page: () => 'newsletter',
    list: ['id', 'platform', 'subject', 'state', 'total', 'sent', 'failed', 'created_at', 'tested_at', 'started_at', 'finished_at', 'stopped_at'], item: ['body'] },
} as const satisfies Record<string, Area>
export type DeskArea = keyof typeof DESK_AREAS
export const DESK_AREA_NAMES = Object.keys(DESK_AREAS) as readonly DeskArea[]
/** Names of columns that never pass, wherever they stand. */
export const NEVER_COLUMNS = /^(?:author_name|signer|published_signoff|auth_type|auth_config|request_config|base_url|field_mapping|commercial_terms|notes|raw_job_data|email|name_of_.*|.*phone.*|.*token.*|.*secret.*|payload|label|cursor|body_hash)$/
export const AREA_PAGE = 50
const db = () => getServerSupabase('admin')
const failed = (what: string, error: unknown) => Object.assign(new Error(`adviser desk: ${what}`), { code: errorCode(error) })
const KEY_GONE = '$1$2[removed]', VALUE = String.raw`(["']?\s*[=:]\s*["']?)(?:(?:bearer|basic|token|digest|apikey)\s+)?[^\s&"',}]+`
const KEY_IN_WORDS = new RegExp(String.raw`(?<![\p{L}\p{N}])((?:[\p{L}\p{N}]+[_-])*(?:app|api|access|client|user|account|session|secret|private|publisher|auth)?(?:id|key|token|secret|password|passwd|signature)|[\p{L}\p{N}_-]*(?:(?<!tur|mon|don|hoc|joc)key|token|secret|password|passwd)(?:id)?)` + VALUE, 'giu')
const KEY_IN_ONE = new RegExp(String.raw`(?<![\p{L}\p{N}])([\p{L}\p{N}_-]*[a-z0-9](?:I[dD]|K[eE][yY]|T[oO][kK][eE][nN]|S[eE][cC][rR][eE][tT]))` + VALUE, 'gu')
/** A source's own error can quote the address it was asked at, with a key in it: of an address only the host stays. */
export const withoutAddresses = (text: string): string => text.replace(/\b(https?:\/\/)(?:[^\s\/@]*@)?([^\s\/?#]+)[^\s"'<>)]*/gi, '$1$2')
  // CA1: "Authorization: ApiKey abc": whatever the scheme is called, the word behind it goes too.
  .replace(/\b(authorization)(["']?\s*[=:]\s*["']?)[^\s&"',}]+(?:[ \t]+[^\s&"',}]+)?/gi, '$1$2[removed]')
  // A name that IS a key's ("x-api-key", "client_secret", "appId"), not a word that only ends like one ("invalid", "paid").
  .replace(KEY_IN_WORDS, KEY_GONE).replace(KEY_IN_ONE, KEY_GONE)
const tidy = (r: Row): Row => (typeof r.error_message === 'string' ? { ...r, error_message: withoutAddresses(r.error_message) } : r)

/** Fifty of an area, the newest first; `find`: words of the title ('' for all). */
export async function areaList(name: DeskArea, offset: number, find: string): Promise<{ total: number; items: Row[] }> {
  const a: Area = DESK_AREAS[name]
  let q = db().from(a.table).select(a.list.join(', '), { count: 'exact' })
  if (a.or) q = q.or(a.or)
  // % _ \\ have a meaning of their own in this kind of search.
  if (find.trim() !== '') q = q.ilike(a.title, `%${find.trim().replace(/[%_\\]/g, '\\$&')}%`)
  const { data, error, count } = await q.order(a.order, { ascending: false }).order('id').range(offset, offset + AREA_PAGE - 1)
  if (error?.code === 'PGRST103') return { total: (await areaList(name, 0, find)).total, items: [] }
  if (error) throw failed('area not read', error)
  return { total: count ?? 0, items: (data ?? []) as unknown as Row[] }
}
/** One of an area whole, with its parts; null when there is none. */
export async function areaItem(name: DeskArea, id: string): Promise<Row | null> {
  const a: Area = DESK_AREAS[name]
  const { data, error } = await db().from(a.table).select([...a.list, ...a.item].join(', ')).eq('id', id).maybeSingle()
  if (error) throw failed('item not read', error)
  if (!data) return null
  const parts = await Promise.all((a.parts ?? []).map(async p => {
    const r = await db().from(p.table).select(p.columns.join(', ')).eq(p.by, id).order(p.order, { ascending: p.down !== true }).limit(p.most)
    if (r.error) throw failed('part not read', r.error)
    return [p.as, ((r.data ?? []) as unknown as Row[]).map(tidy)] as const
  }))
  return { ...(data as unknown as Row), ...Object.fromEntries(parts) }
}

const BIN_TABLE = 'admin_recycle_bin'
/** Numbers of the screens that hold people, the recycle bin by kind, which settings are there (by name) and when keys end. */
export async function deskTotals(): Promise<Row> {
  const count = async (table: string, narrow: [string, string][] = []): Promise<number | null> => {
    let q = db().from(table).select('*', { count: 'exact', head: true })
    for (const [c, v] of narrow) q = q.eq(c, v)
    const r = await q
    return r.error ? null : r.count
  }
  const people = await Promise.all(PEOPLE_TABLES.map(async t => [t, await count(t)] as const))
  const readers = await Promise.all((['ab', 'et'] as const).flatMap(p => (['subscribed', 'pending', 'unsubscribed'] as const).map(async s => [`${p} ${s}`, await count('email_subscribers', [['platform', p], ['status', s]])] as const)))
  const kinds = await readAdminList<Row>(() => db().from(BIN_TABLE).select('kind', { count: 'exact' }).order('id'))
  const bin: Record<string, number> = {}
  for (const r of kinds.rows) bin[String(r.kind)] = (bin[String(r.kind)] ?? 0) + 1
  return {
    people: Object.fromEntries(people), readers: Object.fromEntries(readers), recycleBin: kinds.failed ? null : bin,
    settings: SETTING_GROUPS.flatMap(g => g.settings).map(s => ({ name: s.name, needed: s.needed, there: !!process.env[s.name] })), keysEnd: KEY_ENDS.map(k => ({ name: k.name, ends: k.ends })),
  }
}
