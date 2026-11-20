'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {load,nodes,textContent}=require('../../squad-member-roster/2026-10-24/frontend-harness.cjs');
const tests=[];const expected=['IT','HR','PM','PR-FR','Organization','Marketing','Multi-Media','Presentation'];
const observer={id:'fixture-observer',role:'super_admin',department:'IT'},vp={id:'fixture-vp',role:'Vice President'};
function test(name,fn){try{fn();tests.push({name,pass:true});}catch(error){tests.push({name,pass:false,reason:error.message});}}
function choices(tree){return nodes(tree).filter(n=>n.type==='SelectItem').map(n=>n.props.value);}
function currentOnly(values){assert.ok(values.includes('PR-FR'));for(const retired of ['PR','FR','Logistics','UI/UX'])assert.equal(values.includes(retired),false);}
test('Squad board filters contain every current department and no retired selection',()=>{const tree=load('client/app/dashboard/users/page.tsx',{states:[[],false,null,vp]}).exports.default();const values=choices(tree);currentOnly(values);for(const department of expected)assert.ok(values.includes(department));});
test('legacy PR and FR members both appear under the PR-FR Squad filter and canonical labels',()=>{const members=['PR','FR'].map((department,i)=>({id:'member-'+i,name:'Synthetic member '+i,role:'Member',department,hoursApproved:0}));const tree=load('client/app/dashboard/users/page.tsx',{states:[members,false,null,vp,'','PR-FR']}).exports.default();for(const member of members){const row=nodes(tree).find(n=>n.type==='TableRow'&&n.key===member.id);assert.ok(row);assert.ok(textContent(row).includes('PR-FR'));}});
test('ordinary HR recruiter receives only current recruitment departments',()=>{const actor={id:'fixture-hr',role:'HR',department:'HR'},tree=load('client/app/dashboard/users/page.tsx',{states:[[],false,null,actor]}).exports.default();const values=choices(tree);currentOnly(values);});
test('IT Mission deployment removes UI/UX while retaining Frontend',()=>{const actor={id:'fixture-head',role:'Head',department:'IT'},tree=load('client/app/dashboard/tasks/page.tsx',{states:[[],actor,false]}).exports.default();const values=nodes(tree).filter(n=>n.type==='option').map(n=>n.props.value);assert.ok(values.includes('Frontend'));assert.equal(values.includes('UI/UX'),false);});
test('IT Squad team filter removes UI/UX while retaining Frontend',()=>{const actor={id:'fixture-head',role:'Head',department:'IT'},tree=load('client/app/dashboard/users/page.tsx',{states:[[],false,null,actor,'','IT']}).exports.default();const values=choices(tree);assert.ok(values.includes('Frontend'));assert.equal(values.includes('UI/UX'),false);});
test('Guild selector contains PR-FR GUILD without old guild choices',()=>{const tree=load('client/app/dashboard/departments/page.tsx',{states:[[],[],'members','All',observer,false]}).exports.default();currentOnly(choices(tree));assert.ok(textContent(tree).includes('PR-FR GUILD'));assert.equal(textContent(tree).includes('LOG GUILD'),false);});
test('Hours board filters use only current departments',()=>{const tree=load('client/app/dashboard/hours/page.tsx',{states:[[],'','',vp]}).exports.default();currentOnly(choices(tree));});
for(const page of ['users','hours','departments'])test('Operation Director '+page+' department choices are PR-FR/PM only',()=>{
 const actor={id:'fixture-director',role:'Operation Director',department:null};
 const states=page==='users'?[[],false,null,actor]:page==='hours'?[[],'','',actor]:[[],[],'members','All',actor,false];
 const tree=load('client/app/dashboard/'+page+'/page.tsx',{states}).exports.default();const values=choices(tree).filter(v=>v!=='ALL'&&v!=='All');assert.deepEqual(values.sort(),['PM','PR-FR']);
});
const out={type:'Actual TSX render with mocked React/API;not browser E2E',passed:tests.filter(t=>t.pass).length,failed:tests.filter(t=>!t.pass).length,tests};fs.mkdirSync(path.join(__dirname,'phase-3'),{recursive:true});fs.writeFileSync(path.join(__dirname,'phase-3/frontend-departments.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out));if(out.failed)process.exitCode=1;
