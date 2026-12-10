import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const base='http://127.0.0.1:3102';let server,a,b,leadA,leadB;
const post=(path,body,cookie)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-sokan-request':'1',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
const action=(cookie,type,payload)=>post('/api/action',{type,payload},cookie);
const state=async cookie=>(await fetch(base+'/api/state',{headers:{cookie}})).json();
const research={name:'Postgres Florist',category:'Florist',city:'Dubai',country:'UAE',email:'pg@florist.example',sourceUrl:'https://example.com/florist',websiteStatus:'Unknown',reason:'Synthetic PostgreSQL test fixture.',publicContactConfirmed:true};
before(async()=>{
 const env={...process.env,TAVILY_API_KEY:'',EMAILABLE_API_KEY:'',HUNTER_API_KEY:'',GOOGLE_PLACES_API_KEY:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',DATABASE_URL:process.env.SOKAN_TEST_POSTGRES_URL||'',POSTGRES_URL:'',VERCEL:'',COOKIE_SECURE:'false',SOKAN_MULTI_USER_ENABLED:'true',ALLOW_SIGNUP:'true',APP_ORIGIN:'',NODE_ENV:'production',ENABLE_DEMO:'false',SOKAN_TEST_PGLITE:process.env.SOKAN_TEST_POSTGRES_URL?'false':'true',PORT:'3102'};
 server=spawn(process.execPath,['server/index.js'],{env,stdio:['ignore','pipe','pipe']});let stderr='';server.stderr.on('data',d=>stderr+=d);
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('PostgreSQL test startup timed out: '+stderr)),30000);server.stdout.on('data',d=>{if(d.toString().includes('running')){clearTimeout(timer);resolve()}});server.on('error',reject);server.on('exit',code=>{clearTimeout(timer);reject(Error(`Server exited ${code}: ${stderr}`))});});
});
after(async()=>{if(server&&server.exitCode===null)await new Promise(resolve=>{server.once('exit',resolve);server.kill()});});
test('PostgreSQL engine initializes the actual application schema',async()=>{const r=await fetch(base+'/api/health');assert.equal(r.status,200);const data=await r.json();assert.equal(data.database,'postgres');assert.equal(data.liveSending,false);assert.equal((await fetch(base+'/api/state')).status,401);});
test('PostgreSQL signup, BIGINT session expiry and tenant-scoped settings work',async()=>{
 async function signup(email,name){const r=await post('/api/auth/register',{email,name,password:'postgres-synthetic-password'});assert.equal(r.status,201,await r.text());return r.headers.get('set-cookie').split(';')[0];}
 a=await signup('pg-a@agency.example','PG A');b=await signup('pg-b@agency.example','PG B');
 assert.equal((await state(a)).user.email,'pg-a@agency.example');assert.equal((await state(b)).leads.length,0);
 await action(a,'settings',{name:'Postgres workspace',dailyLimit:9});assert.equal((await state(a)).settings.name,'Postgres workspace');assert.equal((await state(b)).settings.name,"PG B's workspace");
});
test('PostgreSQL transactions roll back failed writes and retain parallel workspace edits',async()=>{
 const ra=await action(a,'lead-add',research);assert.equal(ra.status,200);leadA=(await ra.json()).leads[0];
 assert.equal((await action(b,'lead-status',{id:leadA.id,status:'Contacted'})).status,404);
 assert.equal((await action(a,'lead-add',research)).status,409);assert.equal((await state(a)).leads.length,1);
 const results=await Promise.all([action(a,'settings',{name:'Parallel edits',dailyLimit:12}),action(a,'job',{name:'PG Scout',niche:'Florists',location:'Dubai',time:'09:00',frequency:'Daily',timezone:'Asia/Dubai'})]);
 assert.ok(results.every(r=>r.status===200));const s=await state(a);assert.equal(s.settings.name,'Parallel edits');assert.equal(s.jobs.length,1);
});
test('PostgreSQL claim checks serialize simultaneous competing requests',async()=>{
 const rb=await action(b,'lead-add',research);assert.equal(rb.status,200);leadB=(await rb.json()).leads[0];
 const results=await Promise.all([action(a,'claim',{id:leadA.id}),action(b,'claim',{id:leadB.id})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const states=await Promise.all([state(a),state(b)]);assert.deepEqual(states.map(s=>s.leads[0].availability).sort(),['Claimed by you','Unavailable']);
 const loser=states[0].leads[0].availability==='Unavailable'?{cookie:a,lead:leadA}:{cookie:b,lead:leadB};
 assert.equal((await action(loser.cookie,'draft',{leadId:loser.lead.id,subject:'Blocked',body:'Blocked'})).status,409);
});
test('PostgreSQL global suppression remains authoritative across workspaces',async()=>{
 assert.equal((await action(a,'lead-status',{id:leadA.id,status:'Do not contact'})).status,200);
 assert.equal((await state(b)).leads[0].availability,'Suppressed');assert.equal((await action(b,'claim',{id:leadB.id})).status,409);
 await post('/api/auth/logout',{},a);assert.equal((await fetch(base+'/api/state',{headers:{cookie:a}})).status,401);
});
test('serverless entry fails closed without a persistent database',async()=>{
 const saved=Object.fromEntries(['DATABASE_URL','POSTGRES_URL','TURSO_DATABASE_URL','TURSO_AUTH_TOKEN'].map(k=>[k,process.env[k]]));for(const key of Object.keys(saved))delete process.env[key];
 try{const {default:handler}=await import('../api/index.js');let status,body;const response={setHeader(){},status(s){status=s;return this},json(b){body=b;return this}};await handler({},response);assert.equal(status,503);assert.equal(body.code,'DATABASE_NOT_CONFIGURED');}finally{for(const [key,value]of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
