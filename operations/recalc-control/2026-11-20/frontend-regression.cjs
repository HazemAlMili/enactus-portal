'use strict';
// Actual HoursPage TSX with mocked React/API;not browser E2E.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const{load,nodes,textContent}=require('../../squad-member-roster/2026-10-24/frontend-harness.cjs');
const results=[];
function render(actor,target='target-id',failure=false){
 const calls=[],notifications=[];
 const instance=load('client/app/dashboard/hours/page.tsx',{
  states:[[],'1.30','Unsubmitted grant',{id:'actor-id',...actor},'All',[],target,'Synthetic target',false,false,false],
  api:{get:async()=>({data:[]}),post:async(url,body)=>{calls.push({url,body});if(failure)throw Error('Synthetic local failure');return{data:{totalHours:90,totalPoints:15,tasksCompleted:1}};}},
  imports:{'@/components/ui/notification':{useNotification:()=>({showNotification:(message,type)=>notifications.push({message,type})})}}
 });
 const tree=instance.exports.default(),buttons=nodes(tree).filter(n=>n.type==='Button');
 return{buttons,calls,notifications,recalc:buttons.find(n=>textContent(n)==='RECALC TOTAL')};
}
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',reason:e.message});}}
async function main(){
 for(const role of ['HR','Head','Vice Head','General President','Vice President'])await test(role+' in HR retains the existing Recalc control',()=>assert.ok(render({role,department:'HR'}).recalc));
 for(const[description,actor]of[
  ['Coordinator',{role:'Member',department:'HR',title:'HR Coordinator - IT'}],
  ['HR Team Leader',{role:'Member',department:'HR',position:'Team Leader',responsibleDepartments:['IT']}],
  ['ordinary HR Member',{role:'Member',department:'HR'}],
  ['Head IT',{role:'Head',department:'IT'}],['Vice Head IT',{role:'Vice Head',department:'IT'}],
  ['observer General',{role:'super_admin',department:'General'}],['observer HR',{role:'super_admin',department:'HR'}],
  ['Operation Director',{role:'Operation Director',department:'HR'}],['Creative Director',{role:'Creative Director',department:'HR'}],
 ])await test(description+' has no Recalc control',()=>assert.equal(render(actor).recalc,undefined));
 for(const role of ['General President','Vice President'])await test(role+' outside HR keeps existing form visibility',()=>assert.equal(render({role,department:'PM'}).recalc,undefined));
 await test('Recalc is absent until an authorized actor selects a member',()=>assert.equal(render({role:'HR',department:'HR'},'').recalc,undefined));
 for(const actor of [{role:'Member',department:'HR',title:'HR Coordinator - IT'},{role:'Member',department:'HR',position:'Team Leader'}])await test((actor.title?'Coordinator':'Team Leader')+' keeps the existing Grant Rewards button',()=>assert.ok(render(actor).buttons.some(n=>textContent(n)==='GRANT REWARDS')));
 await test('Recalc is explicitly a non-submit button inside the hours form',()=>assert.equal(render({role:'HR',department:'HR'}).recalc.props.type,'button'));
 await test('Recalc handler requests only recalculation and preserves the target/API contract',async()=>{const m=render({role:'HR',department:'HR'});await m.recalc.props.onClick();assert.equal(m.calls.length,1);assert.equal(m.calls[0].url,'/hours/recalculate/sync');assert.equal(m.calls[0].body.userId,'target-id');assert.ok(m.notifications.some(n=>n.type==='success'));});
 await test('A failed recalculation shows the existing error without submitting a grant',async()=>{const m=render({role:'HR',department:'HR'},'target-id',true);await m.recalc.props.onClick();assert.equal(m.calls.length,1);assert.equal(m.calls[0].url,'/hours/recalculate/sync');assert.ok(m.notifications.some(n=>n.type==='error'));});
 const result={actualTsx:true,reactAndApiMocked:true,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,tests:results};
 fs.writeFileSync(path.join(__dirname,process.argv.includes('--before')?'frontend-before.json':'frontend-after.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(result.failed)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
