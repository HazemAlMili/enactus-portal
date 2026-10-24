jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
// This suite isolates authentication; real HTTP budgets are covered separately.
jest.mock('../lib/requestLimits',()=>({markAuthenticatedForRateLimit:jest.fn(),authenticatedRequestLimiter:(_req: any,_res: any,next: any)=>next()}));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { protect, authorize, authorizeHROnly } from '../middleware/authMiddleware';
import { mockSupabase, profile } from './helpers/mockSupabase';

function response(){return{statusCode:200,body:undefined as any,status(code:number){this.statusCode=code;return this;},json(value:any){this.body=value;return this;}};}
beforeEach(()=>jest.clearAllMocks());
describe('Authentication boundary without network',()=>{
 test('missing token remains 401 without querying Auth',async()=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const res=response(),next=jest.fn();await protect({headers:{}} as any,res as any,next);expect(res.statusCode).toBe(401);expect(db.auth.getUser).not.toHaveBeenCalled();expect(next).not.toHaveBeenCalled();});
 test('invalid token remains 401',async()=>{const db=mockSupabase();db.auth.getUser.mockResolvedValue({data:{user:null as any},error:{message:'Invalid fixture token'} as any});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const res=response(),next=jest.fn();await protect({headers:{authorization:'Bearer fixture-token'}} as any,res as any,next);expect(res.statusCode).toBe(401);expect(next).not.toHaveBeenCalled();});
 test('valid Auth identity without profile remains 401',async()=>{const db=mockSupabase({profiles:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const res=response(),next=jest.fn();await protect({headers:{authorization:'Bearer fixture-token'}} as any,res as any,next);expect(res.statusCode).toBe(401);expect(res.body.message).toBe('Not authorized, user profile not found');});
 test('each request reloads the actual stored role',async()=>{const db=mockSupabase({profiles:[profile('caller',{role:'Head'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const first:any={headers:{authorization:'Bearer fixture-token'}},second:any={headers:{authorization:'Bearer fixture-token'}};const next=jest.fn();await protect(first,response() as any,next);db.tables.profiles[0].role='Member';await protect(second,response() as any,next);expect(first.user.role).toBe('Head');expect(second.user.role).toBe('Member');expect(next).toHaveBeenCalledTimes(2);});
});
describe('Existing route role gates',()=>{
 test('ordinary non-HR Member is denied a leader route',()=>{const res=response(),next=jest.fn();authorize('HR','Head')({user:profile('caller',{role:'Member',department:'IT'})} as any,res as any,next);expect(res.statusCode).toBe(403);expect(next).not.toHaveBeenCalled();});
 test('stored super_admin remains allowed by the role gate',()=>{const next=jest.fn();authorize('HR')({user:profile('caller',{role:'super_admin',department:'IT'})} as any,response() as any,next);expect(next).toHaveBeenCalledTimes(1);});
 test('ordinary Member cannot recruit through HR-only gate',()=>{const res=response(),next=jest.fn();authorizeHROnly({user:profile('caller',{role:'Member',department:'IT'})} as any,res as any,next);expect(res.statusCode).toBe(403);});
 test('existing HR Coordinator gate remains allowed',()=>{const next=jest.fn();authorizeHROnly({user:profile('caller',{role:'Member',department:'HR',title:'HR Coordinator - IT'})} as any,response() as any,next);expect(next).toHaveBeenCalledTimes(1);});
});
