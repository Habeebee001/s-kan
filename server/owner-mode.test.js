import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'sokan-owner-'));
Object.assign(process.env,{DATA_DIR:dir,DATABASE_URL:'',POSTGRES_URL:'',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',SOKAN_TEST_LIBSQL_FILE:'',SOKAN_TEST_PGLITE:'false',VERCEL:'',NODE_ENV:'production',ENABLE_DEMO:'false',COOKIE_SECURE:'false',APP_ORIGIN:'',SOKAN_OWNER_EMAIL:'',SOKAN_MULTI_USER_ENABLED:'false',ALLOW_SIGNUP:'true'});
const {app}=await import('./app.js');
const {createAccount}=await import('./auth.js');
test('owner-only mode closes signup, blocks existing non-owner sessions and preserves owner access',async()=>{
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-Sokan-Request':'1'},body:JSON.stringify(body)});
 try{
  const owner={email:'owner@example.com',name:'Owner',password:'test-owner-password-123',role:'superadmin'};
  const member={email:'member@example.com',name:'Member',password:'test-member-password-123'};
  await createAccount(owner);await createAccount(member);
  const config=await(await fetch(base+'/api/auth/me')).json();assert.equal(config.signupEnabled,false);assert.equal(config.multiUserEnabled,false);
  assert.equal((await post('/api/auth/register',member)).status,403);
  assert.equal((await post('/api/auth/login',owner)).status,200);
  assert.equal((await post('/api/auth/login',member)).status,403);
  process.env.SOKAN_MULTI_USER_ENABLED='true';
  const login=await post('/api/auth/login',member);assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  process.env.SOKAN_MULTI_USER_ENABLED='false';
  assert.equal((await fetch(base+'/api/state',{headers:{cookie}})).status,401);
  process.env.SOKAN_OWNER_EMAIL=member.email;
  assert.equal((await post('/api/auth/login',member)).status,200);
  assert.equal((await post('/api/auth/login',owner)).status,403);
 }finally{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});}
});
