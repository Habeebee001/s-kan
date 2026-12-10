import {randomUUID} from 'node:crypto';
import {db,transaction,audit} from './store.js';
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
// Called ONLY with the grant returned by a fresh, consumed, user-bound OAuth code.
export async function bindAuthorizedMailbox({user,workspaceId,grantId,email},env=process.env){
 const normalized=email.trim().toLowerCase();
 if(workspaceId!==user.workspace_id)fail('Mailbox authorization workspace changed. Start again.',403);
 return transaction(async()=>{
  const existing=await db.prepare('SELECT * FROM provider_connections WHERE grant_id=?').get(grantId);
  if(existing&&existing.workspace_id!==workspaceId){
   const approved=env.SOKAN_MAILBOX_RECOVERY_EMAIL?.trim().toLowerCase();
   const owner=env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
   if(!approved||normalized!==approved||existing.email.trim().toLowerCase()!==approved||!owner||user.email.toLowerCase()!==owner||env.SOKAN_MULTI_USER_ENABLED==='true'||env.OUTREACH_SENDING_ENABLED==='true')fail('Mailbox already belongs to another workspace. Owner-approved recovery and fresh authorization are required.');
   // Keep connection ID and limit; never move CRM data, history or other grants.
   // Recovered mailboxes start disabled and require a deliberate enable action.
   await db.prepare('UPDATE provider_connections SET workspace_id=?,email=?,enabled=0 WHERE id=? AND workspace_id=?').run(workspaceId,normalized,existing.id,existing.workspace_id);
   await audit(user.id,'mailbox.owner_recovered');
   return {recovered:true};
  }
  if(existing&&existing.email.trim().toLowerCase()!==normalized)fail('Mailbox identity changed. Contact the operator.');
  if(!existing)await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run(randomUUID(),workspaceId,grantId,normalized,10);
  return {recovered:false};
 });
}
