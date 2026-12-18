import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'sokan-release-research-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',VERCEL:'',NODE_ENV:'production',ENABLE_DEMO:'false',SOKAN_OWNER_EMAIL:'owner@example.com',SOKAN_MULTI_USER_ENABLED:'false',ALLOW_SIGNUP:'false',OUTREACH_SENDING_ENABLED:'false',SOKAN_SCOUTING_PROVIDER:'tavily',SOKAN_RELEASE_RESEARCH_PILOT:'true',TAVILY_API_KEY:'synthetic',FIRECRAWL_API_KEY:'synthetic',GROQ_API_KEY:'synthetic',SOKAN_OWNER_PROFILE:JSON.stringify({businessName:'Synthetic Agency',signatureName:'Test',postalAddress:'Synthetic address',pilotNiche:'Restaurant',pilotLocation:'Teignbridge, United Kingdom'})});
const {createAccount}=await import('./auth.js');
const {db,getState,saveState}=await import('./store.js');
test('release pilot searches once, skips prior ambiguous sources, caps assessment at three and creates no leads',async()=>{
 const original=globalThis.fetch;let searches=0,extractions=0,assessments=0;
 try{
  const owner=await createAccount({name:'Owner',email:'owner@example.com',password:'synthetic-password-123'});
  const state=await getState(owner.workspace_id);state.researchRuns=[{id:'old-run',candidates:[{id:'old',sourceUrl:'https://business.com/old'}]}];await saveState(owner.workspace_id,state);
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run('assessment:old-run:old',owner.workspace_id,'source-assessment','{}','Attempting',new Date().toISOString(),Date.now(),null);
  globalThis.fetch=async(url,o)=>{
   if(String(url).includes('tavily')){searches++;return Response.json({results:['new0','new1','new2','new3','new4'].map(id=>({title:id,url:'https://'+id+'.com/business'}))});}
   if(String(url).includes('firecrawl')){extractions++;assert.notEqual(JSON.parse(o.body).url,'https://business.com/old');return Response.json({success:true,data:{markdown:'Synthetic Cafe in Teignbridge.'}});}
   if(String(url).includes('groq')){assessments++;return Response.json({choices:[{finish_reason:'stop',message:{content:'{"businesses":[]}'}}]});}
   throw Error('Unexpected provider request');
  };
  await import('../scripts/run-release-research-pilot.mjs?first');await import('../scripts/run-release-research-pilot.mjs?repeat');
  assert.equal(searches,1);assert.equal(extractions,3);assert.equal(assessments,3);assert.equal((await getState(owner.workspace_id)).leads.length,0);
  assert.equal((await db.prepare('SELECT count(*) AS count FROM provider_deliveries').get()).count,0);
  process.env.SOKAN_RELEASE_FINAL_SOURCE='true';await import('../scripts/assess-release-final-source.mjs?first');await import('../scripts/assess-release-final-source.mjs?repeat');assert.equal(searches,1);assert.equal(extractions,4);assert.equal(assessments,4);assert.equal((await getState(owner.workspace_id)).leads.length,0);

  process.env.SOKAN_LOCAL_DISCOVERY_SAMPLE='true';await import('../scripts/run-local-discovery-sample.mjs?first');await import('../scripts/run-local-discovery-sample.mjs?repeat');assert.equal(searches,2);assert.equal(extractions,4);assert.equal(assessments,4);assert.equal((await getState(owner.workspace_id)).leads.length,0);
  process.env.OUTREACH_SENDING_ENABLED='true';await assert.rejects(import('../scripts/run-release-research-pilot.mjs?refuse'),/sending disabled/);assert.equal(searches,2);
 }finally{globalThis.fetch=original;rmSync(dir,{recursive:true,force:true});}
});
