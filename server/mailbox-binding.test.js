import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'sokan-recovery-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_PGLITE:'false',SOKAN_TEST_LIBSQL_FILE:'',VERCEL:''});
const {db}=await import('./store.js');
const {bindAuthorizedMailbox}=await import('./mailbox-binding.js');
const user={id:'owner-user',email:'owner@example.com',workspace_id:'owner-workspace'};
const env={SOKAN_OWNER_EMAIL:user.email,SOKAN_MAILBOX_RECOVERY_EMAIL:'sender@example.com',SOKAN_MULTI_USER_ENABLED:'false',OUTREACH_SENDING_ENABLED:'false'};
const input={user,workspaceId:user.workspace_id,grantId:'verified-grant',email:'sender@example.com'};
test('recovery is scoped to approved address, configured owner, matching workspace and disabled sending',async()=>{
 try{
  await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run('one','old','verified-grant','sender@example.com',7);
  await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run('two','old','other-grant','other@example.com',10);
  for(const override of [{SOKAN_MAILBOX_RECOVERY_EMAIL:''},{SOKAN_MAILBOX_RECOVERY_EMAIL:'other@example.com'},{SOKAN_OWNER_EMAIL:'someone@example.com'},{SOKAN_MULTI_USER_ENABLED:'true'},{OUTREACH_SENDING_ENABLED:'true'}])await assert.rejects(bindAuthorizedMailbox(input,{...env,...override}),/another workspace/);
  await assert.rejects(bindAuthorizedMailbox({...input,email:'other@example.com'},env),/another workspace/);
  await assert.rejects(bindAuthorizedMailbox({...input,workspaceId:'injected'},env),/workspace changed/);
  assert.equal((await bindAuthorizedMailbox(input,env)).recovered,true);
  const moved=await db.prepare('SELECT * FROM provider_connections WHERE id=?').get('one');assert.equal(moved.workspace_id,user.workspace_id);assert.equal(moved.enabled,0);assert.equal(moved.daily_limit,7);
  assert.equal((await db.prepare('SELECT workspace_id FROM provider_connections WHERE id=?').get('two')).workspace_id,'old');
  assert.equal((await bindAuthorizedMailbox(input,env)).recovered,false);
  assert.equal((await db.prepare('SELECT enabled FROM provider_connections WHERE id=?').get('one')).enabled,0);
  assert.equal(Number((await db.prepare("SELECT COUNT(*) AS count FROM security_audit WHERE event='mailbox.owner_recovered'").get()).count),1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
