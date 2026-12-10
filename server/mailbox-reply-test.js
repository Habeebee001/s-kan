import {db,transaction} from './store.js';
import {nylasRequest} from './integrations.js';
import {consumeBudget} from './provider-routes.js';
// Read-only, thread-scoped verification. Never fetches inbox-wide messages.
export async function checkOwnerTestReply({env=process.env,fetchImpl=fetch}={}){
 if(env.SOKAN_MAILBOX_REPLY_CHECK!=='true'||env.SOKAN_MULTI_USER_ENABLED==='true'||env.OUTREACH_SENDING_ENABLED==='true')throw Error('Reply check requires explicit approval and owner-only, sending-disabled mode.');
 const email=env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
 const owner=await db.prepare('SELECT workspace_id FROM users WHERE email=?').get(email);
 if(!owner)throw Error('Owner not found.');
 const jobs=await db.prepare("SELECT * FROM provider_jobs WHERE workspace_id=? AND kind='mailbox-test' AND status='Sent'").all(owner.workspace_id);
 if(jobs.length!==1)throw Error('Exactly one sent connection test required.');
 const job=jobs[0],saved=JSON.parse(job.result);
 const mailbox=await db.prepare('SELECT * FROM provider_connections WHERE id=? AND workspace_id=? AND enabled=1').get(saved.mailboxId,owner.workspace_id);
 if(!mailbox||!saved.messageId)throw Error('Owned test mailbox or message unavailable.');
 await transaction(async()=>{await consumeBudget('reply-sync',owner.workspace_id,10,50);});
 const base=`/v3/grants/${encodeURIComponent(mailbox.grant_id)}`;
 let threadId=saved.threadId;
 if(!threadId){const message=await nylasRequest(`${base}/messages/${encodeURIComponent(saved.messageId)}`,{},{env,fetchImpl});threadId=message.data?.thread_id;}
 if(typeof threadId!=='string'||!threadId)throw Error('Test thread unavailable; no inbox scan performed.');
 const result=await nylasRequest(`${base}/messages?${new URLSearchParams({thread_id:threadId,limit:'20'})}`,{},{env,fetchImpl});
 if(!Array.isArray(result.data))throw Error('Invalid provider response.');
 const found=result.data.some(m=>m.id!==saved.messageId&&m.thread_id===threadId&&Number(m.date)>=Math.floor(Date.parse(job.created_at)/1000)&&m.from?.some(f=>f.email?.toLowerCase()===email)&&m.to?.some(t=>t.email?.toLowerCase()===mailbox.email.toLowerCase()));
 // Do not store or log message bodies, subjects, snippets or sender identifiers.
 const verification={replyDetected:found,checkedAt:new Date().toISOString(),scope:'owner-connection-test-thread',limited:Boolean(result.next_cursor)};
 await db.prepare('UPDATE provider_jobs SET result=? WHERE id=? AND workspace_id=?').run(JSON.stringify({...saved,replyVerification:verification}),job.id,owner.workspace_id);
 return verification;
}
