// A small in-memory stand-in for the database, for the Course Planner's
// handler tests only. It honours the filters a query names (eq, neq, in), so
// a test proves what a handler asked for; and it plays the course system's
// functions of migrations/0062, 0063 and 0064 the way the real ones answer (all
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
      // Migration 0064's partial unique index.
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload as Row]
      const running = (r: Row) => (r.kind === 'course-lesson' || r.kind === 'course-design') && r.subject_kind === 'course' && r.state === 'running'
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
  const course = planned(a.p_course)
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
    for (const [table, column] of [['course_sources', 'course_id'], ['course_designs', 'course_id'], ['course_plans', 'course_id'], ['production_jobs', 'subject_id'], ['courses', 'id']] as const) {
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
      const code = db.rpcErrors[fn]
      return code ? refused(code) : play(db, fn, args)
    },
  }
}
