jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import request from 'supertest';
import app from '../index';
import vercelHandler from '../../api/index';
import fs from 'node:fs';
import path from 'node:path';

test('approved origin can preflight the recruitment retry header without expanding origins',async()=>{
 const r=await request(app).options('/api/users').set('Origin','http://localhost:3000')
  .set('Access-Control-Request-Method','POST').set('Access-Control-Request-Headers','authorization,content-type,x-recruitment-operation');
 expect(r.status).toBe(204);
 expect(r.headers['access-control-allow-origin']).toBe('http://localhost:3000');
 expect(r.headers['access-control-allow-headers'].toLowerCase()).toContain('x-recruitment-operation');
});
test('retry header never substitutes for authentication',async()=>{
 const r=await request(app).post('/api/users').set('Origin','http://localhost:3000').set('X-Recruitment-Operation','7ed7bd75-97d4-49e4-af69-72e90347ad83').send({});
 expect(r.status).toBe(401);
});
test('unapproved origin remains blocked',async()=>{
 const r=await request(app).options('/api/users').set('Origin','https://unapproved.example').set('Access-Control-Request-Method','POST');
 expect(r.status).not.toBe(204);expect(r.headers['access-control-allow-origin']).toBeUndefined();
});
test('Vercel wrapper preflight includes the same retry header',async()=>{
 const headers:Record<string,string>={};const res:any={setHeader:(k:string,v:string)=>{headers[k.toLowerCase()]=v;},status:jest.fn().mockReturnThis(),end:jest.fn()};
 await vercelHandler({method:'OPTIONS',headers:{origin:'http://localhost:3000'}} as any,res);
 expect(res.status).toHaveBeenCalledWith(204);
 expect(headers['access-control-allow-headers'].toLowerCase()).toContain('x-recruitment-operation');
 expect(headers['access-control-allow-origin']).toBe('http://localhost:3000');
});

test('Vercel gateway configuration also permits the already-approved retry header',()=>{
 const config=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../vercel.json'),'utf8'));
 const headers=config.headers.flatMap((rule:{headers:{key:string;value:string}[]})=>rule.headers);
 const allowed=headers.find((header:{key:string})=>header.key.toLowerCase()==='access-control-allow-headers');
 expect(allowed.value.toLowerCase().split(',').map((header:string)=>header.trim())).toContain('x-recruitment-operation');
 expect(headers.find((header:{key:string})=>header.key.toLowerCase()==='access-control-allow-origin').value).toBe('https://enactus-portal.vercel.app');
});
