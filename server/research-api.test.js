import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'sokan-research-'));const base='http://127.0.0.1:3105';let server,a,b,run,candidate;
const post=(path,payload,cookie)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-sokan-request':'1',...(cookie?{cookie}:{})},body:JSON.stringify(payload)});
const action=(type,payload,cookie=a)=>post('/api/action',{type,payload},cookie);
before(async()=>{server=spawn(process.execPath,['--import','./server/fixtures/research-fetch.mjs','server/index.js'],{env:{...process.env,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',EMAILABLE_API_KEY:'synthetic-never-real',TAVILY_API_KEY:'synthetic-never-real',HUNTER_API_KEY:'synthetic-never-real',GOOGLE_PLACES_API_KEY:'synthetic-never-real',VERCEL:'',APP_ORIGIN:'',COOKIE_SECURE:'false',SOKAN_MULTI_USER_ENABLED:'true',ALLOW_SIGNUP:'true',NODE_ENV:'production',ENABLE_DEMO:'false',DATA_DIR:dir,PORT:'3105'},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Server startup timeout')),10000);server.stdout.on('data',d=>{if(d.toString().includes('running')){clearTimeout(t);resolve()}});server.on('error',reject)});
 async function signup(name){const r=await post('/api/auth/register',{name,email:`${name}@agency.example`,password:'research-test-password-123'});assert.equal(r.status,201);return r.headers.get('set-cookie').split(';')[0];}a=await signup('research-a');b=await signup('research-b');});
after(async()=>{if(server&&server.exitCode===null)await new Promise(r=>{server.once('exit',r);server.kill()});rmSync(dir,{recursive:true,force:true});});
test('research endpoint requires authentication even when provider is configured',async()=>{assert.equal((await post('/api/research/run',{niche:'Florists',locations:['Dubai, UAE']})).status,401);});
test('key-free provider run saves unverified evidence and history in the requesting workspace',async()=>{const response=await post('/api/research/run',{niche:'Florists',locations:['Dubai, UAE','Toronto, Canada']},a);assert.equal(response.status,200);const state=await response.json();run=state.researchRuns[0];candidate=run.candidates[0];assert.equal(run.candidates.length,2);assert.equal(candidate.qualified,false);assert.equal(candidate.needsReview,true);assert.equal(candidate.email,'');assert.equal(state.leads.length,0);const other=await(await fetch(base+'/api/state',{headers:{cookie:b}})).json();assert.equal(other.researchRuns.length,0);});
test('research imports only server-owned candidates and preserves phone-only uncertainty',async()=>{assert.equal((await action('research-import',{runId:run.id,candidateId:candidate.id},b)).status,404);assert.equal((await action('research-import',{runId:run.id,candidateId:'fabricated'})).status,404);const response=await action('research-import',{runId:run.id,candidateId:candidate.id,score:999,email:'fabricated@example.com'});assert.equal(response.status,200);const state=await response.json();assert.equal(state.leads[0].score,0);assert.equal(state.leads[0].email,'');assert.equal(state.leads[0].phone,'+1 555 010 9876');assert.match(state.leads[0].websiteStatus,/unverified/);assert.equal((await action('draft',{leadId:state.leads[0].id,subject:'Must not send',body:'No verified email'})).status,400);assert.equal((await action('research-import',{runId:run.id,candidateId:candidate.id})).status,409);});
test('research validates batch size before provider use and enforces persisted daily limits',async()=>{assert.equal((await post('/api/research/run',{niche:'Florists',locations:['a','b','c','d']},a)).status,400);for(let i=0;i<4;i++)assert.equal((await post('/api/research/run',{niche:'Florists',locations:['London, UK']},a)).status,200);const response=await post('/api/research/run',{niche:'Florists',locations:['London, UK']},a);assert.equal(response.status,429);assert.match((await response.json()).error,/Daily workspace/);});

test('integration setup is authenticated, redacted and never promises a verified connection',async()=>{
 assert.equal((await fetch(base+'/api/integrations')).status,401);
 const r=await fetch(base+'/api/integrations',{headers:{cookie:a}});assert.equal(r.status,200);
 const data=await r.json();assert.equal(data.liveSending,false);assert.ok(!JSON.stringify(data).includes('synthetic-never-real'));
 assert.equal(data.integrations.length,8);assert.equal(data.integrations.find(i=>i.id==='nylas').linkedMailboxes,0);assert.ok(!data.integrations.some(i=>i.id==='hunter'));
});
test('email verification uses tenant-owned sourced emails, requires charge approval and enforces persisted limits',async()=>{
 assert.equal((await post('/api/integrations/hunter/verify',{approveProviderCharge:true})).status,401);
 assert.equal((await post('/api/integrations/hunter/verify',{leadId:'missing'},a)).status,400);
 const intake=await action('lead-add',{name:'Email Test',city:'London',country:'UK',category:'Florist',email:'hello@email-test.example',sourceUrl:'https://example.com/contact',reason:'Synthetic public contact fixture',websiteStatus:'Unknown',publicContactConfirmed:true});
 assert.equal(intake.status,200);const lead=(await intake.json()).leads[0];
 const payload={leadId:lead.id,approveProviderCharge:true};
 assert.equal((await post('/api/integrations/hunter/verify',payload,b)).status,404);
 for(let i=0;i<10;i++){const r=await post('/api/integrations/hunter/verify',payload,a);assert.equal(r.status,200);const data=await r.json();assert.equal(data.verification.status,'valid');assert.equal(data.state.leads.find(l=>l.id===lead.id).emailVerification.status,'valid');}
 assert.equal((await post('/api/integrations/hunter/verify',payload,a)).status,429);
 const other=await(await fetch(base+'/api/state',{headers:{cookie:b}})).json();assert.equal(other.leads.length,0);
});

test('Tavily checks only owned leads, requires approval, stays transient and caps requests',async()=>{
 const payload={leadId:candidate.id,approveProviderCharge:true};
 assert.equal((await post('/api/integrations/tavily/search',payload)).status,401);
 assert.equal((await post('/api/integrations/tavily/search',{},a)).status,400);
 const state=await(await fetch(base+'/api/state',{headers:{cookie:a}})).json();const lead=state.leads[0];
 assert.equal((await post('/api/integrations/tavily/search',{...payload,leadId:lead.id},b)).status,404);
 for(let i=0;i<5;i++){const r=await post('/api/integrations/tavily/search',{...payload,leadId:lead.id,query:'client-injected-query'},a);assert.equal(r.status,200);const data=await r.json();assert.equal(data.provider,'Tavily');assert.equal(data.transient,true);assert.equal(data.results.length,1);}
 assert.equal((await post('/api/integrations/tavily/search',{...payload,leadId:lead.id},a)).status,429);
 const saved=await(await fetch(base+'/api/state',{headers:{cookie:a}})).text();assert.ok(!saved.includes('Synthetic website evidence'));assert.ok(!saved.includes('business.com'));
});
test('Emailable verifies sourced email and shares the verifier safety budget',async()=>{
 const intake=await action('lead-add',{name:'Emailable Test',city:'London',country:'UK',category:'Florist',email:'hello@emailable-test.example',sourceUrl:'https://example.com/contact',reason:'Synthetic public contact fixture',websiteStatus:'Unknown',publicContactConfirmed:true},b);
 assert.equal(intake.status,200);const lead=(await intake.json()).leads[0];
 assert.equal((await post('/api/integrations/emailable/verify',{leadId:lead.id},b)).status,400);
 assert.equal((await post('/api/integrations/emailable/verify',{leadId:lead.id,approveProviderCharge:true},a)).status,404);
 const r=await post('/api/integrations/emailable/verify',{leadId:lead.id,approveProviderCharge:true},b);assert.equal(r.status,200);const data=await r.json();assert.equal(data.verification.provider,'Emailable');assert.equal(data.verification.deliverable,true);assert.equal(data.state.leads[0].emailVerification.simulated,false);
 const state=await(await fetch(base+'/api/state',{headers:{cookie:a}})).json();assert.equal((await post('/api/integrations/emailable/verify',{leadId:state.leads[0].id,approveProviderCharge:true},a)).status,429);
});
