import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'sokan-mail-test-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_PGLITE:'false',SOKAN_TEST_LIBSQL_FILE:'',VERCEL:''});
const {createAccount}=await import('./auth.js');
const {db}=await import('./store.js');
const {sendOwnerMailboxTest}=await import('./mailbox-test.js');
const env={SOKAN_MAILBOX_TEST:'true',SOKAN_OWNER_EMAIL:'owner@example.com',SOKAN_MAILBOX_TEST_SENDER:'sender@example.com',SOKAN_MAILBOX_RECOVERY_EMAIL:'sender@example.com',SOKAN_MULTI_USER_ENABLED:'false',OUTREACH_SENDING_ENABLED:'false',NYLAS_API_KEY:'synthetic',NYLAS_REGION:'us'};
test('one approved owner test requires an enabled owned sender, fixes recipient and never resends',async()=>{
 try{
  const owner=await createAccount({name:'Synthetic',email:env.SOKAN_OWNER_EMAIL,password:'synthetic-password-123'});
  let calls=0;
  const fetchImpl=async(url,options)=>{calls++;assert.match(url,/verified-grant/);const body=JSON.parse(options.body);assert.deepEqual(body.to,[{email:env.SOKAN_OWNER_EMAIL}]);return new Response(JSON.stringify({data:{id:'sent-id'}}),{status:200,headers:{'content-type':'application/json'}});};
  for(const patch of [{SOKAN_MAILBOX_TEST:'false'},{OUTREACH_SENDING_ENABLED:'true'},{SOKAN_MULTI_USER_ENABLED:'true'},{SOKAN_MAILBOX_TEST_SENDER:'unapproved@example.com'}])await assert.rejects(sendOwnerMailboxTest({env:{...env,...patch},fetchImpl}));
  await assert.rejects(sendOwnerMailboxTest({env,fetchImpl}),/enabled sender/);
  await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run('mailbox',owner.workspace_id,'verified-grant','sender@example.com',10);
  assert.deepEqual(await sendOwnerMailboxTest({env,fetchImpl}),{status:'Sent',alreadyAttempted:false});
  assert.deepEqual(await sendOwnerMailboxTest({env,fetchImpl}),{status:'Sent',alreadyAttempted:true});assert.equal(calls,1);
  assert.equal((await db.prepare('SELECT kind FROM provider_jobs').get()).kind,'mailbox-test');
  const {checkOwnerTestReply}=await import('./mailbox-reply-test.js');
  await assert.rejects(checkOwnerTestReply({env,fetchImpl}),/explicit approval/);
  const readEnv={...env,SOKAN_MAILBOX_REPLY_CHECK:'true'};let reads=0;
  const readFetch=async(url,options)=>{reads++;assert.equal(options.method,'GET');assert.match(url,/verified-grant/);return Response.json({data:url.includes('?')?[{id:'reply-id',thread_id:'test-thread',date:Math.floor(Date.now()/1000),from:[{email:env.SOKAN_OWNER_EMAIL}],to:[{email:env.SOKAN_MAILBOX_TEST_SENDER}]}]:{thread_id:'test-thread'}});};
  assert.equal((await checkOwnerTestReply({env:readEnv,fetchImpl:readFetch})).replyDetected,true);assert.equal(reads,2);

  await db.prepare('INSERT INTO provider_connections VALUES (?,?,?,?,?,1)').run('mailbox2',owner.workspace_id,'second-grant','sender2@example.com',10);
  const second={...env,SOKAN_MAILBOX_TEST_SENDER:'sender2@example.com',SOKAN_MAILBOX_RECOVERY_EMAIL:'sender2@example.com'};let attempts=0;const uncertain=async()=>{attempts++;throw Error('Network outcome unknown')};
  assert.match((await sendOwnerMailboxTest({env:second,fetchImpl:uncertain})).status,/Uncertain/);
  assert.equal((await sendOwnerMailboxTest({env:second,fetchImpl:uncertain})).alreadyAttempted,true);assert.equal(attempts,1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
