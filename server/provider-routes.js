import express from 'express';
import {ownerProfileFor} from './owner-profile.js';
import {randomUUID,randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {db,transaction,getState,saveState,claim,registryStatus} from './store.js';
import {workspace,validEmail} from './auth.js';
import {extractPublicPage,suggestProviderDraft,nylasRequest,nylasHost} from './integrations.js';
import {enqueueResearch} from './provider-jobs.js';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const hash=s=>createHash('sha256').update(s).digest('hex');
export async function consumeBudget(kind,workspaceId,limit=5,platformLimit=25){
 const day=new Date().toISOString().slice(0,10);
 // Called inside the operation's transaction, never recursively nests transactions.
 for(const [scope,max] of [[workspaceId,limit],['platform',platformLimit]]){
  const key=`${kind}:${scope}:${day}`;const row=await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(key);
  if(Number(row?.count||0)>=max)fail('Daily provider safety limit reached.',429);
  await db.prepare('INSERT INTO integration_budget VALUES (?,1) ON CONFLICT(bucket_key) DO UPDATE SET count=integration_budget.count+1').run(key);
 }
}
function privateOnly(req,res,next){if(!req.user)return res.status(401).json({error:'Sign in required.'});next();}
function approval(req){if(req.body?.approveProviderCharge!==true)fail('Explicit provider credit approval is required.');}
async function ownedLead(req){const state=await getState(req.workspaceId);const lead=state.leads.find(l=>l.id===req.body?.leadId);if(!lead)fail('Lead not found.',404);return lead;}
export function providerRoutes(app){
 app.post('/api/integrations/firecrawl/extract',workspace,privateOnly,wrap(async(req,res)=>{
  approval(req);if(req.body.permissionConfirmed!==true)fail('Confirm you have permission to process this public page.');
  if(!process.env.FIRECRAWL_API_KEY?.trim())fail('Firecrawl is not configured by the operator.',503);
  let url;await transaction(async()=>{const lead=await ownedLead(req);url=lead.sourceUrl;if(!url)fail('This lead has no sourced public page.');await consumeBudget('extraction',req.workspaceId);});
  // Never accepts a client-supplied extraction URL; result stays transient.
  res.json(await extractPublicPage({url,permissionConfirmed:true}));
 }));
 app.post('/api/integrations/ai/suggest',workspace,privateOnly,wrap(async(req,res)=>{
  approval(req);if(!['groq','mistral'].includes(req.body.provider))fail('Choose Groq or Mistral.');
  if(!process.env[req.body.provider==='groq'?'GROQ_API_KEY':'MISTRAL_API_KEY']?.trim())fail('The selected AI provider is not configured by the operator.',503);
  let lead;await transaction(async()=>{lead=await ownedLead(req);if(lead.status==='Do not contact'||['Suppressed','Unavailable'].includes(await registryStatus(req.workspaceId,lead)))fail('This prospect is unavailable for outreach.',409);await consumeBudget('ai-suggestion',req.workspaceId);});
  // Facts come from the owned CRM record. No invented activity/website claims or
  // untrusted search snippets are silently converted into durable evidence.
  const evidence=[{id:'business',fact:`Business name: ${lead.name}. Location: ${lead.city||'unknown'}, ${lead.country||'unknown'}. Category: ${lead.category||'unspecified'}.` }];
  const profile=ownerProfileFor(req.user);
  if(profile)evidence.push({id:'sender-offer',fact:`Sender: ${profile.signatureName||''} at ${profile.businessName||''}. Website-design offer: ${profile.offer||''}. CTA: ${profile.defaultCta||''}. No prospect-specific demo has been verified. Never claim one was prepared.`});
  res.json(await suggestProviderDraft({provider:req.body.provider,businessName:lead.name,evidence}));
 }));
 app.get('/api/integrations/nylas/mailboxes',workspace,privateOnly,wrap(async(req,res)=>{
  const rows=await db.prepare('SELECT id,email,daily_limit,enabled FROM provider_connections WHERE workspace_id=?').all(req.workspaceId);res.json({mailboxes:rows});
 }));
 app.post('/api/integrations/nylas/connect',workspace,privateOnly,wrap(async(req,res)=>{
  const clientId=process.env.NYLAS_CLIENT_ID,redirectUri=process.env.NYLAS_REDIRECT_URI;
  if(!process.env.NYLAS_API_KEY||!clientId||!redirectUri)fail('Mailbox authorization needs the Nylas application client ID and registered callback URL configured by the operator.',503);
  const redirect=new URL(redirectUri);if(redirect.protocol!=='https:'||redirect.pathname!=='/api/integrations/nylas/callback')fail('Operator callback configuration is invalid.',503);
  const state=randomBytes(32).toString('hex');
  await db.prepare('DELETE FROM oauth_states WHERE expires_at<?').run(Date.now());
  await db.prepare('INSERT INTO oauth_states VALUES (?,?,?,?)').run(hash(state),req.user.id,req.workspaceId,Date.now()+10*60000);
  const url=new URL('/v3/connect/auth',nylasHost());url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',access_type:'offline',state});
  res.json({url:url.href});
 }));
 app.get('/api/integrations/nylas/callback',privateOnly,wrap(async(req,res)=>{
  if(typeof req.query.state!=='string'||!/^[a-f0-9]{64}$/.test(req.query.state)||typeof req.query.code!=='string'||req.query.code.length>4096)fail('Invalid mailbox authorization response.');
  let row;await transaction(async()=>{row=await db.prepare('SELECT * FROM oauth_states WHERE state_hash=?').get(hash(req.query.state));if(!row||row.user_id!==req.user.id||Number(row.expires_at)<Date.now())fail('Mailbox authorization expired or belongs to another user.',403);await db.prepare('DELETE FROM oauth_states WHERE state_hash=?').run(hash(req.query.state));});
  const data=await nylasRequest('/v3/connect/token',{method:'POST',body:{client_id:process.env.NYLAS_CLIENT_ID,client_secret:process.env.NYLAS_API_KEY,grant_type:'authorization_code',code:req.query.code,redirect_uri:process.env.NYLAS_REDIRECT_URI}});
  if(typeof data.grant_id!=='string'||!validEmail(data.email))fail('Mailbox provider returned an invalid grant.',502);
  // A grant cannot be attached to two workspaces. OAuth, not an arbitrary grant ID,
  // is the only browser-facing way to create this server-side ownership mapping.
  await transaction(async()=>{const existing=await db.prepare('SELECT workspace_id FROM provider_connections WHERE grant_id=?').get(data.grant_id);if(existing&&existing.workspace_id!==row.workspace_id)fail('Mailbox already belongs to another workspace.',409);if(!existing)await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run(randomUUID(),row.workspace_id,data.grant_id,data.email,10);});
  res.redirect('/?mailbox=connected');
 }));
 app.post('/api/integrations/nylas/settings',workspace,privateOnly,wrap(async(req,res)=>{
  if(!Number.isInteger(req.body.dailyLimit)||req.body.dailyLimit<1||req.body.dailyLimit>25||typeof req.body.enabled!=='boolean')fail('Choose a daily limit from 1–25 and enabled state.');
  const mailbox=await db.prepare('SELECT id FROM provider_connections WHERE id=? AND workspace_id=?').get(req.body.mailboxId,req.workspaceId);if(!mailbox)fail('Mailbox not found.',404);
  await db.prepare('UPDATE provider_connections SET daily_limit=?,enabled=? WHERE id=? AND workspace_id=?').run(req.body.dailyLimit,req.body.enabled?1:0,mailbox.id,req.workspaceId);res.json({ok:true});
 }));
 app.post('/api/integrations/nylas/replies',workspace,privateOnly,wrap(async(req,res)=>{
  approval(req);let mailbox;
  await transaction(async()=>{mailbox=await db.prepare('SELECT * FROM provider_connections WHERE id=? AND workspace_id=? AND enabled=1').get(req.body.mailboxId,req.workspaceId);if(!mailbox)fail('Mailbox not found.',404);await consumeBudget('reply-sync',req.workspaceId,10,50);});
  const result=await nylasRequest(`/v3/grants/${encodeURIComponent(mailbox.grant_id)}/messages?limit=20`);
  if(!Array.isArray(result.data))fail('Mailbox returned an invalid response.',502);
  const state=await getState(req.workspaceId);const contacts=new Set(state.leads.map(l=>l.email?.toLowerCase()).filter(Boolean));
  // Display only messages whose sender is an owned CRM contact. No mailbox bodies
  // are persisted, no arbitrary grant routing, no automatic reply/send action.
  res.json({messages:result.data.filter(m=>m.from?.some(f=>contacts.has(f.email?.toLowerCase()))).map(m=>({id:m.id,subject:String(m.subject||'').slice(0,300),from:m.from?.map(f=>({email:f.email})),date:m.date,snippet:String(m.snippet||'').slice(0,500)}))});
 }));
 app.post('/api/integrations/nylas/send',workspace,privateOnly,wrap(async(req,res)=>{
  if(process.env.OUTREACH_SENDING_ENABLED!=='true')fail('Sending is switched off by the operator. Drafts remain safe to review.',503);
  if(req.body.approveSend!==true||req.body.lawfulBasisConfirmed!==true)fail('Explicit send approval and lawful outreach basis confirmation are required.');
  let mailbox,draft,lead,deliveryId=randomUUID();
  await transaction(async()=>{
   const state=await getState(req.workspaceId);draft=state.drafts.find(d=>d.id===req.body.draftId);if(!draft)fail('Draft not found.',404);
   lead=state.leads.find(l=>l.id===draft.leadId);if(!lead||lead.status==='Do not contact'||!validEmail(lead.email))fail('No available contact on this draft.',409);
   const v=lead.emailVerification;if(!v?.deliverable||v.simulated||Date.now()-Date.parse(v.checkedAt)>7*86400000||!Number.isFinite(Date.parse(v.checkedAt)))fail('A recent live deliverable verification is required.',409);
   const contact=await registryStatus(req.workspaceId,lead);if(['Suppressed','Unavailable'].includes(contact))fail('Prospect is globally suppressed or reserved elsewhere.',409);
   if(await db.prepare('SELECT id FROM provider_deliveries WHERE workspace_id=? AND draft_id=?').get(req.workspaceId,draft.id))fail('This draft already has a send attempt. Check its outcome; it cannot be sent twice.',409);
   mailbox=await db.prepare('SELECT * FROM provider_connections WHERE id=? AND workspace_id=? AND enabled=1').get(req.body.mailboxId,req.workspaceId);if(!mailbox)fail('Enabled mailbox not found.',404);
   await consumeBudget(`mailbox-send:${mailbox.id}`,req.workspaceId,Number(mailbox.daily_limit),100);
   await consumeBudget('all-mailbox-send',req.workspaceId,25,100);await claim(req.workspaceId,lead);
   await db.prepare('INSERT INTO provider_deliveries VALUES (?,?,?,?,?)').run(deliveryId,req.workspaceId,draft.id,'Attempting',new Date().toISOString());
  });
  try{
   const body=draft.body+`\n\nIf you do not wish to hear from us, reply and we will stop contacting you.`;
   const result=await nylasRequest(`/v3/grants/${encodeURIComponent(mailbox.grant_id)}/messages/send`,{method:'POST',body:{subject:draft.subject,body:body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>'),to:[{email:lead.email}]}});
   if(!result.data?.id)fail('Send outcome uncertain. Check the mailbox before doing anything else.',502);
   await transaction(async()=>{await db.prepare('UPDATE provider_deliveries SET status=? WHERE id=?').run('Sent',deliveryId);const state=await getState(req.workspaceId);const d=state.drafts.find(d=>d.id===draft.id);if(d)d.status='Sent';const l=state.leads.find(l=>l.id===lead.id);if(l&&l.status!=='Do not contact')l.status='Contacted';await saveState(req.workspaceId,state);});
   res.json({status:'Sent'});
  }catch(e){await db.prepare('UPDATE provider_deliveries SET status=? WHERE id=?').run('Uncertain — inspect mailbox; no retry',deliveryId);throw e;}
 }));
 app.get('/api/integrations/inngest/jobs',workspace,privateOnly,wrap(async(req,res)=>{res.json({jobs:await db.prepare('SELECT id,status,created_at,run_at,result FROM provider_jobs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 35').all(req.workspaceId)});}));
 app.post('/api/integrations/inngest/schedule',workspace,privateOnly,wrap(async(req,res)=>{
  approval(req);if(!process.env.INNGEST_EVENT_KEY||!process.env.INNGEST_SIGNING_KEY)fail('Job execution is not configured by the operator.',503);
  const job=await enqueueResearch(req.workspaceId,req.body);res.status(201).json({id:job.id,status:'Queued',runAt:job.runAt});
 }));
 app.post('/api/integrations/inngest/cancel',workspace,privateOnly,wrap(async(req,res)=>{
  await transaction(async()=>{const row=await db.prepare('SELECT * FROM provider_jobs WHERE id=? AND workspace_id=?').get(req.body.jobId,req.workspaceId);if(!row)fail('Job not found.',404);if(row.status!=='Queued')fail('Only queued jobs can be cancelled.',409);await db.prepare('UPDATE provider_jobs SET status=? WHERE id=?').run('Cancelled',row.id);});res.json({ok:true});
 }));
}
export function validNylasSignature(raw,signature,secret){
 if(!secret||!Buffer.isBuffer(raw)||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature))return false;
 const expected=createHmac('sha256',secret).update(raw).digest();return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
// Mounted BEFORE JSON, identity and browser CSRF middleware. HMAC is verified on
// exact raw bytes. Webhooks never trust a client workspace ID or store body content.
export function nylasWebhookRoutes(app){
 app.get('/api/webhooks/nylas',(req,res)=>{const c=req.query.challenge;if(typeof c!=='string'||c.length>512)return res.sendStatus(400);res.type('text/plain').send(c);});
 app.post('/api/webhooks/nylas',express.raw({type:'application/json',limit:'100kb'}),wrap(async(req,res)=>{
  if(!validNylasSignature(req.body,req.headers['x-nylas-signature'],process.env.NYLAS_WEBHOOK_SECRET))return res.sendStatus(401);
  let event;try{event=JSON.parse(req.body.toString());}catch{return res.sendStatus(400);}
  if(typeof event.id!=='string'||event.id.length>200)return res.sendStatus(400);
  const grantId=event.data?.object?.grant_id;if(typeof grantId!=='string')return res.sendStatus(200);
  await transaction(async()=>{
   if(await db.prepare('SELECT id FROM provider_webhooks WHERE id=?').get(event.id))return;
   const connection=await db.prepare('SELECT * FROM provider_connections WHERE grant_id=?').get(grantId);if(!connection)return;
   await db.prepare('INSERT INTO provider_webhooks VALUES (?,?)').run(event.id,new Date().toISOString());
   if(event.type==='grant.deleted'||event.type==='grant.expired'){await db.prepare('UPDATE provider_connections SET enabled=0 WHERE id=?').run(connection.id);return;}
   if(event.type==='message.created'){
    const state=await getState(connection.workspace_id);state.activity.unshift({text:'Mailbox activity received. Use reply sync to review messages from your CRM contacts.',time:new Date().toISOString()});state.activity=state.activity.slice(0,1000);await saveState(connection.workspace_id,state);
   }
  });res.sendStatus(200);
 }));
}
