// A small in-memory stand-in for the database, for the Course Planner's
// handler tests only. It honours the filters a query names (eq, neq, in), so
// a test proves what a handler asked for; and it plays the course system's
// functions of migrations/0062 to 0066 the way the real ones answer (all
// but `course_design_keep`, which no code calls yet), and the one rule of 0064
// that a table holds: ONE running record of a lesson's making, and ONE of a
// design's, for each course.
export type Row = Record<string, unknown>
interface DbError { message: string; code: string }

export interface PlannerDb {
  tables: Record<string, Row[]>
  /** Tables whose reads fail, and "<table>:write" for writes that fail. */
  failing: Set<string>
  /** A function name → the database code it answers with. */
  rpcErrors: Record<string, string>
  rpcs: { fn: string; args: Row }[]
  writes: string[]
  ids: number
  /** CS5: called before a function is played (a test changes a row between a handler's read and its call). */
  beforeRpc?: (fn: string) => void
  /** MM1: called before each write is applied (a test changes a row between a handler's read and its write). */
  onWrite?: (mode: 'update' | 'delete' | 'insert', table: string) => void
}

export function plannerDb(tables: Record<string, Row[]> = {}): PlannerDb {
  return { tables, failing: new Set(), rpcErrors: {}, rpcs: [], writes: [], ids: 0 }
}

export function newId(db: PlannerDb): string {
  db.ids += 1
  return `00000000-0000-4000-8000-${String(db.ids).padStart(12, '0')}`
}

const FAILED: DbError = { message: 'invented failure', code: 'XX000' }
const rowsOf = (db: PlannerDb, table: string): Row[] => (db.tables[table] ??= [])

class Query implements PromiseLike<{ data: Row[] | null; error: DbError | null }> {
  private tests: ((r: Row) => boolean)[] = []
  private cap: number | null = null
  private from = 0
  private sort: { column: string; ascending: boolean }[] = []
  private returning: string | null = null
  constructor(private db: PlannerDb, private table: string, private mode: 'select' | 'update' | 'delete' | 'insert', private columns: string, private payload: Row | Row[] | null = null) {}
  eq(column: string, value: unknown): this { this.tests.push(r => r[column] === value); return this }
  neq(column: string, value: unknown): this { this.tests.push(r => r[column] !== value); return this }
  in(column: string, values: readonly unknown[]): this { this.tests.push(r => values.indexOf(r[column]) >= 0); return this }
  order(column: string, options?: { ascending?: boolean }): this { this.sort.push({ column, ascending: options?.ascending !== false }); return this }
  limit(n: number): this { this.cap = n; return this }
  range(from: number, to: number): this { this.from = from; this.cap = to - from + 1; return this }
  select(columns: string): this { this.returning = columns; return this }
  private pick(row: Row, columns: string): Row {
    const out: Row = {}
    for (const c of columns.split(',').map(s => s.trim())) out[c] = row[c] ?? null
    return out
  }
  private run(): { data: Row[] | null; error: DbError | null } {
    const all = rowsOf(this.db, this.table)
    if (this.mode === 'select') {
      if (this.db.failing.has(this.table)) return { data: null, error: FAILED }
      let rows = all.filter(r => this.tests.every(t => t(r)))
      const sort = this.sort
      if (sort.length) rows = [...rows].sort((a, b) => { for (const k of sort) { const d = (String(a[k.column]) < String(b[k.column]) ? -1 : String(a[k.column]) > String(b[k.column]) ? 1 : 0) * (k.ascending ? 1 : -1); if (d !== 0) return d } return 0 })
      if (this.cap !== null) rows = rows.slice(this.from, this.from + this.cap)
      return { data: rows.map(r => this.pick(r, this.columns)), error: null }
    }
    if (this.db.failing.has(`${this.table}:write`)) return { data: null, error: FAILED }
    this.db.onWrite?.(this.mode, this.table)
    this.db.writes.push(`${this.mode}:${this.table}`)
    if (this.mode === 'insert') {
      // Migration 0064's partial unique index, with the kinds of migrations 0065 and 0066.
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload as Row]
      const running = (r: Row) => ['course-lesson', 'course-design', 'course-assessment', 'course-check'].indexOf(String(r.kind)) >= 0 && r.subject_kind === 'course' && r.state === 'running'
      if (this.table === 'production_jobs' && rows.some(r => running(r) && all.some(o => running(o) && o.subject_id === r.subject_id && o.kind === r.kind))) return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } }
      const made = (Array.isArray(this.payload) ? this.payload : [this.payload as Row]).map(r => ({ id: newId(this.db), ...(this.table === 'production_jobs' ? { cost_micros: 0 } : {}), created_at: `2026-12-25T10:00:${String(this.db.ids).padStart(2, '0')}Z`, ...r }))
      all.push(...made)
      return { data: this.returning ? made.map(r => this.pick(r, this.returning as string)) : null, error: null }
    }
    const hit = all.filter(r => this.tests.every(t => t(r)))
    if (this.mode === 'update') for (const r of hit) Object.assign(r, this.payload as Row)
    else this.db.tables[this.table] = all.filter(r => hit.indexOf(r) < 0)
    return { data: this.returning ? hit.map(r => this.pick(r, this.returning as string)) : null, error: null }
  }
  then<A = { data: Row[] | null; error: DbError | null }, B = never>(ok?: ((value: { data: Row[] | null; error: DbError | null }) => A | PromiseLike<A>) | null, no?: ((reason: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(ok, no)
  }
  async maybeSingle(): Promise<{ data: Row | null; error: DbError | null }> {
    const { data, error } = this.run()
    return { data: data?.[0] ?? null, error }
  }
  async single(): Promise<{ data: Row | null; error: DbError | null }> {
    const { data, error } = this.run()
    if (error) return { data: null, error }
    return data && data.length === 1 ? { data: data[0], error: null } : { data: null, error: FAILED }
  }
}

/** A fingerprint in the shape of the database's (32 hex digits), of any value; equal values give equal ones. */
export function stampOf(value: unknown): string {
  const text = JSON.stringify(value) ?? ''
  let out = ''
  for (let seed = 1; seed <= 4; seed++) {
    let h = seed * 2654435761 % 4294967296
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
    out += h.toString(16).padStart(8, '0')
  }
  return out
}

/** migrations/0066: everything the sign-off of a course rests on, as course_quality_state answers it. */
/** migrations/0080: the chapter of a lesson, and of a test (the last one that teaches it), in the approved design. */
const designOf = (db: PlannerDb, course: Row): Row | null => { const d = rowsOf(db, 'course_designs').find(x => x.course_id === course.id && x.state === 'approved')?.design as Row | undefined; return (d?.courseDesign as Row | undefined) ?? null }
const lessonChapter = (cd: Row, key: unknown): number => (cd.chapters as Row[]).findIndex(c => c.id === (cd.lessons as Row[]).find(l => l.id === key)?.chapter) + 1
function testChapter(cd: Row, key: unknown): number {
  const proven = ((cd.assessment as Row[]).find(a => a.id === key)?.outcomes ?? []) as unknown[], of = (cd.lessons as Row[]).filter(l => (l.outcomes as unknown[]).some(o => proven.includes(o)))
  return of.length ? Math.max(...of.map(l => lessonChapter(cd, l.id))) : 100000
}

function qualityState(db: PlannerDb, course: Row): Row[] {
  const approved = rowsOf(db, 'course_designs').find(d => d.course_id === course.id && d.state === 'approved')
  const cd = approved && typeof approved.design === 'object' && approved.design !== null ? (approved.design as Row).courseDesign as Row : null
  if (!approved || !cd) return []
  const checkOf = (kind: string, key: unknown) => rowsOf(db, 'course_checks').find(k => k.course_id === course.id && k.kind === kind && k.subject_key === key)
  const itemOf = (key: unknown) => {
    const row = rowsOf(db, 'course_lessons').find(l => l.course_id === course.id && l.lesson_key === key)
    const link = row && rowsOf(db, 'course_lesson_articles').find(x => x.lesson_id === row.id)
    return link && rowsOf(db, 'articles').find(x => x.id === link.article_id)
  }
  const usesOf = (item: Row) => rowsOf(db, 'content_source_uses').filter(u => u.article_id === item.id)
  const part = course.release_chapters == null ? Infinity : Number(course.release_chapters), within = (cd.lessons as Row[]).filter(l => part === Infinity || lessonChapter(cd, l.id) <= part)
  const lessons = within.map((l, i) => {
    const item = itemOf(l.id)
    const stamp = item ? stampOf([item.title, item.content_blocks, usesOf(item).map(u => { const s = rowsOf(db, 'content_sources').find(x => x.id === u.source_id); return [u.used_for, s?.id, s?.title, s?.publisher, s?.read_on, s?.passage] })]) : null
    const kept = checkOf('claims', l.id)
    return { kind: 'claims', key: l.id, place: i + 1, state: !item ? 'missing' : !usesOf(item).length ? 'uncited' : !kept ? 'unchecked' : kept.stamp !== stamp ? 'old' : 'fresh', stamp, check_id: kept?.id ?? null }
  })
  const sets = rowsOf(db, 'question_sets').filter(q => q.course_id === course.id && q.design_version === approved.version)
  const items = (cd.assessment as Row[]).filter(a => part === Infinity || testChapter(cd, a.id) <= part).map((a, i) => ({ kind: 'item', key: a.id, place: i + 1, state: sets.some(q => q.item_key === a.id) ? 'made' : 'missing', stamp: null, check_id: null }))
  const whole = lessons.every(l => l.stamp !== null)
    ? stampOf([course.title, approved.version, cd, ...(part === Infinity ? [] : [part]), within.map(l => { const t = itemOf(l.id); return [t?.title, t?.content_blocks] }), sets.filter(q => items.some(i => i.key === q.item_key)).map(q => [q.item_key, q.title, rowsOf(db, 'questions').filter(x => x.set_id === q.id)])]) : null
  const kept = checkOf('academic', 'course')
  return [...lessons, ...items, { kind: 'academic', key: 'course', place: 1, state: whole === null ? 'missing' : !kept ? 'unchecked' : kept.stamp !== whole ? 'old' : 'fresh', stamp: whole, check_id: kept?.id ?? null }]
}
const wholeStamp = (db: PlannerDb, course: Row): string => stampOf([...qualityState(db, course).map(q => [q.kind, q.key, q.state, q.stamp, q.check_id, rowsOf(db, 'course_checks').find(k => k.id === q.check_id)?.checked_at ?? null]),
  // migrations/0076: the short summary of every lesson.
  ...rowsOf(db, 'course_lessons').filter(l => l.course_id === course.id && (course.release_chapters == null || lessonChapter(designOf(db, course) as Row, l.lesson_key) <= Number(course.release_chapters))).flatMap(l => rowsOf(db, 'course_lesson_articles').filter(k => k.lesson_id === l.id).map(k => rowsOf(db, 'articles').find(a => a.id === k.article_id)).map(a => [l.lesson_key, a?.excerpt ?? null, a?.ai_summary ?? null]))])

const refused = (code: string) => ({ data: null, error: { message: 'refused', code } })

/** As the migration does after a delete or a removal: a source that no course keeps is removed. */
function sweep(db: PlannerDb): void {
  const kept = new Set(rowsOf(db, 'course_sources').map(u => u.source_id))
  db.tables.content_sources = rowsOf(db, 'content_sources').filter(s => kept.has(s.id))
}

/** The functions of migrations/0062, 0063 and 0064, as far as the handlers can tell them apart: each refuses what the real one refuses. */
function play(db: PlannerDb, fn: string, a: Row): { data: unknown; error: DbError | null } {
  const courses = rowsOf(db, 'courses')
  const planned = (id: unknown) => courses.find(c => c.id === id && c.kind === 'planned')
  const now = `2026-12-25T10:00:${String(db.ids).padStart(2, '0')}Z`
  if (fn === 'course_plan_create') {
    if (courses.some(c => c.slug === a.p_slug)) return refused('23505')
    const id = newId(db)
    courses.push({ id, title: a.p_title, slug: a.p_slug, description: a.p_description, level: a.p_level, status: 'draft', kind: 'planned', updated_at: now })
    rowsOf(db, 'course_plans').push({ course_id: id, brief: a.p_brief })
    return { data: id, error: null }
  }
  if (fn === 'job_cost_add') {
    const job = rowsOf(db, 'production_jobs').find(j => j.id === a.p_job)
    if (typeof a.p_micros !== 'number' || a.p_micros < 0) return refused('CS003')
    if (job) job.cost_micros = Number(job.cost_micros ?? 0) + a.p_micros
    return { data: job !== undefined, error: null }
  }
  // ── migrations/0065: the count of a course's AI requests (it answers no row for a course it does not know) ──
  if (fn === 'course_requests') {
    const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
    const lines = new Map<string, Row>()
    for (const j of rowsOf(db, 'production_jobs').filter(x => x.subject_kind === 'course' && x.subject_id === a.p_course && ['course-lesson', 'course-design', 'course-assessment', 'course-check'].indexOf(String(x.kind)) >= 0)) {
      const m = Array.isArray(j.steps) && typeof j.steps[0] === 'object' && j.steps[0] !== null ? j.steps[0] as Row : {}
      const version = j.kind !== 'course-design' && whole(m.version) ? m.version : null
      const prompt = j.kind === 'course-design' && typeof m.promptSha === 'string' ? m.promptSha : null
      const key = `${String(j.kind)}|${String(version)}|${String(prompt)}`
      const line = lines.get(key) ?? { kind: j.kind, version, prompt, makings: 0, requests: 0, failed: 0, unread: 0 }
      line.makings = Number(line.makings) + 1
      line.requests = Number(line.requests) + (whole(m.requests) ? m.requests : 0)
      line.failed = Number(line.failed) + (whole(m.failed) ? m.failed : 0)
      if (!whole(m.requests)) line.unread = Number(line.unread) + 1
      lines.set(key, line)
    }
    return { data: Array.from(lines.values()), error: null }
  }
  const course = planned(a.p_course)
  // ── migrations/0066: the two reading functions answer nothing for a course they do not know ──
  if (fn === 'course_quality_state') return { data: course ? qualityState(db, course) : [], error: null }
  if (fn === 'course_state_stamp') return { data: course && qualityState(db, course).length ? wholeStamp(db, course) : null, error: null }
  if (!course) return refused('CS003')
  const chapters = () => rowsOf(db, 'course_chapters').filter(c => c.course_id === a.p_course)
  if (fn === 'course_plan_update') {
    if (chapters().length) return refused('CS003')
    Object.assign(course, { title: a.p_title, description: a.p_description, level: a.p_level, updated_at: now })
    const plans = rowsOf(db, 'course_plans')
    const plan = plans.find(p => p.course_id === a.p_course)
    if (plan) plan.brief = a.p_brief
    else plans.push({ course_id: a.p_course, brief: a.p_brief })
    return { data: null, error: null }
  }
  if (fn === 'course_plan_delete') {
    if (rowsOf(db, 'course_chapters').some(c => c.course_id === a.p_course) || rowsOf(db, 'course_lessons').some(l => l.course_id === a.p_course)) return refused('CS003')
    // 0065: a question set tied to the course RESTRICTS its delete.
    if (rowsOf(db, 'question_sets').some(q => q.course_id === a.p_course)) return refused('23503')
    for (const [table, column] of [['course_signoffs', 'course_id'], ['course_checks', 'course_id'], ['course_sources', 'course_id'], ['course_designs', 'course_id'], ['course_plans', 'course_id'], ['production_jobs', 'subject_id'], ['courses', 'id']] as const) {
      db.tables[table] = rowsOf(db, table).filter(r => r[column] !== a.p_course)
    }
    sweep(db)
    return { data: null, error: null }
  }
  const designs = rowsOf(db, 'course_designs')
  if (fn === 'course_design_save') {
    const mine = designs.filter(d => d.course_id === a.p_course)
    const version = mine.reduce((n, d) => Math.max(n, d.version as number), 0) + 1
    for (const d of mine) if (d.state === 'draft') d.state = 'replaced'
    designs.push({ course_id: a.p_course, version, state: 'draft', design: a.p_design, approved_at: null, created_at: now })
    return { data: version, error: null }
  }
  if (fn === 'course_design_approve') {
    const mine = designs.filter(d => d.course_id === a.p_course)
    const newest = mine.reduce((n, d) => Math.max(n, d.version as number), 0)
    const d = mine.find(x => x.version === a.p_version)
    if (chapters().length || !d || d.version !== newest || d.state !== 'draft') return refused('CS003')
    for (const x of mine) if (x.state === 'approved') x.state = 'replaced'
    Object.assign(d, { state: 'approved', approved_at: now })
    return { data: null, error: null }
  }
  const sources = rowsOf(db, 'content_sources')
  const uses = rowsOf(db, 'course_sources')
  if (fn === 'course_source_add') {
    let source = a.p_address === null ? undefined : sources.find(s => s.address === a.p_address)
    if (!source) {
      source = { id: newId(db), title: a.p_title, publisher: a.p_publisher, address: a.p_address, read_on: a.p_read_on, passage: a.p_passage }
      sources.push(source)
    }
    if (!uses.some(u => u.course_id === a.p_course && u.source_id === source.id)) uses.push({ course_id: a.p_course, source_id: source.id, used_for: a.p_used_for, added_at: `2026-12-25T10:00:${String(uses.length).padStart(2, '0')}Z` })
    return { data: source.id, error: null }
  }
  if (fn === 'course_source_remove') {
    const cited = rowsOf(db, 'content_source_uses').some(u => u.source_id === a.p_source && rowsOf(db, 'course_lesson_articles').some(x => x.article_id === u.article_id && rowsOf(db, 'course_lessons').some(l => l.id === x.lesson_id && l.course_id === a.p_course)))
    if (cited) return refused('CS003')
    db.tables.course_sources = uses.filter(u => !(u.course_id === a.p_course && u.source_id === a.p_source))
    sweep(db)
    return { data: null, error: null }
  }
  // ── migrations/0063: the lessons ──
  const lessonRows = () => rowsOf(db, 'course_lessons').filter(l => l.course_id === a.p_course).sort((x, y) => Number(String(x.lesson_key).slice(1)) - Number(String(y.lesson_key).slice(1)))
  const linkOf = (l: Row) => rowsOf(db, 'course_lesson_articles').find(x => x.lesson_id === l.id)
  const written = () => lessonRows().filter(l => linkOf(l)).length
  const dropItem = (l: Row) => {
    const link = linkOf(l)
    if (!link) return
    db.tables.content_source_uses = rowsOf(db, 'content_source_uses').filter(u => u.article_id !== link.article_id)
    db.tables.course_lesson_articles = rowsOf(db, 'course_lesson_articles').filter(x => x !== link)
    db.tables.articles = rowsOf(db, 'articles').filter(x => x.id !== link.article_id)
  }
  const dropStructure = () => {
    db.tables.course_chapters = rowsOf(db, 'course_chapters').filter(c => c.course_id !== a.p_course)
    db.tables.course_lessons = rowsOf(db, 'course_lessons').filter(l => l.course_id !== a.p_course)
  }
  // 0064: course_lesson_store is course_lesson_save with the cost ADDED (p_paid) in place of set (p_cost).
  if (fn === 'course_lesson_save' || fn === 'course_lesson_store') {
    const approved = designs.find(d => d.course_id === a.p_course && d.state === 'approved' && d.version === a.p_version)
    const cd = approved && typeof approved.design === 'object' && approved.design !== null ? (approved.design as Row).courseDesign as Row | undefined : undefined
    const planLessons = cd && Array.isArray(cd.lessons) ? cd.lessons as Row[] : null
    const planChapters = cd && Array.isArray(cd.chapters) ? cd.chapters as Row[] : null
    if (!planLessons || !planChapters) return refused('CS003')
    const n = planLessons.findIndex(l => l.id === a.p_key) + 1
    const item = a.p_item as Row | null
    if (n === 0 || a.p_key !== `l${n}` || !item || typeof item.title !== 'string' || item.title.trim() === '' || typeof item.content !== 'string' || item.content === '' || typeof item.content_blocks !== 'object' || item.content_blocks === null || Array.isArray(item.content_blocks)) return refused('CS003')
    const cited = (a.p_cited ?? []) as Row[]
    if (!Array.isArray(cited) || cited.some(c => !/^s[1-9][0-9]?$/.test(String(c.mark)) || !uses.some(u => u.course_id === a.p_course && u.source_id === c.source))) return refused('CS003')
    const job = a.p_job === null ? null : rowsOf(db, 'production_jobs').find(j => j.id === a.p_job && j.kind === 'course-lesson' && j.subject_id === a.p_course && j.state === 'running' && j.error_code === a.p_claim)
    if (a.p_job !== null && !job) return refused('CS003')
    const made = chapters().length === 0
    if (made) {
      planChapters.forEach((c, i) => {
        const id = newId(db)
        rowsOf(db, 'course_chapters').push({ id, course_id: a.p_course, chapter_title: c.title, chapter_order: i + 1 })
        planLessons.filter(l => l.chapter === c.id).forEach((l, place) => rowsOf(db, 'course_lessons').push({ id: newId(db), chapter_id: id, course_id: a.p_course, title: l.title, slug: String(l.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), lesson_order: place + 1, lesson_key: l.id }))
      })
    }
    const done = written()
    if (n !== done + 1 && !(n === done && done > 0)) {
      if (made) dropStructure()
      return refused('CS003')
    }
    const row = lessonRows()[n - 1]
    const fixed = { status: 'lesson-draft', content_type: 'course-lesson', content_id: null, ai_searchable: false, published_at: null, updated_at: now }
    const fields = ['title', 'content', 'excerpt', 'content_blocks', 'read_time', 'ai_summary', 'ai_key_terms', 'blueprint', 'prompt_id', 'prompt_version', 'model', 'quality_score', 'valid_as_at', 'difficulty']
    const text: Row = {}
    for (const f of fields) text[f] = item[f] ?? null
    let id: unknown
    if (n === done) {
      id = linkOf(row)?.article_id
      const old = rowsOf(db, 'articles').find(x => x.id === id)
      if (!old || old.status !== 'lesson-draft') return refused('CS003')
      Object.assign(old, text, { updated_at: now })
      db.tables.content_source_uses = rowsOf(db, 'content_source_uses').filter(u => u.article_id !== id)
    } else {
      id = newId(db)
      rowsOf(db, 'articles').push({ id, slug: `lesson-${String(course.slug)}-${String(a.p_key)}`, ...text, ...fixed })
      rowsOf(db, 'course_lesson_articles').push({ id: newId(db), lesson_id: row.id, article_id: id, article_order: 1 })
    }
    for (const c of cited) rowsOf(db, 'content_source_uses').push({ source_id: c.source, article_id: id, used_for: c.mark })
    if (job) Object.assign(job, { state: 'done', finished_at: now, error_code: null, steps: a.p_steps, cost_micros: fn === 'course_lesson_store' ? Number(job.cost_micros ?? 0) + Number(a.p_paid ?? 0) : a.p_cost })
    course.updated_at = now
    return { data: id, error: null }
  }
  // ── migrations/0075: other words in a written lesson, when the text they were made from still stands ──
  if (fn === 'course_lesson_correct') {
    const row = lessonRows().find(l => l.lesson_key === a.p_key)
    const kept = row ? rowsOf(db, 'articles').find(x => x.id === linkOf(row)?.article_id) : undefined
    const item = a.p_item as Row | null
    if (!kept || kept.status !== 'lesson-draft' || !item || typeof item.content !== 'string' || item.content === '' || typeof item.excerpt !== 'string' || item.excerpt.trim() === '') return refused('CS003')
    if (JSON.stringify(kept.content_blocks) !== JSON.stringify(a.p_was) || kept.ai_summary !== a.p_was_summary) return refused('CS003')
    for (const f of ['content', 'content_blocks', 'excerpt', 'ai_summary', 'read_time', 'quality_score']) kept[f] = item[f]
    Object.assign(kept, { updated_at: now })
    course.updated_at = now
    return { data: 'stamp', error: null }
  }
  if (fn === 'course_lesson_remove') {
    const done = written()
    if (done === 0 || a.p_key !== `l${done}`) return refused('CS003')
    dropItem(lessonRows()[done - 1])
    if (done === 1) dropStructure()
    return { data: done - 1, error: null }
  }
  if (fn === 'course_lessons_clear') {
    const done = written()
    lessonRows().forEach(dropItem)
    dropStructure()
    return { data: done, error: null }
  }
  // ── migrations/0065: an assessment item saved as ONE draft set, its making closed in the same step ──
  if (fn === 'course_assessment_store') {
    const approved = designs.find(d => d.course_id === a.p_course && d.state === 'approved' && d.version === a.p_version)
    const cd = approved && typeof approved.design === 'object' && approved.design !== null ? (approved.design as Row).courseDesign as Row | undefined : undefined
    const plan = cd && Array.isArray(cd.assessment) ? cd.assessment as Row[] : null
    const planLessons = cd && Array.isArray(cd.lessons) ? cd.lessons as Row[] : null
    const item = plan ? plan.find(x => x.id === a.p_key) : undefined
    if (!plan || !planLessons || !item || !Array.isArray(item.outcomes)) return refused('CS003')
    const proven = item.outcomes as string[]
    const qtype = ({ quiz: 'multiple-choice', case: 'scenario', exercise: 'writing' } as Record<string, string>)[String(item.kind)]
    const serves = (l: Row, o: unknown) => Array.isArray(l.outcomes) && (l.outcomes as unknown[]).indexOf(o) >= 0
    const isWritten = (key: unknown) => lessonRows().some(l => l.lesson_key === key && linkOf(l))
    if (!qtype || planLessons.some(l => proven.some(o => serves(l, o)) && !isWritten(l.id))) return refused('CS003')
    const set = a.p_set as Row | null
    const qs = a.p_questions as Row[] | null
    const kase = a.p_case as Row | null
    if (!set || typeof set.title !== 'string' || set.title.trim() === '' || !Array.isArray(qs) || qs.length < 1 || qs.length > 20) return refused('CS003')
    if ((item.kind === 'case') !== (typeof kase === 'object' && kase !== null)) return refused('CS003')
    if (kase && (kase.caseId !== 'c1' || typeof kase.title !== 'string' || kase.title.trim() === '' || typeof kase.exhibit_html !== 'string' || kase.exhibit_html === '')) return refused('CS003')
    for (const q of qs) {
      const lesson = planLessons.find(l => l.id === q.lesson)
      if (!q || q.type !== qtype || typeof q.questionText !== 'string' || q.questionText.trim() === '' || proven.indexOf(String(q.outcome)) < 0 || !lesson || !serves(lesson, q.outcome) || (q.caseId ?? null) !== (item.kind === 'case' ? 'c1' : null)) return refused('CS003')
      const options = Array.isArray(q.options) ? q.options : null
      if (item.kind === 'exercise' ? !(options && options.length === 0 && q.correctIndex === null && q.writingModelAnswer && q.writingExplanation) : !(options && options.length === 4 && typeof q.correctIndex === 'number' && [0, 1, 2, 3].indexOf(q.correctIndex) >= 0 && q.explanation)) return refused('CS003')
    }
    if (proven.some(o => !qs.some(q => q.outcome === o))) return refused('CS003')
    const sets = rowsOf(db, 'question_sets')
    let kept = sets.find(x => x.course_id === a.p_course && x.design_version === a.p_version && x.item_key === a.p_key)
    if (kept && (kept.status !== 'draft' || rowsOf(db, 'question_explainers').some(e => e.set_id === kept?.id))) return refused('CS003')
    // 0066: a lesson the item is set on, written again after the caller read it.
    if (typeof set.lessons_at === 'string' && planLessons.some(l => proven.some(o => serves(l, o)) && lessonRows().some(r => r.lesson_key === l.id && String(rowsOf(db, 'articles').find(x => x.id === linkOf(r)?.article_id)?.updated_at) > String(set.lessons_at)))) return refused('CS003')
    const job = rowsOf(db, 'production_jobs').find(j => j.id === a.p_job && j.kind === 'course-assessment' && j.subject_id === a.p_course && j.state === 'running' && j.error_code === a.p_claim)
    if (!job) return refused('CS003')
    const fields = { title: set.title.trim(), excerpt: set.excerpt ?? null, difficulty: set.difficulty ?? null, topic: set.topic ?? null, question_type: qtype, prompt_id: set.prompt_id ?? null, prompt_version: set.prompt_version ?? null, model: set.model ?? null, quality_score: set.quality_score ?? null, updated_at: now }
    if (kept) {
      const id = kept.id
      db.tables.questions = rowsOf(db, 'questions').filter(q => q.set_id !== id)
      db.tables.question_cases = rowsOf(db, 'question_cases').filter(c => c.set_id !== id)
      Object.assign(kept, fields)
    } else {
      kept = { id: newId(db), slug: `assessment-${String(course.slug)}-v${String(a.p_version)}-${String(a.p_key)}`, status: 'draft', published_at: null, article_slug: null, content_id: null, course_id: a.p_course, design_version: a.p_version, item_key: a.p_key, ...fields }
      sets.push(kept)
    }
    if (kase) rowsOf(db, 'question_cases').push({ id: newId(db), set_id: kept.id, case_id: 'c1', title: String(kase.title).trim(), exhibit_html: kase.exhibit_html })
    qs.forEach((q, i) => {
      const options = q.options as string[]
      rowsOf(db, 'questions').push({ id: newId(db), set_id: kept?.id, question_order: i + 1, type: qtype, question_text: q.questionText, option_a: options[0] ?? null, option_b: options[1] ?? null, option_c: options[2] ?? null, option_d: options[3] ?? null,
        correct_index: q.correctIndex ?? null, explanation: q.explanation ?? null, writing_model_answer: q.writingModelAnswer ?? null, writing_explanation: q.writingExplanation ?? null, case_id: q.caseId ?? null, primary_topic: q.primaryTopic ?? null,
        difficulty: q.difficulty ?? null, time_target_minutes: q.timeTargetMinutes ?? null, points: q.points ?? null, lesson_key: q.lesson, outcome_key: q.outcome })
    })
    Object.assign(job, { state: 'done', finished_at: now, error_code: null, steps: a.p_steps })
    course.updated_at = now
    return { data: kept.id, error: null }
  }
  // ── migrations/0066: a check is kept, a course is signed, a sign-off is taken back ──
  const isApproved = () => designs.some(d => d.course_id === a.p_course && d.state === 'approved' && d.version === a.p_version)
  if (fn === 'course_check_store') {
    const row = qualityState(db, course).find(q => q.kind === a.p_kind && q.key === a.p_key && q.state !== 'missing' && q.state !== 'uncited')
    const check = a.p_check as Row | null
    if (!isApproved() || !row || row.stamp !== a.p_stamp || !check || typeof check.result !== 'object' || check.result === null || Array.isArray(check.result)) return refused('CS003')
    if (!/^[0-9a-f]{16}$/.test(String(check.prompt_id))) return refused('23514')
    const job = rowsOf(db, 'production_jobs').find(j => j.id === a.p_job && j.kind === 'course-check' && j.subject_id === a.p_course && j.state === 'running' && j.error_code === a.p_claim)
    if (!job) return refused('CS003')
    const checks = rowsOf(db, 'course_checks')
    let kept = checks.find(k => k.course_id === a.p_course && k.kind === a.p_kind && k.subject_key === a.p_key)
    if (!kept) { kept = { id: newId(db), course_id: a.p_course, kind: a.p_kind, subject_key: a.p_key }; checks.push(kept) } else db.ids += 1
    Object.assign(kept, { design_version: a.p_version, stamp: row.stamp, prompt_id: check.prompt_id, prompt_version: check.prompt_version, model: check.model, result: check.result, checked_at: `2026-12-26T10:00:${String(db.ids % 60).padStart(2, '0')}Z` })
    Object.assign(job, { state: 'done', finished_at: now, error_code: null, steps: a.p_steps })
    return { data: kept.id, error: null }
  }
  if (fn === 'course_sign') {
    const all = qualityState(db, course)
    const name = typeof a.p_signer === 'string' ? a.p_signer.trim() : ''
    if (!isApproved() || !all.length || all.some(q => ['fresh', 'uncited', 'made'].indexOf(String(q.state)) < 0) || a.p_state !== wholeStamp(db, course) || name.length < 2 || name.length > 120) return refused('CS003')
    if (course?.published_signoff && (course.live_chapters == null || course.release_chapters === course.live_chapters)) return refused('CS004')
    for (const s of rowsOf(db, 'course_signoffs')) if (s.course_id === a.p_course && s.withdrawn_at === null && s.id !== course?.published_signoff) s.withdrawn_at = now
    const id = newId(db)
    rowsOf(db, 'course_signoffs').push({ id, course_id: a.p_course, design_version: a.p_version, signer: name, state_stamp: a.p_state, summary: {}, signed_at: now, withdrawn_at: null, went_live_at: null })
    return { data: id, error: null }
  }
  if (fn === 'course_sign_withdraw') {
    const kept = rowsOf(db, 'course_signoffs').find(s => s.id === a.p_signoff && s.course_id === a.p_course && s.withdrawn_at === null)
    if (!kept) return refused('CS003')
    if (rowsOf(db, 'courses').some(c => c.published_signoff === kept.id)) return refused('CS004')
    kept.withdrawn_at = now
    return { data: null, error: null }
  }
  if (fn === 'course_release_set') {
    const c = planned(a.p_course), cd = c && designOf(db, c), n = a.p_chapters
    if (!c || !cd) return refused('CS003')
    if (c.published_signoff && c.live_chapters == null) return refused('CS004')
    if (n !== null && (Number(n) < 1 || Number(n) >= (cd.chapters as Row[]).length || Number(n) <= Number(c.live_chapters ?? 0))) return refused('CS003')
    c.release_chapters = n
    return { data: null, error: null }
  }
  if (fn === 'course_publish') {
    const c = rowsOf(db, 'courses').find(x => x.id === a.p_course && (!x.published_signoff || (x.live_chapters != null && x.release_chapters !== x.live_chapters)))
    const signed = rowsOf(db, 'course_signoffs').find(s => s.course_id === a.p_course && s.withdrawn_at === null && s.state_stamp === a.p_state && s.design_version === a.p_version)
    if (!c || !isApproved() || !signed || a.p_state !== wholeStamp(db, course)) return refused('CS003')
    const cd = designOf(db, c) as Row, part = c.release_chapters == null ? Infinity : Number(c.release_chapters)
    for (const l of rowsOf(db, 'course_lessons').filter(x => x.course_id === c.id && (part === Infinity || lessonChapter(cd, x.lesson_key) <= part))) for (const k of rowsOf(db, 'course_lesson_articles').filter(x => x.lesson_id === l.id)) { const t = rowsOf(db, 'articles').find(x => x.id === k.article_id); if (t) t.status = 'lesson' }
    c.status = 'published'; c.published_signoff = signed.id; c.live_chapters = c.release_chapters ?? null
    for (const s of rowsOf(db, 'course_signoffs')) if (s.course_id === c.id && s.withdrawn_at === null && s.id !== signed.id) s.withdrawn_at = now
    signed.went_live_at = now
    return { data: null, error: null }
  }
  if (fn === 'course_unpublish') {
    const c = rowsOf(db, 'courses').find(x => x.id === a.p_course && x.published_signoff)
    if (!c) return refused('CS003')
    c.status = 'draft'; c.published_signoff = null; c.live_chapters = null
    for (const l of rowsOf(db, 'course_lessons').filter(x => x.course_id === c.id)) for (const k of rowsOf(db, 'course_lesson_articles').filter(x => x.lesson_id === l.id)) { const t = rowsOf(db, 'articles').find(x => x.id === k.article_id); if (t) t.status = 'lesson-draft' }
    return { data: null, error: null }
  }
  return refused('XX000')
}

export function plannerClient(db: PlannerDb) {
  return {
    from(table: string) {
      return {
        select: (columns: string) => new Query(db, table, 'select', columns),
        insert: (payload: Row | Row[]) => new Query(db, table, 'insert', '', payload),
        update: (payload: Row) => new Query(db, table, 'update', '', payload),
        delete: () => new Query(db, table, 'delete', ''),
      }
    },
    async rpc(fn: string, args: Row): Promise<{ data: unknown; error: DbError | null }> {
      db.rpcs.push({ fn, args })
      db.beforeRpc?.(fn)
      const code = db.rpcErrors[fn]
      // An empty code is the database that gave no answer.
      return code !== undefined ? refused(code) : play(db, fn, args)
    },
  }
}
