import {db,transaction,getState,saveState} from './store.js';
import {consumeBudget} from './provider-routes.js';
import {extractPublicPage,assessBusinessSource,safePublicUrl} from './integrations.js';
import {validateSourceAssessment} from './source-assessment.js';
export async function assessOwnedSource(workspaceId,input,{env=process.env,fetchImpl=fetch}={}){
 if(input.approveProviderCharge!==true||input.permissionConfirmed!==true)throw Object.assign(Error('Extraction and AI processing approval and source permission are required.'),{status:400});
 if(!env.FIRECRAWL_API_KEY?.trim()||!env.GROQ_API_KEY?.trim())throw Object.assign(Error('Source assessment requires configured Firecrawl and Groq providers.'),{status:503});
 let candidate,run,attempt;
 let stage='extraction';
 await transaction(async()=>{
  const state=await getState(workspaceId);run=state.researchRuns?.find(r=>r.id===input.runId);candidate=run?.candidates?.find(c=>c.id===input.candidateId);
  if(!candidate||candidate.recordType!=='search-source'||Date.now()-Date.parse(run.createdAt)>86400000)throw Object.assign(Error('Fresh owned search source not found.'),{status:404});
  if(!safePublicUrl(candidate.sourceUrl))throw Object.assign(Error('Source is not a permitted public HTTPS URL.'),{status:400});
  attempt='assessment:'+run.id+':'+candidate.id;
  if(await db.prepare('SELECT id FROM provider_jobs WHERE id=? AND workspace_id=?').get(attempt,workspaceId))throw Object.assign(Error('This source already has an assessment attempt. No automatic retry; inspect its outcome.'),{status:409});
  await consumeBudget('extraction',workspaceId);await consumeBudget('ai-assessment',workspaceId);
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(attempt,workspaceId,'source-assessment','{}','Attempting',new Date().toISOString(),Date.now(),null);
 });
 try{
  const page=await extractPublicPage({url:candidate.sourceUrl,permissionConfirmed:true},{env,fetchImpl});
  stage='ai-assessment';
  const response=await assessBusinessSource({markdown:page.markdown,niche:run.niche,location:candidate.location},{env,fetchImpl});
  stage='evidence-validation';
  const proposals=validateSourceAssessment(response,page.markdown);
  stage='persistence';
  await transaction(async()=>{
   const state=await getState(workspaceId);const current=state.researchRuns?.find(r=>r.id===run.id)?.candidates?.find(c=>c.id===candidate.id);
   if(!current)throw Error('Research source no longer available.');
   current.assessment={status:'Completed',checkedAt:new Date().toISOString(),sourceUrl:candidate.sourceUrl,businesses:proposals,sourceTruncated:response.sourceTruncated===true,notice:(response.sourceTruncated?'Only a size-limited prefix of this source was assessed; missing evidence is inconclusive. ':'')+'AI-extracted proposals with literal quotations only. Identity, location fit, contact ownership, trading activity and website absence require review. No leads or outreach were created.'};
   await saveState(workspaceId,state);
   await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Completed',JSON.stringify({proposals:proposals.length}),attempt);
  });
  return {status:'Completed',proposals:proposals.length};
 }catch(error){await transaction(async()=>{
   await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Failed',JSON.stringify({error:'Assessment failed; no automatic retry.',stage,upstreamStatus:Number.isInteger(error.upstreamStatus)?error.upstreamStatus:null}),attempt);
   const state=await getState(workspaceId);const current=state.researchRuns?.find(r=>r.id===run.id)?.candidates?.find(c=>c.id===candidate.id);
   if(current){current.assessment={status:'Failed',stage,upstreamStatus:Number.isInteger(error.upstreamStatus)?error.upstreamStatus:null,checkedAt:new Date().toISOString(),sourceUrl:candidate.sourceUrl,businesses:[],notice:`Assessment failed at ${stage} or its outcome is uncertain. No proposals saved. No automatic retry; provider credits may have been consumed.`};await saveState(workspaceId,state);}
  });throw Object.assign(Error(`${stage}: ${error.status?error.message:'Assessment failed validation. No automatic retry.'}`),{status:error.status||502});}
}
