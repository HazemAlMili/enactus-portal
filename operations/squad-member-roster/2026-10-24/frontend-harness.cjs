'use strict';
// Executes actual TSX handlers with mocked React/UI/Auth/API dependencies.
// This is focused unit coverage, not browser or hosted-session verification.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),root=path.resolve(__dirname,'../../..'),req=createRequire(path.join(root,'client/package.json')),ts=req('typescript');
const results=[];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function load(file,options={}){
 let index=0;const states=options.states||[],values={},effects=[];
 const react={useRef:current=>({current}),useState(initial){const i=index++,value=i<states.length?states[i]:typeof initial==='function'?initial():initial;return[value,next=>{values[i]=typeof next==='function'?next(value):next;}];},useEffect(fn){effects.push(fn);},useMemo:fn=>fn(),useCallback:fn=>fn,memo:fn=>fn};
 const widgets=new Proxy({},{get:(_t,k)=>String(k)});
 const jsx=(type,props,key)=>({type,props:props||{},key});
 const api=options.api||{get:async()=>({data:[]}),put:async()=>({data:{}})};
 const imports={'@/lib/apiError':{apiError:error=>error},'next/image':{__esModule:true,default:'Image'},react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'next/navigation':{useRouter:()=>({push:options.push||(()=>{})})},'@/lib/api':{__esModule:true,default:api},'@/components/ui/notification':{useNotification:()=>({showNotification(){}})},'@/hooks/useTaskNotifications':{useTaskNotifications:()=>({refreshNotifications(){}})},'@/lib/timeUtils':{formatMinutesToPseudoDecimal:v=>String(v)},'@/lib/utils':{cn:()=>''},'framer-motion':{motion:widgets},...(options.imports||{})};
 const module={exports:{}};
 const context={module,exports:module.exports,require(name){if(imports[name])return imports[name];if(['@/lib/hrIdentity','@/lib/departments','./departments'].includes(name)){const dependency={exports:{}};const filename=name.endsWith('hrIdentity')?'hrIdentity.ts':'departments.ts';const source=fs.readFileSync(path.join(root,'client/lib',filename),'utf8');const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;vm.runInNewContext(compiled,{module:dependency,exports:dependency.exports,require:context.require});return dependency.exports;}if(name.startsWith('@/components/')||name==='lucide-react')return widgets;throw new Error('Unmocked dependency: '+name);},console:{log(){},error(){},warn(){}},process:{env:{}},Date,URL,URLSearchParams,window:options.window,crypto:require('node:crypto').webcrypto,setTimeout:options.setTimeout||setTimeout,clearTimeout,localStorage:options.localStorage||{getItem:()=>null,setItem(){},removeItem(){}},sessionStorage:options.storage||{getItem:()=>null,setItem(){}}};
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(compiled+(options.extra||''),context,{filename:file});
 return{exports:module.exports,values,effects};
}
function nodes(tree){if(!tree||typeof tree!=='object')return[];if(Array.isArray(tree))return tree.flatMap(nodes);return[tree,...nodes(tree.props?.children)];}
function textContent(tree){if(typeof tree==='string')return tree;if(Array.isArray(tree))return tree.map(textContent).join('');return tree&&typeof tree==='object'?textContent(tree.props?.children):'';}

module.exports={load,nodes,textContent};
