// Explicit, durable release pilot: one basic search, up to three fresh source assessments.
// No mailbox access, imports, qualification or sends. Repeating the flag never repeats calls.
import {createHash} from 'node:crypto';
import {db,transaction,getState} from '../server/store.js';
import {ownerProfileFor} from '../server/owner-profile.js';
import {validateOpenBrief} from '../server/open-discovery.js';
import {executeResearchJob} from '../server/provider-jobs.js';
import {consumeBudget} from '../server/provider-routes.js';
import {assessOwnedSource} from '../server/source-assessment-workflow.js';
if(process.env.SOKAN_RELEASE_RESEARCH_PILOT!=='true'||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.ALLOW_SIGNUP!=='false'||process.env.OUTREACH_SENDING_ENABLED==='true'||process.env.SOKAN_SCOUTING_PROVIDER!=='tavily')throw Error('Owner-only Tavily research approval with sending disabled required.');
if(!process.env.TAVILY_API_KEY?.trim()||!process.env.FIRECRAWL_API_KEY?.trim()||!process.env.GROQ_API_KEY?.trim())throw Error('Research providers required. No request made.');
const owner=await db.prepare('SELECT id,email,workspace_id FROM users WHERE email=?').get(process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase());
if(!owner)throw Error('Existing configured owner required.');
const profile=ownerProfileFor(owner),brief=validateOpenBrief({niche:profile?.pilotNiche,locations:[profile?.pilotLocation]});
const id='release-research-'+createHash('sha256').update(JSON.stringify({workspace:owner.workspace_id,brief,version:1})).digest('hex').slice(0,32);
const previousState=await getState(owner.workspace_id);
const priorAttempts=new Set((await db.prepare("SELECT id FROM provider_jobs WHERE workspace_id=? AND kind='source-assessment'").all(owner.workspace_id)).map(j=>j.id));
const priorUrls=new Set((previousState.researchRuns||[]).flatMap(r=>(r.candidates||[]).filter(c=>c.assessment||priorAttempts.has('assessment:'+r.id+':'+c.id)).map(c=>c.sourceUrl)));
let existing;
await transaction(async()=>{
 existing=await db.prepare('SELECT status FROM provider_jobs WHERE id=?').get(id);if(existing)return;
 await consumeBudget('tavily',owner.workspace_id);
 await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(id,owner.workspace_id,'research',JSON.stringify({...brief,provider:'tavily',approveProviderCharge:true}),'Queued',new Date().toISOString(),Date.now(),null);
});
if(existing)console.log('Release research pilot:',JSON.stringify({alreadyAttempted:true,status:existing.status,crmImports:0,sendingEnabled:false}));
else{
 console.log('Release research pilot:',JSON.stringify(await executeResearchJob(id)));
 const run=(await getState(owner.workspace_id)).researchRuns?.find(r=>r.id===id);
 const sources=(run?.candidates||[]).filter(c=>c.recordType==='search-source');
 console.log('Release research sources:',JSON.stringify(sources.map(c=>({url:c.sourceUrl,previouslyAssessed:priorUrls.has(c.sourceUrl)}))));
 for(const source of sources.filter(c=>!priorUrls.has(c.sourceUrl)).slice(0,3)){
  try{const result=await assessOwnedSource(owner.workspace_id,{runId:id,candidateId:source.id,approveProviderCharge:true,permissionConfirmed:true});console.log('Release source assessment:',JSON.stringify({sourceUrl:source.sourceUrl,...result}));}
  catch(error){console.log('Release source assessment:',JSON.stringify({status:'Stopped',detail:error.status?error.message:'Assessment unavailable. No retry.'}));break;}
 }
 const latest=(await getState(owner.workspace_id)).researchRuns?.find(r=>r.id===id);
 console.log('Release pilot evidence:',JSON.stringify({status:latest?.status||'Unavailable',sources:sources.length,businesses:(latest?.candidates||[]).flatMap(c=>(c.assessment?.businesses||[]).map(b=>({sourceUrl:c.sourceUrl,name:b.name.value,location:b.location?.value||null,hasQuotedEmail:Boolean(b.email),website:b.website?.value||null,datedMention:b.datedMention?.value||null,qualified:false}))),crmImports:0,sendingEnabled:false}));
}
