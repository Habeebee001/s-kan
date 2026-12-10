import express from 'express';
import {validateSourceAssessment} from './source-assessment.js';
import {providerRoutes,nylasWebhookRoutes,consumeBudget} from './provider-routes.js';
import {inngestHandler} from './provider-jobs.js';
import {integrationStatus,verifyEmail,verifyEmailable,searchTavily,extractPublicPage,assessBusinessSource,safePublicUrl} from './integrations.js';
import { randomUUID } from 'node:crypto';
import { db, transaction, getState, saveState, publicState, claim, audit, identities } from './store.js';
import {validateOpenBrief} from './open-discovery.js';
import {discoverBusinesses,scoutingStatus} from './scouting.js';
import { identity, writeGuard, authRoutes, workspace, validEmail } from './auth.js';
export const app=express();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
app.disable('x-powered-by');
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');if(req.path.startsWith('/api/'))res.setHeader('Cache-Control','no-store');next();});
nylasWebhookRoutes(app);
app.use('/api/inngest',express.json({limit:'100kb'}),(req,res,next)=>{if(!process.env.INNGEST_SIGNING_KEY)return res.status(503).json({error:'Worker signing is not configured.'});return inngestHandler(req,res,next);});
app.use(express.json({limit:'100kb'}));app.use(identity);app.use('/api',writeGuard);authRoutes(app);
app.get('/api/health',wrap(async(_,res)=>{await db.prepare('SELECT 1 AS ok').get();res.json({ok:true,database:db.kind,liveDiscovery:scoutingStatus().configured,liveSending:false});}));
app.get('/api/admin/summary',wrap(async(req,res)=>{
 if(!req.user)return res.status(401).json({error:'Sign in required'});
 if(req.user.role!=='superadmin')return res.status(403).json({error:'Superadmin access required'});
 const count=async sql=>Number((await db.prepare(sql).get()).count);
 res.json({users:await count('SELECT COUNT(*) AS count FROM users'),workspaces:await count("SELECT COUNT(*) AS count FROM workspaces WHERE id!='demo'"),claims:await count("SELECT COUNT(*) AS count FROM contact_registry WHERE scope='live'"),suppressedIdentities:await count("SELECT COUNT(*) AS count FROM contact_registry WHERE scope='live' AND suppressed=1"),recentEvents:await db.prepare('SELECT event,created_at FROM security_audit ORDER BY created_at DESC LIMIT 15').all()});
}));
app.get('/api/state',workspace,wrap(async(req,res)=>res.json(await publicState(req.workspaceId,req.user))));
// No credentials or provider responses are exposed by this read-only endpoint.
app.get('/api/integrations',wrap(async(req,res)=>{
 if(!req.user)return res.status(401).json({error:'Sign in to view integration setup.'});
 const mailboxes=await db.prepare('SELECT COUNT(*) AS count FROM provider_connections WHERE workspace_id=? AND enabled=1').get(req.user.workspace_id);
 const integrations=integrationStatus().map(i=>({...i,...(i.id==='nylas'?{linkedMailboxes:Number(mailboxes.count)}:{})}));
 res.json({integrations,sendingEnabled:process.env.OUTREACH_SENDING_ENABLED==='true',liveSending:false,automaticSchedules:false,workerImplemented:true,workerRegistrationVerified:false});
}));
app.post(['/api/integrations/hunter/verify','/api/integrations/emailable/verify'],workspace,wrap(async(req,res)=>{
 const provider=req.path.includes('/emailable/')?'emailable':'hunter';const keyName=provider==='emailable'?'EMAILABLE_API_KEY':'HUNTER_API_KEY';
 if(!req.user)return res.status(401).json({error:'Sign in required.'});
 if(req.body?.approveProviderCharge!==true)return res.status(400).json({error:'Explicit provider charge approval is required.'});
 if(!process.env[keyName]?.trim())return res.status(503).json({error:`${keyName} is not configured. No provider request was made.`});
 const day=new Date().toISOString().slice(0,10);let email;
 await transaction(async()=>{
  const state=await getState(req.workspaceId);const lead=state.leads.find(l=>l.id===req.body.leadId);
  if(!lead)throw Object.assign(Error('Lead not found.'),{status:404});
  if(!validEmail(lead.email))throw Object.assign(Error('This lead has no sourced email to verify.'),{status:400});
  email=lead.email;
  for(const [scope,limit] of [[req.workspaceId,10],['platform',50]]){
   const key=`email-verification:${scope}:${day}`;const row=await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(key);
   if(Number(row?.count||0)>=limit)throw Object.assign(Error('Daily verification safety limit reached.'),{status:429});
   await db.prepare('INSERT INTO integration_budget VALUES (?,1) ON CONFLICT(bucket_key) DO UPDATE SET count=integration_budget.count+1').run(key);
  }
 });
 const verification=await (provider==='emailable'?verifyEmailable(email):verifyEmail(email));
 await transaction(async()=>{
  const state=await getState(req.workspaceId);const lead=state.leads.find(l=>l.id===req.body.leadId);
  if(!lead||lead.email!==email)throw Object.assign(Error('Lead changed while checking. Verification was not saved.'),{status:409});
  lead.emailVerification=verification;await saveState(req.workspaceId,state);await audit(req.user.id,'integration.email_verified');
 });
 res.json({verification,state:await publicState(req.workspaceId,req.user)});
}));
app.post('/api/integrations/tavily/search',workspace,wrap(async(req,res)=>{
 if(!req.user)return res.status(401).json({error:'Sign in required.'});
 if(req.body?.approveProviderCharge!==true)return res.status(400).json({error:'Explicit search credit approval is required.'});
 if(!process.env.TAVILY_API_KEY?.trim())return res.status(503).json({error:'TAVILY_API_KEY is not configured. No provider request was made.'});
 let query,businessName;const day=new Date().toISOString().slice(0,10);
 await transaction(async()=>{
  const state=await getState(req.workspaceId);const lead=state.leads.find(l=>l.id===req.body.leadId);
  if(!lead)throw Object.assign(Error('Lead not found.'),{status:404});
  businessName=lead.name;query=[lead.name,lead.city,lead.country,'official website',lead.phone||''].join(' ').slice(0,300);
  for(const [scope,limit] of [[req.workspaceId,5],['platform',25]]){
   const key=`tavily:${scope}:${day}`;const row=await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(key);
   if(Number(row?.count||0)>=limit)throw Object.assign(Error('Daily web-search safety limit reached.'),{status:429});
   await db.prepare('INSERT INTO integration_budget VALUES (?,1) ON CONFLICT(bucket_key) DO UPDATE SET count=integration_budget.count+1').run(key);
  }
 });
 const result=await searchTavily({query});
 // Search result content is intentionally not stored in CRM, audit or run history.
 res.json({...result,businessName});
}));
app.get('/api/research/status',workspace,(req,res)=>res.json(scoutingStatus()));
app.post('/api/research/run',workspace,wrap(async(req,res)=>{
 if(!req.user)return res.status(401).json({error:'Create an account or sign in to run research. Demo data is never real discovery.'});
 const brief=validateOpenBrief(req.body);
 if(!scoutingStatus().configured)return res.status(503).json({error:'Selected discovery provider is not configured or is disabled.'});
 if(scoutingStatus().requiresCreditApproval&&req.body.approveProviderCharge!==true)return res.status(400).json({error:'Approve up to one Tavily basic search credit per location before scouting.'});
 const id=randomUUID(),createdAt=new Date().toISOString(),today=createdAt.slice(0,10);
 await transaction(async()=>{
  const state=await getState(req.workspaceId);const runs=state.researchRuns||[];
  if(runs.some(r=>r.status==='Running'&&Date.now()-Date.parse(r.createdAt)<90000))throw Object.assign(Error('A research run is already in progress. Wait before starting another.'),{status:409});
  if(runs.filter(r=>r.createdAt.slice(0,10)===today).length>=5)throw Object.assign(Error('Daily workspace research limit reached (5 runs).'),{status:429});
  const budget=await db.prepare('SELECT count FROM research_budget WHERE day=?').get(today);
  if(Number(budget?.count||0)>=25)throw Object.assign(Error('Platform daily research safety limit reached.'),{status:429});
  await db.prepare('INSERT INTO research_budget VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count=research_budget.count+1').run(today);
  state.researchRuns=[{id,...brief,createdAt,status:'Running',candidates:[],warnings:[]},...runs].filter(r=>Date.now()-Date.parse(r.createdAt)<7*86400000).slice(0,35);await saveState(req.workspaceId,state);
 });
 let result;
 try{result=await discoverBusinesses(brief);}catch(error){
  await transaction(async()=>{const state=await getState(req.workspaceId);const run=state.researchRuns.find(r=>r.id===id);if(run){run.status='Failed';run.warnings=[error.message];}await saveState(req.workspaceId,state);});throw error;
 }
 await transaction(async()=>{const state=await getState(req.workspaceId);const index=state.researchRuns.findIndex(r=>r.id===id);if(index!==-1)state.researchRuns[index]={id,...result};state.activity.unshift({text:`Research completed: ${result.candidates.length} discovery records returned in ${brief.locations.length} location(s). No outreach sent.`,time:new Date().toISOString()});await saveState(req.workspaceId,state);});
 res.json(await publicState(req.workspaceId,req.user));
}));
// Explicit paid, source-scoped assessment; no URLs or page text accepted from the browser.
app.post('/api/research/assess',workspace,wrap(async(req,res)=>{
 if(!req.user)return res.status(401).json({error:'Sign in required.'});
 if(req.body.approveProviderCharge!==true||req.body.permissionConfirmed!==true)return res.status(400).json({error:'Approve Firecrawl extraction, Groq processing and permission to process this public page.'});
 if(!process.env.FIRECRAWL_API_KEY?.trim()||!process.env.GROQ_API_KEY?.trim())return res.status(503).json({error:'Source assessment requires configured Firecrawl and Groq providers.'});
 let candidate,run,attempt;
 await transaction(async()=>{
  const state=await getState(req.workspaceId);run=state.researchRuns?.find(r=>r.id===req.body.runId);candidate=run?.candidates?.find(c=>c.id===req.body.candidateId);
  if(!candidate||candidate.recordType!=='search-source'||Date.now()-Date.parse(run.createdAt)>86400000)throw Object.assign(Error('Fresh owned search source not found.'),{status:404});
  if(!safePublicUrl(candidate.sourceUrl))throw Object.assign(Error('Source is not a permitted public HTTPS URL.'),{status:400});
  attempt='assessment:'+run.id+':'+candidate.id;
  if(await db.prepare('SELECT id FROM provider_jobs WHERE id=? AND workspace_id=?').get(attempt,req.workspaceId))throw Object.assign(Error('This source already has an assessment attempt. No automatic retry; inspect its outcome.'),{status:409});
  await consumeBudget('extraction',req.workspaceId);await consumeBudget('ai-assessment',req.workspaceId);
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(attempt,req.workspaceId,'source-assessment','{}','Attempting',new Date().toISOString(),Date.now(),null);
 });
 try{
  const page=await extractPublicPage({url:candidate.sourceUrl,permissionConfirmed:true});
  const proposals=validateSourceAssessment(await assessBusinessSource({markdown:page.markdown,niche:run.niche,location:candidate.location}),page.markdown);
  await transaction(async()=>{
   const state=await getState(req.workspaceId);const current=state.researchRuns?.find(r=>r.id===run.id)?.candidates?.find(c=>c.id===candidate.id);
   if(!current)throw Error('Research source no longer available.');
   current.assessment={status:'Completed',checkedAt:new Date().toISOString(),sourceUrl:candidate.sourceUrl,businesses:proposals,notice:'AI-extracted proposals with literal quotations only. Identity, location fit, contact ownership, trading activity and website absence require review. No leads or outreach were created.'};
   await saveState(req.workspaceId,state);
   await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Completed',JSON.stringify({proposals:proposals.length}),attempt);
  });
  res.json(await publicState(req.workspaceId,req.user));
 }catch(error){await transaction(async()=>{
   await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run('Failed','{"error":"Assessment failed; no automatic retry."}',attempt);
   const state=await getState(req.workspaceId);const current=state.researchRuns?.find(r=>r.id===run.id)?.candidates?.find(c=>c.id===candidate.id);
   if(current){current.assessment={status:'Failed',checkedAt:new Date().toISOString(),sourceUrl:candidate.sourceUrl,businesses:[],notice:'Assessment failed or its outcome is uncertain. No proposals saved. No automatic retry; provider credits may have been consumed.'};await saveState(req.workspaceId,state);}
  });throw Object.assign(Error(error.status?error.message:'Assessment failed validation. No automatic retry.'),{status:error.status||502});}
}));
const text=(s,max=150)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const stages=['New','Qualified','Contacted','Replied','Meeting','Won','Do not contact'];
app.post('/api/action',workspace,async(req,res,next)=>{
 try{
 const {type,payload:p}=req.body||{};
 if(!text(type,30)||!p||typeof p!=='object'||Array.isArray(p))fail('Valid action and payload required');
 await transaction(async()=>{
 const state=await getState(req.workspaceId);const log=text=>state.activity.unshift({text,time:new Date().toISOString()});
 const findLead=id=>{const l=state.leads.find(l=>l.id===id);if(!l)fail('Lead not found',404);return l;};
 if(type==='lead-status'){
  if(!stages.includes(p.status))fail('Invalid status');const lead=findLead(p.id);
  if(p.status==='Do not contact')await claim(req.workspaceId,lead,true);
  else if(['Contacted','Replied','Meeting','Won'].includes(p.status))await claim(req.workspaceId,lead);
  lead.status=p.status;log(`${lead.name} moved to ${p.status}.${p.status==='Do not contact'?' Global suppression recorded.':''}`);
 }
 else if(type==='claim') {const lead=findLead(p.id);if(lead.status==='Do not contact')fail('Contact is suppressed',409);await claim(req.workspaceId,lead);log(`Outreach reserved for ${lead.name}. No message sent.`);}
 else if(type==='research-import'){
  const run=state.researchRuns?.find(r=>r.id===p.runId);const candidate=run?.candidates?.find(c=>c.id===p.candidateId);
  if(!candidate||Date.now()-Date.parse(run.createdAt)>86400000)fail('Research result expired or not found. Run a fresh search.',404);
  if(candidate.recordType==='search-source'){
   const proposal=Number.isInteger(p.proposalIndex)?candidate.assessment?.businesses?.[p.proposalIndex]:null;
   if(candidate.assessment?.status!=='Completed'||!proposal?.name||!proposal.location||!proposal.email)fail('A source-backed business name, location and email are required before intake.',409);
   if(p.identityReviewed!==true||p.locationReviewed!==true||p.publicContactConfirmed!==true)fail('Review business identity, niche/location fit and public contact association before intake.');
   const lead={id:randomUUID(),sourcePlaceId:`${candidate.id}:business:${p.proposalIndex}`,name:proposal.name.value,city:proposal.location.value,country:candidate.location.split(',').slice(-1)[0].trim(),category:run.niche,email:proposal.email.value.toLowerCase(),website:proposal.website?.value||'',websiteStatus:proposal.website?'Has website':'Unknown',source:'Source assessment — reviewed intake',sourceUrl:candidate.sourceUrl,evidence:proposal,reason:'Human-reviewed intake from a quoted source assessment. Activity and website opportunity still need independent verification.',initials:proposal.name.value.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase(),color:'green',flag:'🌐',status:'New',qualified:false,score:0,rating:0,reviews:0,activity:'Not verified',createdAt:new Date().toISOString()};
   if(state.leads.some(l=>identities(l).some(k=>identities(lead).includes(k))))fail('This business or contact is already in your workspace',409);
   state.leads.unshift(lead);log(`${lead.name} saved as New from reviewed source evidence. No qualification, reservation or outreach performed.`);
  }else{
  if(candidate.source!=='OpenStreetMap')fail('Legacy provider imports are disabled pending data-rights review.',409);
  if(!candidate.needsReview||candidate.website)fail('Choose a website-gap candidate with a public contact path.');
  const lead={...candidate,id:randomUUID(),initials:candidate.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase(),color:'green',flag:'🌐',status:'New'};
  if(state.leads.some(l=>identities(l).some(k=>identities(lead).includes(k))))fail('This business is already in your workspace',409);
  state.leads.unshift(lead);log(`${lead.name} saved for review from OpenStreetMap. Activity, website absence and buyer fit are unverified.`);
  }
 }
 else if(type==='lead-add'){
  if(!text(p.name)||!text(p.city)||!text(p.category)||!text(p.country,80)||!validEmail(p.email)||!text(p.sourceUrl,2000)||!text(p.reason,2000)||!['Unknown','No website found','Social / directory only','Has website'].includes(p.websiteStatus))fail('Complete business details, public contact, research source, and website status');
  let url;try{url=new URL(p.sourceUrl);if(!['https:','http:'].includes(url.protocol))fail('Use an HTTP(S) research source');}catch{fail('Use an HTTP(S) research source');}
  if(p.publicContactConfirmed!==true)fail('Confirm this is a public business contact');
  const flags={UAE:'🇦🇪',USA:'🇺🇸',UK:'🇬🇧',Canada:'🇨🇦',Australia:'🇦🇺'};
  const lead={id:randomUUID(),name:p.name.trim(),category:p.category.trim(),city:p.city.trim(),country:p.country.trim(),email:p.email.trim().toLowerCase(),sourceUrl:url.href,reason:p.reason.trim(),websiteStatus:p.websiteStatus,initials:p.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase(),flag:flags[p.country]||'🌐',color:'green',status:'New',score:0,rating:0,reviews:0,activity:'Not verified',source:'Manual research',createdAt:new Date().toISOString()};
  if(state.leads.some(l=>identities(l).some(k=>identities(lead).includes(k))))fail('This business or contact is already in your workspace',409);
  // No contact reservation at intake: availability is checked again atomically when drafting or claiming.
  state.leads.unshift(lead);log(`${lead.name} added from manual research. Qualification requires review.`);
 }
 else if(type==='job'){
  if(!text(p.name,100)||!text(p.location,100)||!text(p.niche,100)||!['Daily','Weekdays','Once'].includes(p.frequency)||typeof p.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)||!text(p.timezone,80))fail('Complete a valid scouting brief');
  try{new Intl.DateTimeFormat('en',{timeZone:p.timezone});}catch{fail('Use a valid IANA time zone');}
  state.jobs.unshift({id:randomUUID(),name:p.name.trim(),location:p.location.trim(),niche:p.niche.trim(),frequency:p.frequency,time:p.time,timezone:p.timezone,status:'Needs provider'});log(`Scouting brief “${p.name}” saved. Waiting for a discovery provider.`);
 }
 else if(type==='draft'){
  const lead=findLead(p.leadId);if(!validEmail(lead.email)||lead.status==='Do not contact'||!text(p.body,20000)||!text(p.subject,180))fail('Valid draft and unsuppressed lead required');
  await claim(req.workspaceId,lead);state.drafts.unshift({id:randomUUID(),leadId:lead.id,subject:p.subject.trim(),body:p.body.trim(),createdAt:new Date().toISOString(),status:'Draft'});log(`Outreach draft saved for ${lead.name}. Contact reserved. Nothing sent.`);
 }
 else if(type==='settings'){
  if(!text(p.name,100)||!Number.isInteger(Number(p.dailyLimit))||Number(p.dailyLimit)<1||Number(p.dailyLimit)>100)fail('Use a workspace name and daily limit between 1 and 100');
  state.settings={name:p.name.trim(),dailyLimit:Number(p.dailyLimit),approval:true};
 }
 else fail('Unknown action');
 state.activity=state.activity.slice(0,1000);await saveState(req.workspaceId,state);await audit(req.user?.id||'demo',`workspace.${type}`);
 });
 res.json(await publicState(req.workspaceId,req.user));
 }catch(e){next(e);}
});
providerRoutes(app);
app.use('/api',(_,res)=>res.status(404).json({error:'API route not found'}));
app.use((err,req,res,next)=>{const status=err.status||500;if(status===500)console.error('Request failed:',err.message);res.status(status).json({error:status===500?'An internal error occurred':err.message});});
