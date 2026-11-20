 // Task-specific control is loopback-only and requires a random private token.
 const controlToken=crypto.randomBytes(32).toString('hex');
 const recoveryRoot=path.join(root,'operations/stability-recovery/2026-11-19');
 const context={actors,identity,admin,anon,api,sql:sqlLocal,must,check,evidence,persist,passwordFor,oldFetch,url,transport,faults,root};
 const snapshot=()=>fs.writeFileSync(path.join(__dirname,'fixture-private.json'),JSON.stringify({
   control:'http://127.0.0.1:44146',controlToken,url,anonKey:jwt('anon'),api:'http://127.0.0.1:44145/api',frontend:'http://127.0.0.1:44144',
   actors:Object.fromEntries(Object.entries(actors).map(([key,a])=>[key,{id:a.id,email:a.email,role:a.role,department:a.department,password:passwordFor(a.email),token:a.token}]))
 },null,2));
 let busy=false;
 await listen(http.createServer(async(request,response)=>{
   response.setHeader('Content-Type','application/json');
   if(request.headers['x-fixture-control']!==controlToken||request.headers.origin){response.writeHead(403);return response.end('{"error":"CONTROL_DENIED"}');}
   try{
     if(request.url==='/health'){response.writeHead(200);return response.end(JSON.stringify({status:busy?'BUSY':'READY',localOnly:true}));}
     if(request.method!=='POST'){response.writeHead(405);return response.end('{}');}
     if(request.url==='/reload'){
       if(busy){response.writeHead(409);return response.end('{}');}
       for(const file of Object.keys(require.cache))if(file.startsWith(path.join(root,'server/dist')+path.sep))delete require.cache[file];
       app=require(path.join(root,'server/dist/src/index.js')).default;response.writeHead(200);return response.end('{"reloaded":true}');
     }
     if(request.url==='/frontend'){
       if(!children.some(child=>!child.killed)){
         const fd=fs.openSync(path.join(__dirname,'browser-dev.log'),'w');
         const next=cp.spawn(process.execPath,[path.join(root,'client/node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','44144'],{cwd:path.join(root,'client'),windowsHide:true,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:jwt('anon'),NEXT_PUBLIC_API_URL:'http://127.0.0.1:44145/api',NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore',fd,fd]});children.push(next);
       }
       response.writeHead(200);return response.end('{"started":true}');
     }
     const match=request.url.match(/^\/run\/(recruitment|counters|errors|regression)$/);
     if(!match){response.writeHead(404);return response.end('{}');}
     if(busy){response.writeHead(409);return response.end('{}');}
     busy=true;stage='recovery-'+match[1];
     const file=path.join(recoveryRoot,'real-'+match[1]+'.cjs');delete require.cache[require.resolve(file)];
     const result=await require(file)(context);snapshot();response.writeHead(200);response.end(JSON.stringify(result));
   }catch(error){response.writeHead(500);response.end(JSON.stringify({error:error.message,code:error.safeCode||error.code}));}
   finally{busy=false;}
 }),44146);
 snapshot();out.status='READY_FOR_RECOVERY';save();originalConsole.log(JSON.stringify({status:'READY_FOR_RECOVERY',localOnly:true,productionConnections:0}));
 const stopFile=path.join(__dirname,'runtime.stop');if(fs.existsSync(stopFile))throw Error('STALE_TASK_STOP_FILE');
 while(!fs.existsSync(stopFile))await new Promise(resolve=>setTimeout(resolve,500));
 await cleanup();
})().catch(async error=>{out.status='BLOCKED';out.failedStage=stage;out.safeCode=error.safeCode||error.code||error.name;out.safeLabel=error.message;save();originalConsole.log(JSON.stringify({status:'HARNESS_STOP',stage,safeCode:out.safeCode}));await cleanup();process.exitCode=1;});
