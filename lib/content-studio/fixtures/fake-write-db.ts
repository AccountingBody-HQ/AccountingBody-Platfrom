// A stand-in for the supabase-js client for the note publish tests (E3): the
// reads the publish handler and the note reader make (select, eq, like,
// ilike, order, limit, maybeSingle; a read awaited without maybeSingle answers its
// list, as the explainer publish handler's set read does, E4b-1) and one
// insert (insert, select, single). Every read and insert is recorded;
// nothing else is offered.

type Row = Record<string, unknown>

export interface FakeWriteDb {
  tables: Record<string, Row[]>
  /** Tables whose reads fail. */
  failing: Set<string>
  /** The next insert's error, if set (used once). */
  insertError: { message: string; code: string } | null
  /** Every update's error, if set (CS9). */
  updateError?: { message: string; code: string }
  reads: string[]
  inserts: { table: string; row: Row }[]
  /** D410: updates (the note upgrade), each with the rows it matched. */
  updates: { table: string; values: Row; matched: number }[]
}

export function fakeWriteDb(tables: Record<string, Row[]> = {}): FakeWriteDb {
  return { tables, failing: new Set(), insertError: null, reads: [], inserts: [], updates: [] }
}

const FAILED = { message: 'invented failure', code: 'XX000' }

class Read {
  private filters: ((row: Row) => boolean)[] = []
  private descending: string | null = null
  private ascending: string | null = null
  private cap: number | null = null
  constructor(private db: FakeWriteDb, private table: string, private columns: string) {
    db.reads.push(`${table}:${columns}`)
  }
  eq(column: string, value: unknown): this {
    this.filters.push(row => row[column] === value)
    return this
  }
  contains(column: string, values: unknown[]): this {
    this.filters.push(row => Array.isArray(row[column]) && values.every(v => (row[column] as unknown[]).includes(v)))
    return this
  }
  like(column: string, pattern: string): this {
    const prefix = pattern.replace(/%$/, '')
    this.filters.push(row => typeof row[column] === 'string' && (row[column] as string).startsWith(prefix))
    return this
  }
  ilike(column: string, pattern: string): this {
    // E4b-2: '%words%' with \% \_ \\ escapes, matched without case.
    const inner = pattern.replace(/^%/, '').replace(/%$/, '').replace(/\\([\\%_])/g, '$1').toLowerCase()
    this.filters.push(row => typeof row[column] === 'string' && (row[column] as string).toLowerCase().includes(inner))
    return this
  }
  order(column: string, options: { ascending: boolean }): this {
    this.descending = options.ascending ? null : column
    this.ascending = options.ascending ? column : null
    return this
  }
  limit(n: number): this {
    this.cap = n
    return this
  }
  /** A list read: awaiting the query without maybeSingle answers every matching row. */
  then<T>(resolve: (value: { data: Row[] | null; error: typeof FAILED | null }) => T, reject?: (reason: unknown) => T): Promise<T> {
    const answer = this.db.failing.has(this.table)
      ? { data: null, error: FAILED }
      : { data: this.listed().map(r => this.pick(r)), error: null }
    return Promise.resolve(answer).then(resolve, reject)
  }
  /** A list read's rows: filtered, then ordered and capped when asked (E4b-2; earlier list reads ask neither). */
  private listed(): Row[] {
    let rows = (this.db.tables[this.table] ?? []).filter(r => this.filters.every(f => f(r)))
    const key = this.ascending ?? this.descending
    if (key) {
      const sign = this.ascending ? 1 : -1
      rows = [...rows].sort((a, b) => sign * (typeof a[key] === 'number' && typeof b[key] === 'number' ? (a[key] as number) - (b[key] as number) : String(a[key]).localeCompare(String(b[key]))))
    }
    return this.cap === null ? rows : rows.slice(0, this.cap)
  }
  private pick(row: Row): Row {
    const out: Row = {}
    for (const c of this.columns.split(',').map(s => s.trim())) out[c] = row[c] ?? null
    return out
  }
  async maybeSingle(): Promise<{ data: Row | null; error: typeof FAILED | null }> {
    if (this.db.failing.has(this.table)) return { data: null, error: FAILED }
    let rows = (this.db.tables[this.table] ?? []).filter(r => this.filters.every(f => f(r)))
    if (this.descending) {
      const key = this.descending
      rows = [...rows].sort((a, b) => String(b[key]).localeCompare(String(a[key])))
    }
    if (this.cap !== null) rows = rows.slice(0, this.cap)
    const first = rows[0]
    if (!first) return { data: null, error: null }
    const out: Row = {}
    for (const c of this.columns.split(',').map(s => s.trim())) out[c] = first[c] ?? null
    return { data: out, error: null }
  }
}

export function fakeWriteClient(db: FakeWriteDb) {
  return {
    from(table: string) {
      return {
        select(columns: string) {
          return new Read(db, table, columns)
        },
        update(values: Row) {
          // D410: update(...).eq/is(...).select(columns) answers the matched rows (after the change).
          const filters: ((row: Row) => boolean)[] = []
          const chain = {
            eq(column: string, value: unknown) { filters.push(r => r[column] === value); return chain },
            is(column: string, value: unknown) { filters.push(r => (r[column] ?? null) === value); return chain },
            async select(columns: string): Promise<{ data: Row[] | null; error: typeof FAILED | null }> {
              if (db.updateError) return { data: null, error: db.updateError }
              if (db.failing.has(table)) return { data: null, error: FAILED }
              const rows = (db.tables[table] ?? []).filter(r => filters.every(f => f(r)))
              for (const r of rows) Object.assign(r, values)
              db.updates.push({ table, values, matched: rows.length })
              return { data: rows.map(r => { const out: Row = {}; for (const c of columns.split(',').map(s => s.trim())) out[c] = r[c] ?? null; return out }), error: null }
            },
          }
          return chain
        },
        insert(row: Row) {
          return {
            select(columns: string) {
              return {
                async single(): Promise<{ data: Row | null; error: { message: string; code: string } | null }> {
                  if (db.insertError) {
                    const error = db.insertError
                    db.insertError = null
                    return { data: null, error }
                  }
                  db.inserts.push({ table, row })
                  ;(db.tables[table] ??= []).push(row)
                  const out: Row = {}
                  for (const c of columns.split(',').map(s => s.trim())) out[c] = row[c] ?? null
                  return { data: out, error: null }
                },
              }
            },
          }
        },
      }
    },
  }
}
