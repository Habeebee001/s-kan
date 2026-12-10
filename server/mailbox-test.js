import {createHash} from 'node:crypto';
import {db,transaction,audit} from './store.js';
import {nylasRequest} from './integrations.js';
import {consumeBudget} from './provider-routes.js';
// Explicit operator opt-in. Never reachable through a public HTTP route.
// This is a connection test to the configured owner, not prospect outreach.
export async function sendOwnerMailboxTest({env=process.env,fetchImpl=fetch}={}){
 if(env.SOKAN_MAILBOX_TEST!=='true'||env.SOKAN_MULTI_USER_ENABLED==='true'||env.OUTREACH_SENDING_ENABLED==='true')throw Error('Mailbox test requires explicit approval, owner-only mode and prospect sending disabled.');
 const recipient=env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
 const sender=env.SOKAN_MAILBOX_TEST_SENDER?.trim().toLowerCase();
 if(!recipient||!sender||sender===recipient||sender!==env.SOKAN_MAILBOX_RECOVERY_EMAIL?.trim().toLowerCase())throw Error('Test sender must match the specifically approved mailbox; recipient must be the configured owner.');
 let mailbox,owner,id,already;
 await transaction(async()=>{
  owner=await db.prepare('SELECT id,workspace_id FROM users WHERE email=?').get(recipient);
  if(!owner)throw Error('Owner account not found.');
  const boxes=await db.prepare('SELECT * FROM provider_connections WHERE workspace_id=? AND LOWER(email)=? AND enabled=1').all(owner.workspace_id,sender);
  if(boxes.length!==1)throw Error('Exactly one enabled sender mailbox must be linked to the owner workspace. No email sent.');
  mailbox=boxes[0];
  id='mailbox-test-'+createHash('sha256').update(`${owner.workspace_id}:${sender}:${recipient}:v1`).digest('hex').slice(0,32);
  already=await db.prepare('SELECT status FROM provider_deliveries WHERE id=?').get(id);
  if(already)return;
  await consumeBudget(`mailbox-send:${mailbox.id}`,owner.workspace_id,Number(mailbox.daily_limit),100);
  await consumeBudget('all-mailbox-send',owner.workspace_id,25,100);
  await db.prepare('INSERT INTO provider_deliveries VALUES (?,?,?,?,?)').run(id,owner.workspace_id,id,'Attempting',new Date().toISOString());
  await audit(owner.id,'mailbox.test_attempted');
 });
 if(already)return {status:already.status,alreadyAttempted:true};
 try{
  const result=await nylasRequest(`/v3/grants/${encodeURIComponent(mailbox.grant_id)}/messages/send`,{method:'POST',body:{subject:'Sōkan mailbox connection test',body:'<p>This is the single mailbox connection test you approved in Sōkan.</p><p>Please reply with: Sokan test received.</p><p>No prospect outreach has been enabled.</p><p>Jamal<br>Zelvani Digital</p>',to:[{email:recipient}]}},{env,fetchImpl});
  if(!result.data?.id)throw Error('Provider did not confirm a message ID.');
  await transaction(async()=>{
   await db.prepare('UPDATE provider_deliveries SET status=? WHERE id=?').run('Sent',id);
   await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(id,owner.workspace_id,'mailbox-test','{}','Sent',new Date().toISOString(),Date.now(),JSON.stringify({messageId:result.data.id,threadId:result.data.thread_id||null,mailboxId:mailbox.id}));
   await audit(owner.id,'mailbox.test_sent');
  });
  return {status:'Sent',alreadyAttempted:false};
 }catch{
  await db.prepare('UPDATE provider_deliveries SET status=? WHERE id=?').run('Uncertain — inspect mailbox; no retry',id);
  return {status:'Uncertain — inspect mailbox; no retry',alreadyAttempted:false};
 }
}
