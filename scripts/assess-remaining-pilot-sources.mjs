// Remaining saved pilot sources only; max four. No discovery, retry, import or mail.
import {createHash} from 'node:crypto';
import {db,getState} from '../server/store.js';
import {ownerProfileFor} from '../server/owner-profile.js';
import {validateOpenBrief} from '../server/open-discovery.js';
import {assessOwnedSource} from '../server/source-assessment-workflow.js';
if(process.env.SOKAN_SOURCE_ASSESS_REMAINING!=='true'||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.OUTREACH_SENDING_ENABLED==='true'||process.env.ALLOW_SIGNUP!=='false')throw Error('Explicit owner-only, sending-disabled source pilot approval is required.');
const email=process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
if(!email)throw Error('Configured owner required.');
const owner=await db.prepare('SELECT id,email,workspace_id FROM users WHERE email=?').get(email);
if(!owner)throw Error('Owner account not found.');
const profile=ownerProfileFor(owner);if(!profile?.pilotNiche||!profile?.pilotLocation)throw Error('Pilot brief not configured.');
const brief=validateOpenBrief({niche:profile.pilotNiche,locations:[profile.pilotLocation]});
const id='pilot-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:3})).digest('hex').slice(0,32);
const state=await getState(owner.workspace_id),run=state.researchRuns?.find(r=>r.id===id);
if(!run||Date.now()-Date.parse(run.createdAt)>86400000)throw Error('Fresh completed Tavily pilot required. No new search was performed.');
if(run.status!=='Completed')throw Error('Completed pilot required.');
const day=new Date().toISOString().slice(0,10);
const budgets=await Promise.all(['ai-assessment','extraction'].map(async kind=>({kind,used:Number((await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(`${kind}:${owner.workspace_id}:${day}`))?.count||0)})));
console.log('Remaining source budget:',JSON.stringify({budgets,limitPerDay:5,nextResetAt:new Date(Date.parse(day)+86400000).toISOString()}));
for(const candidate of (run.candidates||[]).slice(1,5)){
 if(candidate.recordType!=='search-source')continue;
 const attempted=await db.prepare('SELECT status FROM provider_jobs WHERE id=? AND workspace_id=?').get('assessment:'+run.id+':'+candidate.id,owner.workspace_id);
 if(attempted){console.log('Remaining source assessment:',JSON.stringify({alreadyAttempted:true,status:attempted.status}));continue;}
 try{
  const result=await assessOwnedSource(owner.workspace_id,{runId:run.id,candidateId:candidate.id,approveProviderCharge:true,permissionConfirmed:true});
  const latest=(await getState(owner.workspace_id)).researchRuns.find(r=>r.id===run.id).candidates.find(c=>c.id===candidate.id);
  console.log('Remaining source assessment:',JSON.stringify({sourceUrl:latest.sourceUrl,...result,businesses:latest.assessment.businesses.map(b=>({name:b.name.value,location:b.location?.value||null,hasQuotedEmail:Boolean(b.email),hasQuotedWebsite:Boolean(b.website),hasDatedMention:Boolean(b.datedMention),qualified:false})),crmImports:0,sendingEnabled:false}));
 }catch(error){console.log('Remaining source assessment:',JSON.stringify({status:'Stopped',detail:error.status?error.message:'Assessment unavailable.',crmImports:0,sendingEnabled:false}));break;}
}
