// A small in-memory stand-in for the database, for the Course Planner's
// handler tests only. It honours the filters a query names (eq, neq, in), so
// a test proves what a handler asked for; and it plays the seven course
// system functions of migrations/0062 the way the real ones answer.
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
  private sort: { column: string; ascending: boolean } | null = null
  private returning: string | null = null
  constructor(private db: PlannerDb, private table: string, private mode: 'select' | 'update' | 'delete' | 'insert', private columns: string, private payload: Row | Row[] | null = null) {}
  eq(column: string, value: unknown): this { this.tests.push(r => r[column] === value); return this }
  neq(column: string, value: unknown): this { this.tests.push(r => r[column] !== value); return this }
  in(column: string, values: readonly unknown[]): this { this.tests.push(r => values.indexOf(r[column]) >= 0); return this }
  order(column: string, options?: { ascending?: boolean }): this { this.sort = { column, ascending: options?.ascending !== false }; return this }
  limit(n: number): this { this.cap = n; return this }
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
      if (sort) rows = [...rows].sort((a, b) => (String(a[sort.column]) < String(b[sort.column]) ? -1 : String(a[sort.column]) > String(b[sort.column]) ? 1 : 0) * (sort.ascending ? 1 : -1))
      if (this.cap !== null) rows = rows.slice(0, this.cap)
      return { data: rows.map(r => this.pick(r, this.columns)), error: null }
    }
    if (this.db.failing.has(`${this.table}:write`)) return { data: null, error: FAILED }
    this.db.writes.push(`${this.mode}:${this.table}`)
    if (this.mode === 'insert') {
      const made = (Array.isArray(this.payload) ? this.payload : [this.payload as Row]).map(r => ({ id: newId(this.db), created_at: `2026-12-25T10:00:${String(this.db.ids).padStart(2, '0')}Z`, ...r }))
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

/** The seven functions of migrations/0062, as far as the handlers can tell them apart. */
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
  const course = planned(a.p_course)
  if (!course) return refused('CS003')
  if (fn === 'course_plan_update') {
    Object.assign(course, { title: a.p_title, description: a.p_description, level: a.p_level, updated_at: now })
    for (const p of rowsOf(db, 'course_plans')) if (p.course_id === a.p_course) p.brief = a.p_brief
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
    if (!d || d.version !== newest || d.state !== 'draft') return refused('CS003')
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
    db.tables.course_sources = uses.filter(u => !(u.course_id === a.p_course && u.source_id === a.p_source))
    sweep(db)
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
      const code = db.rpcErrors[fn]
      return code ? refused(code) : play(db, fn, args)
    },
  }
}
