// One explicitly approved source, no loops, no fallback, no CRM import or mail access.
import {createHash} from 'node:crypto';
import {db,getState} from '../server/store.js';
import {ownerProfileFor} from '../server/owner-profile.js';
import {validateOpenBrief} from '../server/open-discovery.js';
import {assessOwnedSource} from '../server/source-assessment-workflow.js';
if(process.env.SOKAN_SOURCE_ASSESS_PILOT!=='true'||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.OUTREACH_SENDING_ENABLED==='true'||process.env.ALLOW_SIGNUP!=='false')throw Error('Explicit owner-only, sending-disabled source pilot approval is required.');
const email=process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
if(!email)throw Error('Configured owner required.');
const owner=await db.prepare('SELECT id,email,workspace_id FROM users WHERE email=?').get(email);
if(!owner)throw Error('Owner account not found.');
const profile=ownerProfileFor(owner);if(!profile?.pilotNiche||!profile?.pilotLocation)throw Error('Pilot brief not configured.');
const brief=validateOpenBrief({niche:profile.pilotNiche,locations:[profile.pilotLocation]});
const id='pilot-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:3})).digest('hex').slice(0,32);
const state=await getState(owner.workspace_id),run=state.researchRuns?.find(r=>r.id===id);
if(!run||Date.now()-Date.parse(run.createdAt)>86400000)throw Error('Fresh completed Tavily pilot required. No new search was performed.');
const candidate=run.candidates?.[0];
if(run.status!=='Completed'||candidate?.recordType!=='search-source')throw Error('First pilot source is unavailable.');
const attempted=await db.prepare('SELECT status,result FROM provider_jobs WHERE id=? AND workspace_id=?').get('assessment:'+run.id+':'+candidate.id,owner.workspace_id);
if(attempted)console.log('Owner source assessment:',JSON.stringify({status:attempted.status,alreadyAttempted:true}));
else {
 try {console.log('Owner source assessment:',JSON.stringify(await assessOwnedSource(owner.workspace_id,{runId:run.id,candidateId:candidate.id,approveProviderCharge:true,permissionConfirmed:true})));}
 catch(error){console.log('Owner source assessment:',JSON.stringify({status:'Failed',detail:error.status?error.message:'Assessment unavailable. No automatic retry.'}));}
}
const latest=(await getState(owner.workspace_id)).researchRuns?.find(r=>r.id===id)?.candidates?.[0];
console.log('Owner source evidence:',JSON.stringify({sourceUrl:latest.sourceUrl,status:latest.assessment?.status||'Not assessed',businesses:latest.assessment?.businesses.map(b=>({name:b.name.value,location:b.location?.value||null,hasQuotedEmail:Boolean(b.email),hasQuotedWebsite:Boolean(b.website),hasDatedMention:Boolean(b.datedMention),qualified:false}))||[],crmImports:0,sendingEnabled:false}));
