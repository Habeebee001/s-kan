// Explicit post-size-repair check of only the final fresh source; never repeats discovery or a failed source.
import {createHash} from 'node:crypto';
import {db,getState} from '../server/store.js';
import {ownerProfileFor} from '../server/owner-profile.js';
import {validateOpenBrief} from '../server/open-discovery.js';
import {assessOwnedSource} from '../server/source-assessment-workflow.js';
if(process.env.SOKAN_RELEASE_FINAL_SOURCE!=='true'||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.ALLOW_SIGNUP!=='false'||process.env.OUTREACH_SENDING_ENABLED==='true')throw Error('Explicit owner-only research approval with sending disabled required.');
const owner=await db.prepare('SELECT id,email,workspace_id FROM users WHERE email=?').get(process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase());
if(!owner)throw Error('Owner required.');
const profile=ownerProfileFor(owner),brief=validateOpenBrief({niche:profile?.pilotNiche,locations:[profile?.pilotLocation]});
const id='release-research-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:1})).digest('hex').slice(0,32);
const state=await getState(owner.workspace_id),run=state.researchRuns?.find(r=>r.id===id),source=run?.candidates?.[4];
if(run?.status!=='Completed'||!Number.isFinite(Date.parse(run.createdAt))||Date.now()-Date.parse(run.createdAt)>86400000||source?.recordType!=='search-source')throw Error('Fresh completed release pilot final source required. No new search made.');
const previous=await db.prepare('SELECT id FROM provider_jobs WHERE id=?').get('assessment:'+id+':'+source.id);
if(previous)console.log('Final release source:',JSON.stringify({alreadyAttempted:true}));
else{
 try{
  await assessOwnedSource(owner.workspace_id,{runId:id,candidateId:source.id,approveProviderCharge:true,permissionConfirmed:true});
  const latest=(await getState(owner.workspace_id)).researchRuns.find(r=>r.id===id).candidates.find(c=>c.id===source.id);
  console.log('Final release source:',JSON.stringify({sourceUrl:source.sourceUrl,status:latest.assessment.status,sourceTruncated:latest.assessment.sourceTruncated,businesses:latest.assessment.businesses.map(b=>({name:b.name.value,location:b.location?.value||null,hasQuotedEmail:Boolean(b.email),website:b.website?.value||null,datedMention:b.datedMention?.value||null,qualified:false})),crmImports:0,sendingEnabled:false}));
 }catch(error){console.log('Final release source:',JSON.stringify({status:'Failed',detail:error.status?error.message:'Assessment unavailable. No retry.',crmImports:0,sendingEnabled:false}));}
}
