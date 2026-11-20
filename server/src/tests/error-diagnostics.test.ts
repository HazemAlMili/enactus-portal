jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import {createUser} from '../controllers/userController';
import {reportError} from '../lib/errorDiagnostics';
import {invoke,mockSupabase,profile} from './helpers/mockSupabase';
const secret='fixture-private-value-do-not-log';
const body={name:'Synthetic error fixture',email:'errors@enactus.com',password:secret,role:'Member',department:'HR',position:'Member'};
const actor=profile('caller',{role:'Head',department:'HR'});
let spy:jest.SpyInstance;
beforeEach(()=>{jest.clearAllMocks();spy=jest.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>spy.mockRestore());
function noSecrets(value:unknown){const text=JSON.stringify(value);expect(text).not.toContain(secret);expect(text).not.toContain('Bearer');expect(text).not.toContain('SELECT');expect(text).not.toContain('postgres://');}
test('unknown controller error returns a trace and generic message without serializing the exception',async()=>{
 (getSupabaseAdmin as jest.Mock).mockImplementation(()=>{throw Object.assign(new Error('SELECT password='+secret+' postgres://'+secret),{code:'42P01',status:500,config:{headers:{Authorization:'Bearer '+secret}},response:{data:{password:secret}}});});
 const result=await invoke(createUser,actor,body);expect(result.statusCode).toBe(500);expect(result.body.code).toBe('RECRUITMENT_FAILED');expect(result.body.traceId).toMatch(/^[0-9a-f-]{36}$/);noSecrets(result.body);noSecrets(spy.mock.calls);expect(JSON.stringify(spy.mock.calls)).toContain('42P01');
});
test('Saga failure preserves operation key/retry contract and logs only stage/provider code/trace',async()=>{
 const db=mockSupabase({profiles:[actor],tasks:[]});db.rpc.mockRejectedValueOnce(Object.assign(new Error('SELECT password='+secret),{code:'23505',status:500,headers:{Authorization:'Bearer '+secret}}));(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
 const result=await invoke(createUser,actor,body);expect(result.statusCode).toBe(500);expect(result.body).toMatchObject({code:'RECRUITMENT_INCOMPLETE',retryable:true});expect(result.body.operationKey).toMatch(/^[0-9a-f-]{36}$/);expect(result.body.traceId).toMatch(/^[0-9a-f-]{36}$/);noSecrets(result.body);noSecrets(spy.mock.calls);expect(JSON.stringify(spy.mock.calls)).toContain('reservation');
});
test('lease release failure cannot replace the original safe retry identity with a raw exception',async()=>{
 const db=mockSupabase({profiles:[actor],tasks:[]});db.auth.admin.createUser.mockRejectedValueOnce(new Error('Auth password='+secret));
 const original=db.from;db.from=((table:string)=>{const q=original(table),update=q.update.bind(q);q.update=(payload:any)=>{if(table==='recruitment_operations'&&payload.lease_until)throw Object.assign(new Error('Bearer '+secret),{code:'ECONNRESET'});return update(payload);};return q;}) as typeof db.from;
 (getSupabaseAdmin as jest.Mock).mockReturnValue(db);const result=await invoke(createUser,actor,body);
 expect(result.statusCode).toBe(500);expect(result.body.code).toBe('RECRUITMENT_INCOMPLETE');expect(result.body.operationKey).toBeDefined();expect(result.body.retryable).toBe(true);noSecrets(result.body);noSecrets(spy.mock.calls);expect(JSON.stringify(spy.mock.calls)).toContain('lease_release');
});
test('known duplicate-account validation stays400 and does not log credentials',async()=>{
 const db=mockSupabase({profiles:[profile('existing',{email:body.email})],tasks:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
 const result=await invoke(createUser,actor,body);expect(result.statusCode).toBe(400);expect(result.body.message).toContain('already exists');expect(result.body.code).toBe('RECRUITMENT_VALIDATION');expect(db.auth.admin.createUser).not.toHaveBeenCalled();noSecrets(spy.mock.calls);
});
test('hostile error getters do not break sanitization',()=>{const error=Object.defineProperty({},'code',{get(){throw new Error(secret);}});expect(reportError('fixture.failure',error)).toMatch(/^[0-9a-f-]{36}$/);noSecrets(spy.mock.calls);});
