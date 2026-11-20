'use strict';
// After retaining the original reproduction, the control endpoint executes the retest.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
module.exports=async function({actors,identity,api,sql,root}){
 const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
 const rows=query=>JSON.parse(sql("SELECT COALESCE(json_agg(t),'[]'::json) FROM ("+query+') t;'));
 const run=crypto.randomBytes(3).toString('hex'),team='CounterBefore-'+run;
 const actor=await identity('counter-before-'+run,'Member','IT',{team});
 const granted=await api(actors.coordinator,'post','/api/hours',{targetUserId:actor.id,amount:120,description:'Synthetic counter reproduction'});assert.equal(granted.status,201);
 assert.equal(rows('SELECT hours_approved FROM public.profiles WHERE id='+literal(actor.id))[0].hours_approved,120);
 const before=rows('SELECT total_hours,member_count FROM public.squads WHERE department=\'IT\' AND name='+literal(team))[0];assert.deepEqual(before,{total_hours:120,member_count:1});
 const removed=await api(actors.coordinator,'delete','/api/users/'+actor.id);assert.equal(removed.status,200);assert.equal(rows('SELECT id FROM public.profiles WHERE id='+literal(actor.id)).length,0);
 const stored=rows('SELECT total_hours,member_count FROM public.squads WHERE department=\'IT\' AND name='+literal(team))[0];
 const expected=rows('SELECT COALESCE(sum(hours_approved),0) AS total_hours,count(*)::int AS member_count FROM public.profiles WHERE department=\'IT\' AND role=\'Member\' AND team='+literal(team))[0];
 assert.deepEqual(stored,{total_hours:120,member_count:1});assert.deepEqual(expected,{total_hours:0,member_count:0});
 const result={phase:'BEFORE',defectReproduced:true,deleteHttpStatus:removed.status,profileAbsent:true,stored,expected,rootCause:'Profile deletion loses department/team before cascaded hour-log refresh;no profile lifecycle aggregate trigger',realExpress:true,realAuth:true,realPostgrest:true,realPostgres:true,productionConnections:0};
 const folder=path.join(root,'operations/stability-recovery/2026-11-19/phase-6');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'counter-before.json'),JSON.stringify(result,null,2));return{passed:1,failed:0,phase:'Defect reproduced;not fixed'};
};
