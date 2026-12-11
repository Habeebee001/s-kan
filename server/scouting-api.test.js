import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'sokan-research-'));const base='http://127.0.0.1:3108';let server,a,b,run,candidate;
const post=(path,payload,cookie)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-sokan-request':'1',...(cookie?{cookie}:{})},body:JSON.stringify(payload)});
const action=(type,payload,cookie=a)=>post('/api/action',{type,payload},cookie);
before(async()=>{server=spawn(process.execPath,['--import','./server/fixtures/research-fetch.mjs','server/index.js'],{env:{...process.env,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',SOKAN_SCOUTING_PROVIDER:'tavily',OPEN_DISCOVERY_ENABLED:'false',FIRECRAWL_API_KEY:'synthetic-never-real',GROQ_API_KEY:'synthetic-never-real',EMAILABLE_API_KEY:'synthetic-never-real',TAVILY_API_KEY:'synthetic-never-real',HUNTER_API_KEY:'synthetic-never-real',GOOGLE_PLACES_API_KEY:'synthetic-never-real',VERCEL:'',APP_ORIGIN:'',COOKIE_SECURE:'false',SOKAN_MULTI_USER_ENABLED:'true',ALLOW_SIGNUP:'true',NODE_ENV:'production',ENABLE_DEMO:'false',DATA_DIR:dir,PORT:'3108'},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Server startup timeout')),10000);server.stdout.on('data',d=>{if(d.toString().includes('running')){clearTimeout(t);resolve()}});server.on('error',reject)});
 async function signup(name){const r=await post('/api/auth/register',{name,email:`${name}@agency.example`,password:'research-test-password-123'});assert.equal(r.status,201);return r.headers.get('set-cookie').split(';')[0];}a=await signup('research-a');b=await signup('research-b');});
after(async()=>{if(server&&server.exitCode===null)await new Promise(r=>{server.once('exit',r);server.kill()});rmSync(dir,{recursive:true,force:true});});
test('Tavily manual scouting requires charge approval, isolates sources, and cannot import a search hit as a lead',async()=>{
 const brief={niche:'Restaurant',locations:['Teignbridge, United Kingdom']};
 const status=await(await fetch(base+'/api/research/status',{headers:{cookie:a}})).json();assert.equal(status.provider,'Tavily');assert.equal(status.requiresCreditApproval,true);
 assert.equal((await post('/api/research/run',brief,a)).status,400);
 const response=await post('/api/research/run',{...brief,approveProviderCharge:true},a);assert.equal(response.status,200);const state=await response.json();const run=state.researchRuns[0];assert.equal(run.provider,'Tavily');assert.equal(run.candidates[0].qualified,false);assert.equal(state.leads.length,0);
 assert.equal((await action('research-import',{runId:run.id,candidateId:run.candidates[0].id})).status,409);
 const other=await(await fetch(base+'/api/state',{headers:{cookie:b}})).json();assert.equal(other.researchRuns.length,0);
});

test('source assessment is approved, scoped, durable, quote-grounded and imported only after review',async()=>{
 const state=await(await fetch(base+'/api/state',{headers:{cookie:a}})).json();const run=state.researchRuns[0];const candidate=run.candidates[0];
 const body={runId:run.id,candidateId:candidate.id,approveProviderCharge:true,permissionConfirmed:true,url:'https://attacker.com/ignored'};
 assert.equal((await post('/api/research/assess',body)).status,401);
 assert.equal((await post('/api/research/assess',{...body,permissionConfirmed:false},a)).status,400);
 assert.equal((await post('/api/research/assess',body,b)).status,404);
 const response=await post('/api/research/assess',body,a);assert.equal(response.status,200);const assessed=await response.json();assert.equal(assessed.leads.length,0);const assessment=assessed.researchRuns[0].candidates[0].assessment;assert.equal(assessment.businesses[0].name.value,'Rose Cafe');assert.equal(assessment.sourceUrl,candidate.sourceUrl);assert.equal(assessment.businesses[0].qualified,false);
 assert.equal((await post('/api/research/assess',body,a)).status,409);
 assert.equal((await action('research-import',{runId:run.id,candidateId:candidate.id,proposalIndex:0})).status,400);
 const payload={runId:run.id,candidateId:candidate.id,proposalIndex:0,identityReviewed:true,locationReviewed:true,publicContactConfirmed:true,email:'invented@attacker.com',score:999};
 const imported=await action('research-import',payload);assert.equal(imported.status,200);const lead=(await imported.json()).leads[0];assert.equal(lead.email,'hello@rose.co.uk');assert.equal(lead.status,'New');assert.equal(lead.score,0);assert.equal(lead.websiteStatus,'Has website');assert.equal(lead.qualified,false);assert.ok(lead.evidence.name.quote);
 assert.equal((await action('research-import',payload)).status,409);
});

test('assessment budget requires login and ignores client-supplied workspace selectors',async()=>{
 assert.equal((await fetch(base+'/api/research/budget')).status,401);
 const own=await fetch(base+'/api/research/budget?workspaceId=another',{headers:{cookie:a}});assert.equal(own.status,200);assert.match(own.headers.get('cache-control'),/no-store/);
 const budget=await own.json();assert.equal(budget.operations.length,2);assert.equal(typeof budget.blocked,'boolean');assert.ok(Number.isFinite(Date.parse(budget.nextResetAt)));assert.equal(JSON.stringify(budget).includes('workspace_id'),false);
 const other=await(await fetch(base+'/api/research/budget',{headers:{cookie:b}})).json();assert.deepEqual(other.operations.map(o=>o.used),[0,0]);
});
