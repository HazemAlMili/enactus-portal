// In-memory test dependency. Never imports the SDK, env files, or a live database.
import { mockTaskStatusRpc } from './mockTaskStatusRpc';
import { mockTaskGroupRpc } from './mockTaskGroupRpc';
type Row = Record<string, any>;
type Action = 'select' | 'insert' | 'upsert' | 'update' | 'delete';

export function mockSupabase(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const writes: { table: string; action: Action; payload?: any }[] = [];
  const queries: { table: string; action: Action }[] = [];
  const failures: { table: string; action: Action; skip: number }[] = [];
  const authUsers = new Map<string, Row>();
  class Query {
    action: Action = 'select';
    payload: any;
    predicates: ((row: Row) => boolean)[] = [];
    sort?: { key: string; ascending: boolean };
    max?: number;
    countRequested = false;
    constructor(readonly table: string) {}
    select(_columns?: string, options?: { count?: string; head?: boolean }) { this.countRequested = !!options?.count; return this; }
    eq(key: string, value: any) { this.predicates.push(row => key === 'warnings' && typeof value === 'string' ? JSON.stringify(row[key]) === value : row[key] === value); return this; }
    is(key: string, value: any) { this.predicates.push(row => value === null ? row[key] == null : row[key] === value); return this; }
    neq(key: string, value: any) { this.predicates.push(row => row[key] != null && row[key] !== value); return this; }
    in(key: string, values: any[]) { this.predicates.push(row => values.includes(row[key])); return this; }
    or(expression: string) {
      // Exact existing roster filters: responsibility department(s) OR caller.
      const match = expression.match(/^department\.(?:in\.\(([^)]*)\)|eq\."([^"]*)"),id\.eq\.([a-zA-Z0-9-]+)$/);
      if (!match) throw new Error('Unsupported test OR filter');
      const departments = match[1] ? match[1].split(',').map(value => JSON.parse(value)) : [match[2]];
      this.predicates.push(row => departments.includes(row.department) || row.id === match[3]);
      return this;
    }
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
  const statusRpc = mockTaskStatusRpc(tables), groupRpc = mockTaskGroupRpc(tables);
  // Controller contract model only; SQL rollback, triggers, ACLs and locks are
  // asserted separately against real Postgres/PostgREST in the master fixture.
  async function hourRpc(p: Row) {
    const before = structuredClone(tables), writeCount = writes.length;
    const unwrap = (r: any) => { if (r.error) throw r.error; return r.data; };
    try {
      const old = tables.hour_logs?.find(l => l.id === p.p_expected?.id);
      if (p.p_operation !== 'create' && (!old || JSON.stringify(old) !== JSON.stringify(p.p_expected))) throw { code: '40001' };
      const userId = p.p_operation === 'create' ? p.p_log.user_id : old!.user_id;
      let amount = 0, sign = 1;
      if (p.p_operation === 'create' && p.p_log.status === 'Approved') amount = p.p_log.amount;
      if (p.p_operation === 'delete' && old!.status === 'Approved') { amount = old!.amount; sign = -1; }
      if (p.p_operation === 'status') {
        if (p.p_log.status === 'Approved' && old!.status !== 'Approved') amount = old!.amount;
        if (p.p_log.status !== 'Approved' && old!.status === 'Approved') { amount = old!.amount; sign = -1; }
      }
      const owner = unwrap(await new Query('profiles').eq('id', userId).single());
      if (amount) unwrap(await new Query('profiles').update({
        hours_approved: Math.max(0, Number(owner.hours_approved || 0) + sign * amount),
        points: Math.max(0, Number(owner.points || 0) + sign * Math.round(amount / 6)),
      }).eq('id', userId));
      if (p.p_operation === 'create') return { data: unwrap(await new Query('hour_logs').insert(p.p_log).single()), error: null };
      if (p.p_operation === 'delete') {
        unwrap(await new Query('hour_logs').delete().eq('id', old!.id));
        return { data: { message: 'Hour log deleted successfully' }, error: null };
      }
      const update: Row = { status: p.p_log.status };
      if (p.p_log.status === 'Approved' && old!.status !== 'Approved') update.approved_by = p.p_log.approved_by;
      return { data: unwrap(await new Query('hour_logs').update(update).eq('id', old!.id).single()), error: null };
    } catch (error) {
      for (const key of Object.keys(tables)) delete tables[key]; Object.assign(tables, before);
      writes.length = writeCount; return { data: null, error };
    }
  }
  async function recruitmentRpc(name: string, p: Row): Promise<any> {
    const jobs = tables.recruitment_operations ||= [];
    if (name === 'reserve_recruitment_operation') {
      const prior = jobs.find(j => j.actor_id === p.p_actor && j.request_key === p.p_key);
      if (prior) {
        if (prior.payload_digest !== p.p_digest) return { data: null, error: { code: 'P0001' } };
        if (prior.state !== 'completed') Object.assign(prior, { lease_token: p.p_lease, lease_until: new Date(Date.now()+120000).toISOString() });
        return {data:structuredClone(prior),error:null};
      }
      const job = {id:jobs.length?'new-user-'+jobs.length:'new-user',actor_id:p.p_actor,request_key:p.p_key,payload_digest:p.p_digest,
        profile_payload:p.p_profile,mission_templates:p.p_templates,is_test:p.p_test,state:'reserved',lease_token:p.p_lease,lease_until:new Date(Date.now()+120000).toISOString()};
      jobs.push(job); return {data:structuredClone(job),error:null};
    }
    const before = structuredClone(tables), writeCount = writes.length;
    const unwrap = (r: any) => { if(r.error) throw r.error; return r.data; };
    try {
      const job = jobs.find(j => j.id===p.p_operation);
      if (!job || job.auth_user_id!==p.p_auth_user || job.lease_token!==p.p_lease) throw {code:'P0001'};
      if (['finalized','completed'].includes(job.state)) return {data:structuredClone(tables.profiles.find(u=>u.id===p.p_auth_user)),error:null};
      const user = unwrap(await new Query('profiles').upsert({id:p.p_auth_user,...job.profile_payload}).single());
      if (job.mission_templates.length) unwrap(await new Query('tasks').insert(job.mission_templates.map((t: Row)=>({...t,assigned_to:p.p_auth_user,status:'Pending',is_test:job.is_test}))));
      job.state='finalized'; return {data:user,error:null};
    } catch(error) {
      for (const key of Object.keys(tables)) delete tables[key]; Object.assign(tables,before);
      writes.length=writeCount; return {data:null,error};
    }
  }
  return {
    tables, writes, queries, authUsers,
    rpc: jest.fn((name: string, params: Row) => ['reserve_recruitment_operation','finalize_recruitment_operation'].includes(name) ? recruitmentRpc(name,params) : name === 'mutate_hour_log_atomic' ? hourRpc(params) : name === 'apply_task_status_atomic' ? statusRpc(name, params) : groupRpc(name, params)),
    failNext: (table: string, action: Action = 'select', skip = 0) => failures.push({ table, action, skip }),
    from: (table: string) => new Query(table),
    auth: {
      getUser: jest.fn(async () => ({ data: { user: { id: 'caller' } }, error: null })),
      admin: {
        createUser: jest.fn(async (attrs: Row) => {
          const user={id:attrs.id||'new-user',email:attrs.email,app_metadata:attrs.app_metadata,banned_until:attrs.ban_duration?'2099-01-01T00:00:00Z':null};
          authUsers.set(user.id,user);
          (tables.profiles ||= []).push(profile(user.id,{name:attrs.user_metadata?.name,email:attrs.email,role:'Member',department:null,hours_approved:0,points:0,tasks_completed:0}));
          return {data:{user:structuredClone(user)},error:null};
        }),
        getUserById: jest.fn(async (id: string) => authUsers.has(id) ? {data:{user:structuredClone(authUsers.get(id))},error:null} : {data:{user:null},error:{status:404}}),
        deleteUser: jest.fn(async () => ({ error: null })),
        updateUserById: jest.fn(async (id: string,attrs: Row) => {
          const user=authUsers.get(id);if(user&&attrs.ban_duration==='none') user.banned_until=null;
          return {data:{user:user?structuredClone(user):null},error:null};
        }),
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
