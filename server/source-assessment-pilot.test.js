import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'sokan-source-pilot-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',VERCEL:'',SOKAN_OWNER_EMAIL:'owner@example.com',SOKAN_MULTI_USER_ENABLED:'false',ALLOW_SIGNUP:'false',OUTREACH_SENDING_ENABLED:'false',SOKAN_SOURCE_ASSESS_PILOT:'true',FIRECRAWL_API_KEY:'synthetic',GROQ_API_KEY:'synthetic',SOKAN_OWNER_PROFILE:JSON.stringify({pilotNiche:'Restaurant',pilotLocation:'Teignbridge, United Kingdom'})});
const {createAccount}=await import('./auth.js');
const {db,getState,saveState}=await import('./store.js');
test('operator source pilot shares durable assessment path and never advances to another source or imports',async()=>{
 const originalFetch=globalThis.fetch;let calls=0;
 try{
  const owner=await createAccount({name:'Owner',email:'owner@example.com',password:'synthetic-password-123'});
  const brief={niche:'Restaurant',locations:['Teignbridge, United Kingdom']};
  const id='pilot-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:3})).digest('hex').slice(0,32);
  const state=await getState(owner.workspace_id);state.researchRuns=[{id,...brief,status:'Completed',createdAt:new Date().toISOString(),candidates:[{id:'first',recordType:'search-source',sourceUrl:'https://business.com/first',location:brief.locations[0]},{id:'second',recordType:'search-source',sourceUrl:'https://business.com/second'}]}];await saveState(owner.workspace_id,state);
  globalThis.fetch=async(url,o)=>{calls++;if(String(url).includes('firecrawl')){assert.equal(JSON.parse(o.body).url,'https://business.com/first');return Response.json({success:true,data:{markdown:'Rose Cafe in Teignbridge.'}});}assert.match(url,/api.groq.com/);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({businesses:[{name:{value:'Rose Cafe',quote:'Rose Cafe in Teignbridge.'}}]})}}]});};
  await import('../scripts/assess-owner-pilot-source.mjs?first');await import('../scripts/assess-owner-pilot-source.mjs?again');assert.equal(calls,2);
  assert.equal((await getState(owner.workspace_id)).leads.length,0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM provider_jobs WHERE kind='source-assessment'").get()).count,1);
  const {assessOwnedSource}=await import('./source-assessment-workflow.js');
  const failState=await getState(owner.workspace_id);failState.researchRuns.push({id:'failed-run',createdAt:new Date().toISOString(),niche:'Restaurant',candidates:[{id:'failed-source',recordType:'search-source',sourceUrl:'https://business.com/failure',location:brief.locations[0]}]});await saveState(owner.workspace_id,failState);
  let failures=0;const failedFetch=async()=>{failures++;return new Response('',{status:404});};
  const input={runId:'failed-run',candidateId:'failed-source',approveProviderCharge:true,permissionConfirmed:true};
  await assert.rejects(assessOwnedSource(owner.workspace_id,input,{fetchImpl:failedFetch}),/extraction:.*404/);
  const failed=JSON.parse((await db.prepare('SELECT result FROM provider_jobs WHERE id=?').get('assessment:failed-run:failed-source')).result);assert.equal(failed.stage,'extraction');assert.equal(failed.upstreamStatus,404);
  await assert.rejects(assessOwnedSource(owner.workspace_id,input,{fetchImpl:failedFetch}),/already has/);assert.equal(failures,1);
  process.env.OUTREACH_SENDING_ENABLED='true';await assert.rejects(import('../scripts/assess-owner-pilot-source.mjs?refuse'),/owner-only/);assert.equal(calls,2);process.env.OUTREACH_SENDING_ENABLED='false';
  const updated=await getState(owner.workspace_id);updated.researchRuns[0].createdAt=new Date(Date.now()-2*86400000).toISOString();await saveState(owner.workspace_id,updated);
  await assert.rejects(import('../scripts/assess-owner-pilot-source.mjs?expired'),/Fresh/);assert.equal(calls,2);
  process.env.SOKAN_SOURCE_PROVIDER_DIAGNOSTIC='true';let diagnosticCalls=0;
  globalThis.fetch=async(url)=>{diagnosticCalls++;if(String(url).includes('firecrawl'))return new Response('',{status:404});return Response.json({choices:[{finish_reason:'stop',message:{content:'{"businesses":[]}'}}]});};
  await import('../scripts/diagnose-source-providers.mjs?first');await import('../scripts/diagnose-source-providers.mjs?repeat');assert.equal(diagnosticCalls,2);
  const diagnostics=await db.prepare("SELECT status,result FROM provider_jobs WHERE kind='source-provider-diagnostic'").all();assert.equal(diagnostics.length,2);assert.equal(diagnostics.filter(d=>d.status==='Completed').length,1);assert.equal(JSON.parse(diagnostics.find(d=>d.status==='Failed').result).upstreamStatus,404);
  process.env.SOKAN_GROQ_MODEL_CHECK='corrected-model';process.env.GROQ_MODEL='retired-model';let modelCalls=0;
  globalThis.fetch=async(url,o)=>{modelCalls++;if(String(url).endsWith('/models'))return Response.json({data:[{id:'qwen/qwen3.8-27b',active:true}]});assert.equal(JSON.parse(o.body).model,'qwen/qwen3.8-27b');return Response.json({choices:[{finish_reason:'stop',message:{content:'{"businesses":[]}'}}]});};
  await import('../scripts/check-groq-model.mjs?first');await import('../scripts/check-groq-model.mjs?repeat');assert.equal(modelCalls,2);
  const modelCheck=await db.prepare("SELECT status,result FROM provider_jobs WHERE kind='groq-model-check'").get();assert.equal(modelCheck.status,'Completed');assert.equal(JSON.parse(modelCheck.result).configuredAvailable,false);
  process.env.SOKAN_SOURCE_ASSESS_REMAINING='true';
  await assert.rejects(import('../scripts/assess-remaining-pilot-sources.mjs?stale'),/Fresh/);assert.equal(modelCalls,2);
  const fresh=await getState(owner.workspace_id);fresh.researchRuns[0].createdAt=new Date().toISOString();await saveState(owner.workspace_id,fresh);
  await db.prepare('INSERT INTO integration_budget VALUES (?,5) ON CONFLICT(bucket_key) DO UPDATE SET count=5').run(`ai-assessment:${owner.workspace_id}:${new Date().toISOString().slice(0,10)}`);
  await import('../scripts/assess-remaining-pilot-sources.mjs?budget');assert.equal(modelCalls,2);
  assert.equal(await db.prepare('SELECT id FROM provider_jobs WHERE id=?').get('assessment:'+id+':second'),undefined);

  assert.equal((await getState(owner.workspace_id)).leads.length,0);

 }finally{globalThis.fetch=originalFetch;rmSync(dir,{recursive:true,force:true});}
});
