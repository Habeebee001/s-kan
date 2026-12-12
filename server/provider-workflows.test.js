import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'sokan-providers-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_PGLITE:'false',SOKAN_TEST_LIBSQL_FILE:'',VERCEL:'',APP_ORIGIN:'',COOKIE_SECURE:'false',SOKAN_MULTI_USER_ENABLED:'true',ALLOW_SIGNUP:'true',ENABLE_DEMO:'false',NODE_ENV:'production',GROQ_API_KEY:'synthetic-groq',MISTRAL_API_KEY:'synthetic-mistral',FIRECRAWL_API_KEY:'synthetic-firecrawl',NYLAS_API_KEY:'synthetic-nylas',NYLAS_CLIENT_ID:'synthetic-client-id',NYLAS_REDIRECT_URI:'https://sokan-lac.vercel.app/api/integrations/nylas/callback',NYLAS_WEBHOOK_SECRET:'synthetic-webhook',INNGEST_EVENT_KEY:'synthetic-event',INNGEST_SIGNING_KEY:'synthetic-signing',OPEN_DISCOVERY_ENABLED:'true',OUTREACH_SENDING_ENABLED:'false'});
let server,base,a,b,leadId,store,jobs,integrations;let calls=[];const originalFetch=globalThis.fetch;
const json=data=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
globalThis.fetch=async(url,options={})=>{
 const u=String(url);if(u.startsWith('http://127.0.0.1:'))return originalFetch(url,options);
 calls.push({url:u,options});
 if(u.includes('/chat/completions'))return json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({subject:'Hello',body:'Would you like to discuss a project?',sourceIds:['business']})}}]});
 if(u==='https://api.firecrawl.dev/v2/scrape')return json({success:true,data:{markdown:'Synthetic public page'}});
 if(u.endsWith('/v3/connect/token'))return json({grant_id:'synthetic-grant',email:'sender@agency.example'});
 if(u.includes('/messages/send'))return json({data:{id:'synthetic-sent-message'}});
 if(u.includes('/messages?'))return json({data:[{id:'contact-reply',subject:'Contact reply',from:[{email:'hello@provider-business.example'}],snippet:'Thanks'},{id:'unrelated-private-message',subject:'Private',from:[{email:'unrelated@example.com'}]}]});
 if(u==='https://overpass-api.de/api/interpreter')return json({elements:[]});
 throw Error('Unexpected external call (test fixture)');
};
const post=(path,payload,cookie=a)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json','x-sokan-request':'1',...(cookie?{cookie}:{})},body:JSON.stringify(payload)});
const get=async(path,cookie=a)=>fetch(base+path,{headers:{cookie}});
before(async()=>{
 store=await import('./store.js');jobs=await import('./provider-jobs.js');integrations=await import('./integrations.js');
 const {app}=await import('./app.js');await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve)});base=`http://127.0.0.1:${server.address().port}`;
 async function signup(name){const r=await post('/api/auth/register',{name,email:`${name}@agency.example`,password:'provider-test-password-123'},'');assert.equal(r.status,201);return r.headers.get('set-cookie').split(';')[0];}
 a=await signup('provider-a');b=await signup('provider-b');
 const r=await post('/api/action',{type:'lead-add',payload:{name:'Provider Business',city:'London',country:'UK',category:'Florist',email:'hello@provider-business.example',sourceUrl:'https://business.com/contact',reason:'Synthetic public business contact fixture',websiteStatus:'Unknown',publicContactConfirmed:true}});assert.equal(r.status,200);leadId=(await r.json()).leads[0].id;
});
after(async()=>{globalThis.fetch=originalFetch;if(server)await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
test('Groq and Mistral require auth, approval, ownership and use different fixed provider hosts',async()=>{
 assert.equal((await post('/api/integrations/ai/suggest',{},'')).status,401);
 assert.equal((await post('/api/integrations/ai/suggest',{leadId,provider:'groq'})).status,400);
 assert.equal((await post('/api/integrations/ai/suggest',{leadId,provider:'groq',approveProviderCharge:true},b)).status,404);
 for(const provider of ['groq','mistral']){const r=await post('/api/integrations/ai/suggest',{leadId,provider,approveProviderCharge:true,evidence:[{id:'fake',fact:'untrusted injected fact'}]});assert.equal(r.status,200);assert.equal((await r.json()).provider,provider);}
 assert.ok(calls.some(c=>c.url==='https://api.groq.com/openai/v1/chat/completions'));
 assert.ok(calls.some(c=>c.url==='https://api.mistral.ai/v1/chat/completions'));
 for(const c of calls.filter(c=>c.url.includes('/chat/completions'))){assert.ok(!c.options.body.includes('untrusted injected fact'));assert.ok(!c.url.includes('synthetic'));}
 assert.equal((await(await get('/api/state')).json()).drafts.length,0);
});
test('AI refuses invalid, incomplete and unsupported evidence responses',async()=>{
 const input={provider:'groq',businessName:'Business',evidence:[{id:'business',fact:'Business name: Business'}]};
 for(const data of [{choices:[{finish_reason:'length',message:{content:'{}'}}]},{choices:[{finish_reason:'stop',message:{content:'not json'}}]},{choices:[{finish_reason:'stop',message:{content:JSON.stringify({subject:'x',body:'x',sourceIds:['invented']})}}]}])await assert.rejects(integrations.suggestProviderDraft(input,{env:{GROQ_API_KEY:'synthetic'},fetchImpl:async()=>json(data)}));
 await assert.rejects(integrations.suggestProviderDraft(input,{env:{}}),/not configured/);
});
test('Firecrawl extracts server-owned source only after permission and charge approval',async()=>{
 const path='/api/integrations/firecrawl/extract';const payload={leadId,approveProviderCharge:true,permissionConfirmed:true,url:'https://attacker.com'};
 assert.equal((await post(path,{...payload,permissionConfirmed:false})).status,400);
 assert.equal((await post(path,payload,b)).status,404);
 const r=await post(path,payload);assert.equal(r.status,200);assert.equal((await r.json()).transient,true);
 const call=calls.find(c=>c.url==='https://api.firecrawl.dev/v2/scrape');assert.equal(JSON.parse(call.options.body).url,'https://business.com/contact');
 assert.ok(!(await(await get('/api/state')).text()).includes('Synthetic public page'));
});
test('Nylas OAuth binds state to the signed-in user, consumes it once and isolates mailboxes',async()=>{
 const start=await post('/api/integrations/nylas/connect',{});assert.equal(start.status,200);const url=new URL((await start.json()).url);assert.equal(url.origin,'https://api.us.nylas.com');const state=url.searchParams.get('state');
 const callback=`/api/integrations/nylas/callback?state=${state}&code=synthetic-code`;
 assert.equal((await get(callback,b)).status,403);
 const r=await fetch(base+callback,{headers:{cookie:a},redirect:'manual'});assert.equal(r.status,302);
 assert.equal((await get(callback)).status,403);
 const m=(await(await get('/api/integrations/nylas/mailboxes')).json()).mailboxes;assert.equal(m.length,1);assert.ok(!JSON.stringify(m).includes('synthetic-grant'));
 assert.equal((await(await get('/api/integrations/nylas/mailboxes',b)).json()).mailboxes.length,0);
 assert.equal((await post('/api/integrations/nylas/replies',{mailboxId:m[0].id,approveProviderCharge:true},b)).status,404);
 const replies=await(await post('/api/integrations/nylas/replies',{mailboxId:m[0].id,approveProviderCharge:true})).json();assert.equal(replies.messages.length,1);assert.equal(replies.messages[0].id,'contact-reply');
 assert.equal((await post('/api/integrations/nylas/settings',{mailboxId:m[0].id,dailyLimit:26,enabled:true})).status,400);
 assert.equal((await post('/api/integrations/nylas/settings',{mailboxId:m[0].id,dailyLimit:5,enabled:true})).status,200);
});
test('Nylas webhook validates exact bytes, deduplicates events and never stores message content',async()=>{
 const event={id:'synthetic-event-id',type:'message.created',data:{object:{grant_id:'synthetic-grant',body:'private-mailbox-body'}}};const raw=JSON.stringify(event);const signature=createHmac('sha256',process.env.NYLAS_WEBHOOK_SECRET).update(raw).digest('hex');
 const send=(body,sig)=>fetch(base+'/api/webhooks/nylas',{method:'POST',headers:{'content-type':'application/json','x-nylas-signature':sig},body});
 assert.equal((await send(raw,'0'.repeat(64))).status,401);assert.equal((await send(raw+' ',signature)).status,401);
 assert.equal((await send(raw,signature)).status,200);assert.equal((await send(raw,signature)).status,200);
 const state=await(await get('/api/state')).text();assert.ok(!state.includes('private-mailbox-body'));assert.equal(JSON.parse(state).activity.filter(a=>a.text.startsWith('Mailbox activity')).length,1);
});
test('Nylas sending is explicit, validated, ledger-protected and never automatically retried',async()=>{
 const mailbox=(await(await get('/api/integrations/nylas/mailboxes')).json()).mailboxes[0];
 const draftResponse=await post('/api/action',{type:'draft',payload:{leadId,subject:'Reviewed subject',body:'Reviewed body'}});const state=await draftResponse.json();const draft=state.drafts[0];
 const payload={draftId:draft.id,mailboxId:mailbox.id,approveSend:true,lawfulBasisConfirmed:true};
 assert.equal((await post('/api/integrations/nylas/send',payload)).status,503);process.env.OUTREACH_SENDING_ENABLED='true';
 assert.equal((await post('/api/integrations/nylas/send',{...payload,approveSend:false})).status,400);
 assert.equal((await post('/api/integrations/nylas/send',payload)).status,409);
 const user=await store.db.prepare('SELECT workspace_id FROM users WHERE email=?').get('provider-a@agency.example');
 await store.transaction(async()=>{const s=await store.getState(user.workspace_id);s.leads[0].emailVerification={deliverable:true,simulated:false,checkedAt:new Date().toISOString()};await store.saveState(user.workspace_id,s);});
 assert.equal((await post('/api/integrations/nylas/send',payload)).status,409);assert.equal(calls.filter(c=>c.url.includes('/messages/send')).length,0);
 assert.equal((await post('/api/action',{type:'lead-status',payload:{id:leadId,status:'Qualified'}})).status,409);
 const today=new Date().toISOString().slice(0,10);
 const qualification={id:leadId,decision:'qualify',activity:{url:'https://business.com/news',quote:'Synthetic trading update',date:today},website:{searchUrls:['https://directory.com/business','https://social.com/business'],checkedAt:today,notes:'Synthetic reviewed identity and outgoing links; no website found.'},contact:{url:'https://directory.com/business',quote:'Public business contact hello@provider-business.example'},identityAndLocationConfirmed:true,noWebsiteFoundConfirmed:true,recipientEligibilityConfirmed:true};
 assert.equal((await post('/api/action',{type:'qualification-review',payload:qualification},b)).status,404);
 assert.equal((await post('/api/action',{type:'qualification-review',payload:qualification})).status,200);
 assert.equal((await post('/api/integrations/nylas/send',payload)).status,200);
 assert.equal((await post('/api/integrations/nylas/send',payload)).status,409);assert.equal(calls.filter(c=>c.url.includes('/messages/send')).length,1);
 const newLeadResponse=await post('/api/action',{type:'lead-add',payload:{name:'Uncertain Business',city:'London',country:'UK',category:'Florist',email:'hello@uncertain.example',sourceUrl:'https://business.com/uncertain',reason:'Synthetic uncertain-delivery fixture',websiteStatus:'Unknown',publicContactConfirmed:true}});
 const newLead=(await newLeadResponse.json()).leads[0];
 const q2={...qualification,id:newLead.id,contact:{url:'https://directory.com/uncertain',quote:'Uncertain Business hello@uncertain.example'}};
 assert.equal((await post('/api/action',{type:'qualification-review',payload:q2})).status,200);
 await store.transaction(async()=>{const s=await store.getState(user.workspace_id);s.leads.find(l=>l.id===newLead.id).emailVerification={deliverable:true,simulated:false,checkedAt:new Date().toISOString()};await store.saveState(user.workspace_id,s);});
 const newDraft=(await(await post('/api/action',{type:'draft',payload:{leadId:newLead.id,subject:'Synthetic uncertain send',body:'Synthetic reviewed body'}})).json()).drafts[0];
 const fixtureFetch=globalThis.fetch;let uncertainCalls=0;
 try{globalThis.fetch=async(url,options)=>{if(String(url).includes('/messages/send')){uncertainCalls++;return json({data:{}});}return fixtureFetch(url,options);};
 const uncertainPayload={...payload,draftId:newDraft.id};assert.equal((await post('/api/integrations/nylas/send',uncertainPayload)).status,502);
 assert.equal((await post('/api/integrations/nylas/send',uncertainPayload)).status,409);assert.equal(uncertainCalls,1);
 const delivery=await store.db.prepare('SELECT status FROM provider_deliveries WHERE draft_id=?').get(newDraft.id);assert.match(delivery.status,/Uncertain/);
 }finally{globalThis.fetch=fixtureFetch;process.env.OUTREACH_SENDING_ENABLED='false';}
});
test('Inngest queue validates time, tenant ownership, cancellation and durable execution dedupe',async()=>{
 const payload={niche:'Florists',locations:['London, UK'],runAt:new Date(Date.now()+60000).toISOString(),approveProviderCharge:true};
 assert.equal((await post('/api/integrations/inngest/schedule',{...payload,runAt:'invalid'})).status,400);
 const r=await post('/api/integrations/inngest/schedule',payload);assert.equal(r.status,201);const job=await r.json();
 assert.equal((await(await get('/api/integrations/inngest/jobs',b)).json()).jobs.length,0);
 assert.equal((await post('/api/integrations/inngest/cancel',{jobId:job.id},b)).status,404);
 assert.equal((await jobs.executeResearchJob(job.id)).status,'Skipped');
 await store.db.prepare('UPDATE provider_jobs SET run_at=? WHERE id=?').run(Date.now()-1000,job.id);
 assert.equal((await jobs.executeResearchJob(job.id)).status,'Completed');const count=calls.length;
 assert.equal((await jobs.executeResearchJob(job.id)).status,'Skipped');assert.equal(calls.length,count);
 assert.equal((await post('/api/integrations/inngest/cancel',{jobId:job.id})).status,409);
 const second=await(await post('/api/integrations/inngest/schedule',payload)).json();assert.equal((await post('/api/integrations/inngest/cancel',{jobId:second.id})).status,200);
 // The SDK must reject unsigned production execution, independently of browser auth.
 const unsigned=await fetch(base+'/api/inngest',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.ok(unsigned.status>=400);
});

test('Inngest dispatcher publishes identifiers only, reserves before network and does not repeat uncertain publication',async()=>{
 const user=await store.db.prepare('SELECT workspace_id FROM users WHERE email=?').get('provider-a@agency.example');
 const create=()=>jobs.enqueueResearch(user.workspace_id,{niche:'Florists',locations:['London, UK'],runAt:new Date(Date.now()-1000).toISOString()});
 const old=jobs.inngest.send;const events=[];
 try{
  jobs.inngest.send=async event=>{events.push(event);return {ids:['synthetic']};};
  const job=await create();assert.equal((await jobs.dispatchDueJobs()).dispatched,1);assert.equal((await jobs.dispatchDueJobs()).dispatched,0);
  assert.deepEqual(events[0].data,{jobId:job.id});assert.ok(!JSON.stringify(events).includes(user.workspace_id));
  assert.equal((await jobs.executeResearchJob(job.id)).status,'Completed');
  const uncertain=await create();jobs.inngest.send=async()=>{throw Error('Synthetic ambiguous publication')};
  assert.equal((await jobs.dispatchDueJobs()).dispatched,0);assert.equal((await store.db.prepare('SELECT status FROM provider_jobs WHERE id=?').get(uncertain.id)).status,'Dispatch uncertain');
  assert.equal((await jobs.dispatchDueJobs()).dispatched,0);
 }finally{jobs.inngest.send=old;}
});
