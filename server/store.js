import {randomUUID,createHash} from 'node:crypto';
import {createDatabase} from './database.js';
import {createTursoDatabase} from './turso-database.js';
import {databaseConfiguration} from './database-config.js';
import {leads} from './seed.js';
import {ownerProfileFor} from './owner-profile.js';
export const dataDir=process.env.DATA_DIR||'data';
export const databaseUrl=process.env.DATABASE_URL||process.env.POSTGRES_URL;
const config=databaseConfiguration();
if((process.env.VERCEL||config.provider==='turso')&&!config.configured)throw Object.assign(Error(config.message),{code:config.code});
// PGlite is used only by isolated PostgreSQL-compatibility tests, never on a hosted deployment.
let postgresClient;
if(process.env.SOKAN_TEST_PGLITE==='true'&&!process.env.VERCEL){const {PGlite}=await import('@electric-sql/pglite');postgresClient=new PGlite();}
let testTursoClient,transactionClientFactory;
if(process.env.SOKAN_TEST_LIBSQL_FILE&&!process.env.VERCEL){const {createClient}=await import('@libsql/client');testTursoClient=createClient({url:process.env.SOKAN_TEST_LIBSQL_FILE,intMode:'number'});await testTursoClient.execute('PRAGMA journal_mode=WAL');transactionClientFactory=()=>createClient({url:process.env.SOKAN_TEST_LIBSQL_FILE,intMode:'number'});}
export const db=testTursoClient||config.provider==='turso'
 ?await createTursoDatabase({url:process.env.TURSO_DATABASE_URL?.trim(),authToken:process.env.TURSO_AUTH_TOKEN?.trim(),client:testTursoClient,transactionClientFactory})
 :await createDatabase({url:databaseUrl,directory:dataDir,postgresClient});
await db.initialize(`
CREATE TABLE IF NOT EXISTS sokan_write_lock(id INTEGER PRIMARY KEY);
INSERT INTO sokan_write_lock VALUES (1) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', workspace_id TEXT NOT NULL REFERENCES workspaces(id));
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_registry(scope TEXT NOT NULL, identity TEXT NOT NULL, workspace_id TEXT NOT NULL, suppressed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, PRIMARY KEY(scope,identity));
CREATE TABLE IF NOT EXISTS security_audit(id TEXT PRIMARY KEY, actor TEXT, event TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS integration_budget(bucket_key TEXT PRIMARY KEY, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS research_budget(day TEXT PRIMARY KEY, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auth_limits(bucket_key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS provider_connections(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,grant_id TEXT NOT NULL UNIQUE,email TEXT NOT NULL,daily_limit INTEGER NOT NULL,enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS oauth_states(state_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,workspace_id TEXT NOT NULL,expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS provider_jobs(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,run_at BIGINT NOT NULL,result TEXT);
CREATE TABLE IF NOT EXISTS provider_deliveries(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,draft_id TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(workspace_id,draft_id));
CREATE TABLE IF NOT EXISTS provider_webhooks(id TEXT PRIMARY KEY,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS provider_jobs_due_idx ON provider_jobs(status,run_at);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS audit_time_idx ON security_audit(created_at);
`);
export function initialState(name='My workspace',demo=false){return {leads:demo?structuredClone(leads):[],jobs:[],drafts:[],activity:[{text:demo?'Demo workspace. Live discovery and sending are disabled.':'Private workspace created. Add a researched business to get started.',time:new Date().toISOString()}],settings:{name,dailyLimit:25,approval:true}};}
await db.transaction(async()=>{
 if(!await db.prepare('SELECT id FROM workspaces WHERE id=?').get('demo')){
  const legacy=db.kind==='sqlite'?await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='state'").get():null;
  const old=legacy?await db.prepare('SELECT payload FROM state WHERE id=1').get():null;
  await db.prepare('INSERT INTO workspaces VALUES (?,?) ON CONFLICT(id) DO NOTHING').run('demo',old?.payload||JSON.stringify(initialState('My workspace',true)));
 }
});
export const transaction=fn=>db.transaction(fn);
export const getState=async id=>{const row=await db.prepare('SELECT payload FROM workspaces WHERE id=?').get(id);if(!row)throw Object.assign(Error('Workspace not found'),{status:404});return JSON.parse(row.payload);};
export const saveState=(id,state)=>db.prepare('UPDATE workspaces SET payload=? WHERE id=?').run(JSON.stringify(state),id);
export const audit=(actor,event)=>db.prepare('INSERT INTO security_audit VALUES (?,?,?,?)').run(randomUUID(),actor,event,new Date().toISOString());
const digest=value=>createHash('sha256').update(value).digest('hex');
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function identities(lead){const keys=[`business:${[lead.name,lead.city,lead.country].map(normalize).join('|')}`];if(lead.email?.trim())keys.push(`email:${lead.email.trim().normalize('NFKC').toLowerCase()}`);if(lead.sourcePlaceId)keys.push(`place:${lead.sourcePlaceId}`);const phone=lead.phone?.replace(/\D/g,'');if(phone?.length>=7)keys.push(`phone:${phone}`);return keys.map(digest);}
export async function registryStatus(workspaceId,lead){
 const rows=(await Promise.all(identities(lead).map(id=>db.prepare('SELECT workspace_id,suppressed FROM contact_registry WHERE scope=? AND identity=?').get(workspaceId==='demo'?'demo':'live',id)))).filter(Boolean);
 if(rows.some(r=>r.suppressed))return 'Suppressed';
 if(rows.some(r=>r.workspace_id!==workspaceId))return 'Unavailable';
 return rows.length?'Claimed by you':'Available';
}
// Always call within the same transaction that saves the workspace action.
export async function claim(workspaceId,lead,suppress=false){
 const scope=workspaceId==='demo'?'demo':'live';const availability=await registryStatus(workspaceId,lead);
 if(!suppress&&['Suppressed','Unavailable'].includes(availability))throw Object.assign(Error(availability==='Suppressed'?'This contact is globally suppressed.':'This prospect is already reserved. No other workspace details are shared.'),{status:409});
 for(const identity of identities(lead)){
  await db.prepare('INSERT INTO contact_registry VALUES (?,?,?,?,?) ON CONFLICT(scope,identity) DO NOTHING').run(scope,identity,workspaceId,suppress?1:0,new Date().toISOString());
  if(suppress)await db.prepare('UPDATE contact_registry SET suppressed=1 WHERE scope=? AND identity=?').run(scope,identity);
 }
}
export async function publicState(workspaceId,user){
 const state=await getState(workspaceId);
 const profile=workspaceId!=='demo'?ownerProfileFor(user):null;
 if(profile)state.settings={...state.settings,outreachProfile:profile};
 state.leads=await Promise.all(state.leads.map(async l=>({...l,availability:await registryStatus(workspaceId,l)})));
 state.researchRuns=(state.researchRuns||[]).map(run=>Date.now()-Date.parse(run.createdAt)>86400000?{...run,candidates:[],expired:true}:run);
 return {...state,mode:workspaceId==='demo'?'demo':'private',user:user?{name:user.name,email:user.email,role:user.role}:null};
}
