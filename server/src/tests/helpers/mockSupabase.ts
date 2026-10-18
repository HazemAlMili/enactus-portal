// In-memory test dependency. Never imports the SDK, env files, or a live database.
type Row = Record<string, any>;
type Action = 'select' | 'insert' | 'upsert' | 'update' | 'delete';

export function mockSupabase(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const writes: { table: string; action: Action; payload?: any }[] = [];
  const queries: { table: string; action: Action }[] = [];
  const failures: { table: string; action: Action; skip: number }[] = [];
  class Query {
    action: Action = 'select';
    payload: any;
    predicates: ((row: Row) => boolean)[] = [];
    sort?: { key: string; ascending: boolean };
    max?: number;
    countRequested = false;
    constructor(readonly table: string) {}
    select(_columns?: string, options?: { count?: string; head?: boolean }) { this.countRequested = !!options?.count; return this; }
    eq(key: string, value: any) { this.predicates.push(row => row[key] === value); return this; }
    neq(key: string, value: any) { this.predicates.push(row => row[key] != null && row[key] !== value); return this; }
    in(key: string, values: any[]) { this.predicates.push(row => values.includes(row[key])); return this; }
    not(key: string, _op: string, value: any) { this.predicates.push(row => row[key] !== value); return this; }
    order(key: string, options: { ascending: boolean }) { this.sort = { key, ...options }; return this; }
    limit(max: number) { this.max = max; return this; }
    insert(payload: any) { this.action = 'insert'; this.payload = payload; return this; }
    upsert(payload: any, _options?: any) { this.action = 'upsert'; this.payload = payload; return this; }
    update(payload: any) { this.action = 'update'; this.payload = payload; return this; }
    delete() { this.action = 'delete'; return this; }
    async execute(single = false, optional = false): Promise<any> {
      queries.push({ table: this.table, action: this.action });
      const failure = failures.findIndex(f => f.table === this.table && f.action === this.action);
      if (failure >= 0 && failures[failure].skip-- === 0) { failures.splice(failure, 1); return { data: null, count: null, error: { message: 'Injected test failure' } }; }
      const rows = tables[this.table] ||= [];
      let result = rows.filter(row => this.predicates.every(p => p(row)));
      if (this.action !== 'select') {
        writes.push({ table: this.table, action: this.action, payload: structuredClone(this.payload) });
        if (this.action === 'update') result.forEach(row => Object.assign(row, structuredClone(this.payload)));
        if (this.action === 'delete') tables[this.table] = rows.filter(row => !result.includes(row));
        if (this.action === 'insert' || this.action === 'upsert') {
          result = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((item: Row, i: number) => {
            const existing = this.action === 'upsert' ? rows.find(row => row.id === item.id) : undefined;
            if (existing) { Object.assign(existing, structuredClone(item)); return existing; }
            const row = { id: `inserted-${rows.length}-${i}`, ...structuredClone(item) }; rows.push(row); return row;
          });
        }
      }
      if (this.sort) { const { key, ascending } = this.sort; result = [...result].sort((a, b) => (Number(a[key]) - Number(b[key])) * (ascending ? 1 : -1)); }
      if (this.max !== undefined) result = result.slice(0, this.max);
      if (single && !result.length && !optional) return { data: null, error: { message: 'Not found' } };
      return { data: structuredClone(single ? result[0] || null : result), error: null, count: this.countRequested ? result.length : undefined };
    }
    single() { return this.execute(true); }
    maybeSingle() { return this.execute(true, true); }
    then(resolve: (value: any) => any, reject?: (reason: any) => any) { return this.execute().then(resolve, reject); }
  }
  return {
    tables, writes, queries,
    failNext: (table: string, action: Action = 'select', skip = 0) => failures.push({ table, action, skip }),
    from: (table: string) => new Query(table),
    auth: {
      getUser: jest.fn(async () => ({ data: { user: { id: 'caller' } }, error: null })),
      admin: {
        createUser: jest.fn(async () => ({ data: { user: { id: 'new-user' } }, error: null })),
        deleteUser: jest.fn(async () => ({ error: null })),
        updateUserById: jest.fn(async () => ({ error: null })),
      },
    },
  };
}

export function profile(id = 'caller', overrides: Row = {}): Row {
  return { id, name: 'Test Fixture', email: 'fixture@enactus.com', role: 'HR', department: 'HR', position: 'Team Leader', is_test: false, hours_approved: 120, points: 20, tasks_completed: 2, warnings: [], responsible_departments: [], ...overrides };
}

export async function invoke(handler: any, user: Row, body: Row = {}, params: Row = {}) {
  const req: any = { user, body, validatedBody: body, params, query: {}, headers: {} };
  const res: any = { statusCode: 200, body: undefined, headers: {}, status(code: number) { this.statusCode = code; return this; }, json(value: any) { this.body = value; return this; }, set(key: string, value: string) { this.headers[key] = value; return this; } };
  await handler(req, res);
  return res;
}
