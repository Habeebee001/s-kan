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
  process.env.OUTREACH_SENDING_ENABLED='true';await assert.rejects(import('../scripts/assess-owner-pilot-source.mjs?refuse'),/owner-only/);assert.equal(calls,2);process.env.OUTREACH_SENDING_ENABLED='false';
  const updated=await getState(owner.workspace_id);updated.researchRuns[0].createdAt=new Date(Date.now()-2*86400000).toISOString();await saveState(owner.workspace_id,updated);
  await assert.rejects(import('../scripts/assess-owner-pilot-source.mjs?expired'),/Fresh/);assert.equal(calls,2);
 }finally{globalThis.fetch=originalFetch;rmSync(dir,{recursive:true,force:true});}
});
