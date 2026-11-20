'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {load,nodes,textContent}=require('../../squad-member-roster/2026-10-24/frontend-harness.cjs');
const tests=[];
function check(name,fn){try{fn();tests.push({name,pass:true});}catch(error){tests.push({name,pass:false,reason:error.message});}}
const root={id:'fixture-root',role:'super_admin',department:'IT'},head={id:'fixture-head',role:'Head',department:'IT'};
const member={id:'fixture-member',name:'Synthetic member',role:'Member',department:'IT',position:'Member',hoursApproved:0};
for(const department of ['IT','HR'])check('Observer '+department+' has no recruitment or row mutation tools',()=>{
  const m=load('client/app/dashboard/users/page.tsx',{states:[[member],false,null,{...root,department}]});const tree=m.exports.default();
  assert.equal(textContent(tree).includes('RECRUIT PLAYER'),false);
  const row=nodes(tree).find(n=>n.type==='TableRow'&&n.key===member.id);assert.ok(row);
  assert.equal(nodes(row).filter(n=>n.type==='Button').length,0);
});
check('Observer sees Mission board without mission creation form',()=>{
  const tree=load('client/app/dashboard/tasks/page.tsx',{states:[[],root,false]}).exports.default();
  assert.equal(textContent(tree).includes('DEPLOY NEW MISSION'),false);
});
check('IT Head retains mission creation form',()=>{
  const tree=load('client/app/dashboard/tasks/page.tsx',{states:[[],head,false]}).exports.default();
  assert.equal(textContent(tree).includes('DEPLOY NEW MISSION'),true);
});
check('Observer Mission detail has no review, reward edit or delete actions',()=>{
  const m=load('client/app/dashboard/tasks/page.tsx',{extra:'\nmodule.exports.TestTaskItem=TaskItem;'});
  const task={id:'fixture-mission',title:'Synthetic Mission',description:'Synthetic description',department:'IT',status:'Submitted',taskHours:1,assignedBy:{id:root.id,name:'Former issuer'},assignedTo:{id:member.id,name:member.name},resourcesLink:[],submissionLink:[],createdAt:new Date().toISOString()};
  const tree=m.exports.TestTaskItem({task,user:root,canCreate:false,canManage:false,isHeadView:true,isStrictMember:false,getStatusColor:()=>'',updateStatus(){},handleEditTask(){},handleDeleteTask(){}});
  const buttons=nodes(tree).filter(n=>n.type==='Button'||n.type==='button').map(textContent);
  assert.equal(buttons.some(t=>/APPROVE|REJECT|REOPEN|DELETE|EDIT|CONFIRM|COMPLETE/.test(t)),false);
});
check('Observer Hours has no grant or self-log form',()=>{
  const tree=load('client/app/dashboard/hours/page.tsx',{states:[[],'','',root]}).exports.default();
  assert.equal(nodes(tree).some(n=>n.type==='form'),false);
});
check('Observer Departments has no edit/delete tools',()=>{
  const tree=load('client/app/dashboard/departments/page.tsx',{states:[[member],[],'missions','All',root,false]}).exports.default();
  assert.equal(nodes(tree).filter(n=>n.type==='Button').some(n=>/EDIT|DELETE/.test(textContent(n))),false);
});
check('Observer profile keeps password security link but hides avatar mutations',()=>{
  const actor={...root,name:'Synthetic observer',email:'fixture@enactus.com',level:1,tasksCompleted:0,hoursApproved:0};
  const tree=load('client/app/dashboard/profile/page.tsx',{states:[actor,false,null,false,false,null,false]}).exports.default();
  assert.equal(nodes(tree).some(n=>n.props?.title==='Change avatar'||n.props?.title==='Delete avatar'),false);
  assert.ok(textContent(tree).includes('PASSWORD'));
});
const out={type:'Actual TSX with mocked React/API;not browser E2E',passed:tests.filter(t=>t.pass).length,failed:tests.filter(t=>!t.pass).length,tests};
fs.mkdirSync(path.join(__dirname,'phase-1'),{recursive:true});fs.writeFileSync(path.join(__dirname,'phase-1/frontend-observer.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out));if(out.failed)process.exitCode=1;
