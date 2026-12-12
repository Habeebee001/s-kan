import {Inngest} from 'inngest';
import {serve} from 'inngest/express';
import {randomUUID} from 'node:crypto';
import {db,transaction,getState,saveState} from './store.js';
import {validateOpenBrief} from './open-discovery.js';
import {discoverBusinesses} from './scouting.js';
export const inngest=new Inngest({id:'sokan',isDev:process.env.NODE_ENV!=='production',eventKey:process.env.INNGEST_EVENT_KEY});
// Persisted ledger outlives Inngest's event-deduplication window. Ambiguous interrupted
// provider calls stay Running and are never automatically repeated/charged again.
export async function executeResearchJob(jobId){
 let job;
 await transaction(async()=>{
  job=await db.prepare('SELECT * FROM provider_jobs WHERE id=?').get(jobId);
  if(!job||job.kind!=='research'||!['Queued','Dispatching'].includes(job.status)||Number(job.run_at)>Date.now()){job=null;return;}
  const brief=validateOpenBrief(JSON.parse(job.payload));job.brief=brief;
  const day=new Date().toISOString().slice(0,10);
  const state=await getState(job.workspace_id);
  if((state.researchRuns||[]).filter(r=>r.createdAt?.slice(0,10)===day).length>=5)throw Object.assign(Error('Daily workspace research limit reached'),{status:429});
  const budget=await db.prepare('SELECT count FROM research_budget WHERE day=?').get(day);
  if(Number(budget?.count||0)>=25)throw Object.assign(Error('Platform daily research limit reached'),{status:429});
  await db.prepare('INSERT INTO research_budget VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count=research_budget.count+1').run(day);
  state.researchRuns=[{id:job.id,...brief,createdAt:new Date().toISOString(),status:'Running',candidates:[],warnings:[]},...(state.researchRuns||[])].slice(0,35);await saveState(job.workspace_id,state);
  await db.prepare('UPDATE provider_jobs SET status=? WHERE id=?').run('Running',job.id);
 });
 if(!job)return {status:'Skipped'};
 try{
  const saved=JSON.parse(job.payload);
  if(process.env.SOKAN_SCOUTING_PROVIDER==='tavily'&&(saved.provider!=='tavily'||saved.approveProviderCharge!==true))throw Object.assign(Error('Tavily credits were not approved for this queued job. Create a newly approved schedule.'),{status:409});
  const result=await discoverBusinesses(job.brief,{previousSources:((await getState(job.workspace_id)).researchRuns||[]).flatMap(r=>(r.candidates||[]).map(c=>c.sourceUrl).filter(Boolean))});
  await transaction(async()=>{
   const state=await getState(job.workspace_id);
   state.researchRuns=[{id:job.id,...result},...(state.researchRuns||[]).filter(r=>r.id!==job.id)].filter(r=>Date.now()-Date.parse(r.createdAt)<7*86400000).slice(0,35);
   await saveState(job.workspace_id,state);
   await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Completed',JSON.stringify({candidates:result.candidates.length}),job.id);
  });return {status:'Completed'};
 }catch(error){
  const detail=error.status?String(error.message).slice(0,1800):'Research provider unavailable. No automatic provider retry.';
  await transaction(async()=>{await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Failed',JSON.stringify({error:detail}),job.id);const state=await getState(job.workspace_id);const run=state.researchRuns?.find(r=>r.id===job.id);if(run){run.status='Failed';run.warnings=[detail];}await saveState(job.workspace_id,state);});
  return {status:'Failed'};
 }
}
export async function dispatchDueJobs(){
 const jobs=await db.prepare("SELECT id FROM provider_jobs WHERE status='Queued' AND run_at<=? ORDER BY run_at LIMIT 20").all(Date.now());
 let dispatched=0;
 for(const job of jobs){
  // Mark before publishing: ambiguous publication must not result in repeated sends.
  const reserved=await transaction(async()=>{
   const row=await db.prepare('SELECT status FROM provider_jobs WHERE id=?').get(job.id);
   if(row?.status!=='Queued')return false;
   await db.prepare('UPDATE provider_jobs SET status=? WHERE id=?').run('Dispatching',job.id);return true;
  });
  if(!reserved)continue;
  try{await inngest.send({id:`research-${job.id}`,name:'sokan/research.requested',data:{jobId:job.id}});dispatched++;}
  catch{await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Dispatch uncertain',JSON.stringify({error:'Check Inngest before creating another job.'}),job.id);}
 }
 return {dispatched};
}
const research=inngest.createFunction({id:'scheduled-research',retries:0,triggers:[{event:'sokan/research.requested'}]},async({event,step})=>{
 if(typeof event.data?.jobId!=='string')return {status:'Skipped'};
 return step.run('bounded-research',()=>executeResearchJob(event.data.jobId));
});
const dispatcher=inngest.createFunction({id:'dispatch-due-research',retries:0,triggers:[{cron:'*/15 * * * *'}]},async({step})=>step.run('dispatch',dispatchDueJobs));
export const inngestHandler=serve({client:inngest,functions:[research,dispatcher],signingKey:process.env.INNGEST_SIGNING_KEY});
export async function enqueueResearch(workspaceId,input){
 const brief=validateOpenBrief(input);const web=process.env.SOKAN_SCOUTING_PROVIDER==='tavily';
 if(web&&input.approveProviderCharge!==true)throw Object.assign(Error('Explicit Tavily credit approval is required.'),{status:400});
 const payload={...brief,...(web?{provider:'tavily',approveProviderCharge:true}:{})};const runAt=Date.parse(input.runAt);
 if(!Number.isFinite(runAt)||runAt<Date.now()-60000||runAt>Date.now()+30*86400000)throw Object.assign(Error('Choose a time within the next 30 days.'),{status:400});
 const job={id:randomUUID(),workspaceId,brief,runAt};
 await transaction(async()=>{
  const pending=await db.prepare("SELECT COUNT(*) AS count FROM provider_jobs WHERE workspace_id=? AND status IN ('Queued','Dispatching','Running')").get(workspaceId);
  if(Number(pending.count)>=5)throw Object.assign(Error('Maximum five pending research jobs.'),{status:429});
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(job.id,workspaceId,'research',JSON.stringify(payload),'Queued',new Date().toISOString(),runAt,null);
 });
 return job;
}
