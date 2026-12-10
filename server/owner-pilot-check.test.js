import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'sokan-pilot-check-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',VERCEL:'',NODE_ENV:'production',ENABLE_DEMO:'false',SOKAN_OWNER_EMAIL:'pilot@example.com',SOKAN_MULTI_USER_ENABLED:'false',ALLOW_SIGNUP:'false',OUTREACH_SENDING_ENABLED:'false',SOKAN_PILOT_ACTION:'queue',SOKAN_OWNER_PROFILE:JSON.stringify({businessName:'Synthetic agency',signatureName:'Test',postalAddress:'Synthetic business address',pilotLocation:'Teignbridge, United Kingdom',pilotNiche:'Restaurant'})});
const {createAccount}=await import('./auth.js');
const {db,getState}=await import('./store.js');
test('opt-in pilot check queues exactly one future job, status never dispatches, unsafe sending refuses',async()=>{
 try{
  const owner=await createAccount({email:'pilot@example.com',name:'Pilot Owner',password:'synthetic-pilot-password-123',role:'superadmin'});
  await import('../scripts/check-owner-pilot.mjs?first');
  await import('../scripts/check-owner-pilot.mjs?again');
  let jobs=await db.prepare('SELECT * FROM provider_jobs').all();assert.equal(jobs.length,1);assert.equal(jobs[0].workspace_id,owner.workspace_id);assert.equal(jobs[0].status,'Queued');assert.ok(Number(jobs[0].run_at)>Date.now());
  assert.deepEqual(JSON.parse(jobs[0].payload),{niche:'Restaurant',locations:['Teignbridge, United Kingdom']});
  process.env.SOKAN_PILOT_ACTION='status';await import('../scripts/check-owner-pilot.mjs?status');
  jobs=await db.prepare('SELECT * FROM provider_jobs').all();assert.equal(jobs.length,1);assert.equal(jobs[0].status,'Queued');
  assert.equal((await getState(owner.workspace_id)).leads.length,0);
  process.env.SOKAN_PILOT_ACTION='rerun';let calls=0;const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({elements:[]})};};
  try{
   await import('../scripts/check-owner-pilot.mjs?rerun');await import('../scripts/check-owner-pilot.mjs?rerun-again');
   jobs=await db.prepare('SELECT * FROM provider_jobs').all();assert.equal(jobs.length,2);assert.equal(calls,1);assert.equal(jobs.filter(j=>j.status==='Completed').length,1);
   const run=(await getState(owner.workspace_id)).researchRuns[0];assert.equal(run.status,'Completed');assert.equal(run.candidates.length,0);
  }finally{globalThis.fetch=originalFetch;}
  process.env.SOKAN_SCOUTING_PROVIDER='tavily';process.env.TAVILY_API_KEY='synthetic';process.env.OPEN_DISCOVERY_ENABLED='false';
  const {executeResearchJob,enqueueResearch}=await import('./provider-jobs.js');
  await assert.rejects(enqueueResearch(owner.workspace_id,{niche:'Restaurant',locations:['Ghana'],runAt:new Date(Date.now()+1000).toISOString()}),/credit approval/);
  const old=jobs.find(j=>j.status==='Queued');await db.prepare('UPDATE provider_jobs SET run_at=? WHERE id=?').run(Date.now()-1000,old.id);
  assert.equal((await executeResearchJob(old.id)).status,'Failed');
  const webFetch=globalThis.fetch;let searches=0;globalThis.fetch=async()=>{searches++;return Response.json({results:[]});};
  try{await import('../scripts/check-owner-pilot.mjs?web-rerun');await import('../scripts/check-owner-pilot.mjs?web-rerun-again');assert.equal(searches,1);}finally{globalThis.fetch=webFetch;}
  process.env.OUTREACH_SENDING_ENABLED='true';await assert.rejects(import('../scripts/check-owner-pilot.mjs?refused'),/sending disabled/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
