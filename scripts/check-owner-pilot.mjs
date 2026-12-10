// Explicit one-deployment operation, not a normal build side effect.
// No sessions, passwords, mail reads or email sends are involved.
import {createHash} from 'node:crypto';
import {db,transaction,getState,audit} from '../server/store.js';
import {ownerProfileFor} from '../server/owner-profile.js';
import {validateOpenBrief,discoverOpenBusinesses} from '../server/open-discovery.js';
const action=process.env.SOKAN_PILOT_ACTION;
if(!['queue','status','diagnose','rerun'].includes(action))throw Error('Invalid pilot action');
if(process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.ALLOW_SIGNUP!=='false'||process.env.OUTREACH_SENDING_ENABLED==='true')throw Error('Pilot requires owner-only access, closed registration and sending disabled.');
const email=process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
if(!email)throw Error('Owner email must be configured.');
const owner=await db.prepare('SELECT id,email,workspace_id FROM users WHERE email=?').get(email);
if(!owner)throw Error('Configured owner has no existing account; no job queued.');
const profile=ownerProfileFor(owner);
if(!profile?.businessName||!profile?.signatureName||!profile?.postalAddress)throw Error('Owner sender profile incomplete.');
const brief=validateOpenBrief({niche:profile.pilotNiche,locations:[profile.pilotLocation]});
const state=await getState(owner.workspace_id);
const linked=await db.prepare('SELECT COUNT(*) AS count FROM provider_connections WHERE workspace_id=?').get(owner.workspace_id);
const elsewhere=await db.prepare('SELECT COUNT(*) AS count FROM provider_connections WHERE workspace_id!=?').get(owner.workspace_id);
const mailboxes=await db.prepare('SELECT COUNT(*) AS count FROM provider_connections WHERE workspace_id=? AND enabled=1').get(owner.workspace_id);
console.log('Owner pilot checks:',JSON.stringify({ownerAccountFound:true,privateWorkspaceFound:Boolean(state.settings),senderProfileValid:true,linkedMailboxes:Number(linked.count),enabledMailboxes:Number(mailboxes.count),mailboxesInOtherWorkspaces:Number(elsewhere.count),sendingEnabled:false}));
const id='pilot-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:action==='rerun'?(process.env.SOKAN_SCOUTING_PROVIDER==='tavily'?3:2):1})).digest('hex').slice(0,32);
await transaction(async()=>{
 let job=await db.prepare('SELECT id,status,result,run_at FROM provider_jobs WHERE id=?').get(id);
 if(!job&&['queue','rerun'].includes(action)){
  const pending=await db.prepare("SELECT COUNT(*) AS count FROM provider_jobs WHERE workspace_id=? AND status IN ('Queued','Dispatching','Running')").get(owner.workspace_id);
  if(Number(pending.count)>=5)throw Error('Pilot queue is full.');
  const runAt=action==='rerun'?Date.now():Date.now()+5*60*1000;
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(id,owner.workspace_id,'research',JSON.stringify({...brief,...(process.env.SOKAN_SCOUTING_PROVIDER==='tavily'?{provider:'tavily',approveProviderCharge:true}:{})}),'Queued',new Date().toISOString(),runAt,null);
  await audit(owner.id,'pilot.research_queued');
  job={id,status:'Queued',run_at:runAt,result:null};
 }
 console.log('Owner pilot job:',JSON.stringify(job||{status:'Not queued'}));
});
// No automatic dispatch or retry here. Only the registered Inngest worker runs it.

if(action==='diagnose'){
 try{
  const result=await discoverOpenBusinesses(brief,{fetchImpl:async(url,options)=>{
   const response=await fetch(url,options);
   if(response.ok){try{const data=await response.clone().json();if(data.remark||!Array.isArray(data.elements))console.log('Discovery provider response:',JSON.stringify({status:response.status,contentType:response.headers.get('content-type'),body:JSON.stringify(data).slice(0,1800)}));}catch{}}
   if(!response.ok)console.log('Discovery diagnostic:',JSON.stringify({httpStatus:response.status,detail:(await response.clone().text()).slice(0,1800)}));
   return response;
  }});
  console.log('Discovery diagnostic:',JSON.stringify({status:result.status,candidates:result.candidates.length,warnings:result.warnings}));
 }catch(error){console.log('Discovery diagnostic:',JSON.stringify({status:'Failed',detail:error.message}));}
}

if(action==='rerun'){const {executeResearchJob}=await import('../server/provider-jobs.js');console.log('Owner pilot rerun:',JSON.stringify(await executeResearchJob(id)));const state=await getState(owner.workspace_id);const run=state.researchRuns?.find(r=>r.id===id);console.log('Owner pilot results:',JSON.stringify(run?{status:run.status,candidates:run.candidates.length,needsReview:run.candidates.filter(c=>c.needsReview).length,qualified:run.candidates.filter(c=>c.qualified).length,warnings:run.warnings}:{status:'Not found'}));}
