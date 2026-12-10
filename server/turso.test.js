import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {databaseConfiguration} from './database-config.js';
import {createTursoDatabase} from './turso-database.js';
const dir=mkdtempSync(join(tmpdir(),'sokan-libsql-'));const processes=[];let a,b,leadA,leadB;
const base=port=>`http://127.0.0.1:${port}`;
const post=(port,path,body,cookie)=>fetch(base(port)+path,{method:'POST',headers:{'content-type':'application/json','x-sokan-request':'1',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
const action=(port,cookie,type,payload)=>post(port,'/api/action',{type,payload},cookie);
const state=async(port,cookie)=>(await fetch(base(port)+'/api/state',{headers:{cookie}})).json();
const business={name:'LibSQL Florist',category:'Florist',city:'Dubai',country:'UAE',email:'hello@libsql-florist.example',websiteStatus:'Unknown',sourceUrl:'https://example.com/florist',reason:'Fictional research record for isolated tests.',publicContactConfirmed:true};
async function start(port){
 const child=spawn(process.execPath,['server/index.js'],{env:{...process.env,TAVILY_API_KEY:'',EMAILABLE_API_KEY:'',HUNTER_API_KEY:'',GOOGLE_PLACES_API_KEY:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',DATABASE_URL:'',POSTGRES_URL:'',SOKAN_TEST_PGLITE:'false',VERCEL:'',COOKIE_SECURE:'false',SOKAN_MULTI_USER_ENABLED:'true',ALLOW_SIGNUP:'true',APP_ORIGIN:'',NODE_ENV:'production',ENABLE_DEMO:'false',SOKAN_TEST_LIBSQL_FILE:pathToFileURL(join(dir,'libsql.sqlite')).href,PORT:String(port)},stdio:['ignore','pipe','pipe']});processes.push(child);let stderr='';child.stderr.on('data',d=>{stderr+=d;console.error(`libSQL test server ${port}: ${d}`)});
 await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('libSQL server startup timed out: '+stderr)),15000);child.stdout.on('data',d=>{if(d.toString().includes('running')){clearTimeout(t);resolve()}});child.on('error',reject);child.on('exit',code=>{clearTimeout(t);reject(Error(`Server exited ${code}: ${stderr}`))});});return child;
}
async function stop(child){if(child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill()});}
before(async()=>{await start(3103);await start(3104);});
after(async()=>{await Promise.all(processes.map(stop));rmSync(dir,{recursive:true,force:true});});
test('Turso configuration requires secure URL and token and never falls back on partial setup',()=>{
 assert.equal(databaseConfiguration({TURSO_DATABASE_URL:'libsql://db.example'}).code,'TURSO_TOKEN_MISSING');
 assert.equal(databaseConfiguration({TURSO_AUTH_TOKEN:'test-only'}).code,'TURSO_URL_MISSING');
 for(const url of ['http://db.example','file:/tmp/test.db','libsql://[bad](http://bad)','libsql://db.example?tls=0','https://user:password@db.example'])assert.equal(databaseConfiguration({TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:'test-only'}).code,'TURSO_URL_INVALID');
 assert.equal(databaseConfiguration({TURSO_DATABASE_URL:'libsql://db.example',DATABASE_URL:'postgres://unused'}).configured,false);
 const configured=databaseConfiguration({TURSO_DATABASE_URL:'libsql://db.example',TURSO_AUTH_TOKEN:'test-only'});assert.deepEqual(configured,{provider:'turso',configured:true});assert.ok(!JSON.stringify(configured).includes('test-only'));
});
test('libSQL adapter runs full API on two independent application processes',async()=>{
 for(const port of [3103,3104]){const response=await fetch(base(port)+'/api/health');assert.equal(response.status,200);assert.equal((await response.json()).database,'turso');}
 const signup=async(port,email,name)=>{const response=await post(port,'/api/auth/register',{email,name,password:'libsql-synthetic-password-123'});assert.equal(response.status,201,await response.text());return response.headers.get('set-cookie').split(';')[0];};
 a=await signup(3103,'libsql-a@agency.example','LibSQL A');b=await signup(3104,'libsql-b@agency.example','LibSQL B');
 assert.equal((await state(3104,a)).user.email,'libsql-a@agency.example');assert.equal((await state(3103,b)).leads.length,0);
});
test('libSQL workspace reads/writes remain scoped across processes',async()=>{
 const result=await action(3103,a,'lead-add',business);assert.equal(result.status,200);leadA=(await result.json()).leads[0];
 assert.equal((await state(3104,b)).leads.length,0);assert.equal((await action(3104,b,'lead-status',{id:leadA.id,status:'Contacted'})).status,404);
 const added=await action(3104,b,'lead-add',business);assert.equal(added.status,200);leadB=(await added.json()).leads[0];
 assert.equal((await action(3103,a,'lead-add',business)).status,409);
});
test('libSQL writer transactions prevent double claims across independent server processes',async()=>{
 const responses=await Promise.all([action(3103,a,'claim',{id:leadA.id}),action(3104,b,'claim',{id:leadB.id})]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const states=await Promise.all([state(3103,a),state(3104,b)]);assert.deepEqual(states.map(s=>s.leads[0].availability).sort(),['Claimed by you','Unavailable']);
 const loser=states[0].leads[0].availability==='Unavailable'?{cookie:a,lead:leadA}:{cookie:b,lead:leadB};
 assert.equal((await action(3104,loser.cookie,'draft',{leadId:loser.lead.id,subject:'Blocked',body:'Blocked'})).status,409);
});
test('libSQL independent processes retain simultaneous settings and draft writes',async()=>{
 const current=await state(3103,a);const owner=current.leads[0].availability==='Claimed by you'?{cookie:a,lead:leadA}:{cookie:b,lead:leadB};
 const results=await Promise.all([action(3103,owner.cookie,'settings',{name:'Durable libSQL workspace',dailyLimit:10}),action(3104,owner.cookie,'draft',{leadId:owner.lead.id,subject:'Synthetic test draft',body:'Not for sending.'})]);assert.ok(results.every(r=>r.status===200));
 const result=await state(3104,owner.cookie);assert.equal(result.settings.name,'Durable libSQL workspace');assert.equal(result.drafts.length,1);
});
test('libSQL suppression propagates globally and cannot be undone by local stage changes',async()=>{
 assert.equal((await action(3103,a,'lead-status',{id:leadA.id,status:'Do not contact'})).status,200);
 assert.equal((await state(3104,b)).leads[0].availability,'Suppressed');await action(3104,b,'lead-status',{id:leadB.id,status:'New'});
 assert.equal((await action(3104,b,'claim',{id:leadB.id})).status,409);
});
test('libSQL sessions and records survive an application restart',async()=>{
 await stop(processes[0]);await start(3103);const saved=await state(3103,a);assert.equal(saved.user.email,'libsql-a@agency.example');assert.equal(saved.leads[0].id,leadA.id);assert.equal(saved.leads[0].availability,'Suppressed');
});
test('libSQL adapter acquires the lazy writer lock before the callback and never retries a commit',async()=>{
 let attempts=0,callbacks=0,commits=0,closed=0;
 const client={transaction:async mode=>{assert.equal(mode,'write');const number=++attempts;return {execute:async sql=>{assert.equal(sql,'SELECT 1 AS started');if(number===1)throw Object.assign(Error('busy'),{code:'SQLITE_BUSY'});},commit:async()=>{commits++;throw Error('Lost acknowledgment');},rollback:async()=>{},close:()=>closed++}},close(){}};
 const adapter=await createTursoDatabase({client});await assert.rejects(adapter.transaction(async()=>{callbacks++}),/Lost acknowledgment/);
 assert.equal(attempts,2);assert.equal(callbacks,1);assert.equal(commits,1);assert.equal(closed,2);
});
test('serverless diagnostics identify a missing Turso token without loading the database',async()=>{
 const keys=['DATABASE_URL','POSTGRES_URL','TURSO_DATABASE_URL','TURSO_AUTH_TOKEN'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));for(const key of keys)delete process.env[key];process.env.TURSO_DATABASE_URL='libsql://synthetic.example';
 try{
  const {default:handler}=await import('../api/index.js');let status,body;
  const response={setHeader(){},status(code){status=code;return this},json(data){body=data;return this}};
  await handler({method:'GET',url:'/api/deployment'},response);assert.equal(status,200);assert.equal(body.databaseConfigured,false);assert.equal(body.databaseProvider,'turso');assert.equal(body.configurationIssue,'TURSO_TOKEN_MISSING');
  await handler({method:'GET',url:'/api/state'},response);assert.equal(status,503);assert.equal(body.code,'TURSO_TOKEN_MISSING');assert.ok(!JSON.stringify(body).includes('synthetic.example'));
 }finally{for(const [key,value]of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
test('libSQL callback failure rolls back once without committing or retrying application work',async()=>{
 let callbacks=0,rollbacks=0,commits=0,closes=0;
 const client={transaction:async()=>({execute:async()=>{},commit:async()=>commits++,rollback:async()=>rollbacks++,close:()=>closes++}),close(){}};
 const adapter=await createTursoDatabase({client});await assert.rejects(adapter.transaction(async()=>{callbacks++;throw Error('Validation failure')}),/Validation failure/);
 assert.equal(callbacks,1);assert.equal(rollbacks,1);assert.equal(commits,0);assert.equal(closes,1);
});
