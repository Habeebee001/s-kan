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
  process.env.OUTREACH_SENDING_ENABLED='true';await assert.rejects(import('../scripts/check-owner-pilot.mjs?refused'),/sending disabled/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
