import { isInOrganizationalScope } from '../lib/organizationalScope';
import { profile } from './helpers/mockSupabase';

const cases: [string,Record<string,unknown>,Record<string,unknown>,boolean][]=[
  ['HR Head own HR',{role:'Head',department:'HR'},{department:'HR'},true],
  ['HR Head organizational PR read does not grant private access',{role:'Head',department:'HR'},{department:'PR'},false],
  ['Vice HR foreign scope remains private-denied',{role:'Vice Head',department:'HR',responsible_departments:['PR']},{department:'PR'},false],
  ['Head own IT',{role:'Head',department:'IT'},{department:'IT'},true],
  ['Head cannot use Mission responsibility as roster grant',{role:'Head',department:'IT',responsible_departments:['PR']},{department:'PR'},false],
  ['Retired Operation Director PR denied',{role:'Operation Director'},{department:'PR'},false],
  ['Retired Operation Director Marketing denied',{role:'Operation Director'},{department:'Marketing'},false],
  ['Retired Operation Director self denied',{role:'Operation Director'},{id:'actor',department:'PM'},false],
  ['Retired Creative Director Marketing denied',{role:'Creative Director'},{department:'Marketing'},false],
  ['Retired Creative Director PR denied',{role:'Creative Director'},{department:'PR'},false],
  ['Retired Creative Director self denied',{role:'Creative Director'},{id:'actor',department:'Marketing'},false],
  ['ambiguous legacy HR restricted to self-only scope (R7)',{role:'HR',email:'hr@example.test'},{department:'Marketing'},false],
  ['ambiguous legacy HR retains self scope (R7)',{role:'HR',email:'hr@example.test'},{id:'actor',department:'HR'},true],
  ['scoped HR matching email',{role:'HR',position:'Member',email:'hr-it@example.test'},{department:'IT'},true],
  ['scoped HR foreign email',{role:'HR',position:'Member',email:'hr-it@example.test'},{department:'PR'},false],
  ['scoped HR normalized Multi-Media',{role:'HR',position:'Member',email:'hr-multimedia@example.test'},{department:'Multi-Media'},true],
  ['Coordinator assigned IT',{role:'Member',position:'Member',title:'HR Coordinator - IT'},{department:'IT'},true],
  ['Coordinator PR forbidden',{role:'Member',position:'Member',title:'HR Coordinator - IT'},{department:'PR'},false],
  ['TL responsibility precedence retained',{role:'Member',position:'Team Leader',title:'HR Coordinator - IT',responsible_departments:['PR']},{department:'PR'},true],
  ['TL responsibility does not union title',{role:'Member',position:'Team Leader',title:'HR Coordinator - IT',responsible_departments:['PR']},{department:'IT'},false],
  ['Member self only',{role:'Member',department:'IT'},{id:'actor',department:'IT'},true],
  ['Member other denied',{role:'Member',department:'IT'},{department:'IT'},false],
  ['Board scope preserved',{role:'General President',department:'PM'},{department:'IT'},true],
  ['root scope preserved',{role:'super_admin',department:'IT'},{department:'HR',role:'Head'},true],
  ['root still partitioned',{role:'super_admin',department:'IT'},{department:'HR',is_test:true},false],
  ['non-root cannot use excluded root target',{role:'HR'},{department:'IT',role:'super_admin'},false],
];
test.each(cases)('%s',(_name,actor,target,expected)=>{
  expect(isInOrganizationalScope(profile('actor',actor) as any,profile('target',target) as any)).toBe(expected);
});
