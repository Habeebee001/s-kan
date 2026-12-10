import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import {originAllowed} from './request-origin.js';
import { promisify } from 'node:util';
import { db, transaction, initialState, audit } from './store.js';
const scrypt=promisify(scryptCallback);
export const demoEnabled=process.env.ENABLE_DEMO==='true'||(process.env.NODE_ENV!=='production'&&process.env.ENABLE_DEMO!=='false');
export const multiUserEnabled=()=>process.env.SOKAN_MULTI_USER_ENABLED==='true';
export async function ownerAllowed(user){
 if(multiUserEnabled())return true;
 const email=process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
 if(email)return user.email===email;
 const owners=await db.prepare("SELECT id FROM users WHERE role='superadmin'").all();
 if(owners.length)return owners.length===1&&owners[0].id===user.id;
 const count=await db.prepare('SELECT COUNT(*) AS count FROM users').get();
 return Number(count.count)===1;
}
const lifetime=7*24*60*60*1000;
const hash=token=>createHash('sha256').update(token).digest('hex');
const text=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export const validEmail=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export async function passwordHash(password){const salt=randomBytes(16).toString('hex');const key=await scrypt(password,salt,64);return `${salt}:${key.toString('hex')}`;}
async function verify(password,stored){const [salt,key]=stored.split(':');const candidate=await scrypt(password,salt,64);return timingSafeEqual(candidate,Buffer.from(key,'hex'));}
export async function createAccount({email,name,password,role='member'}){
 if(!validEmail(email)||!text(name,80)||typeof password!=='string'||password.length<12||password.length>256)throw Object.assign(Error('Enter a valid email, a name, and a password of 12–256 characters.'),{status:400});
 const encoded=await passwordHash(password); const id=randomUUID();const workspaceId=randomUUID();
 return transaction(async()=>{
  if(await db.prepare('SELECT id FROM users WHERE email=?').get(email.trim().toLowerCase()))throw Object.assign(Error('Unable to create account. Try signing in or contact your administrator.'),{status:409});
  await db.prepare('INSERT INTO workspaces VALUES (?,?)').run(workspaceId,JSON.stringify(initialState(`${name.trim()}'s workspace`)));
  await db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(id,email.trim().toLowerCase(),name.trim(),encoded,role,workspaceId);
  await audit(id,role==='superadmin'?'superadmin.provisioned':'account.created');
  return await db.prepare('SELECT * FROM users WHERE id=?').get(id);
 });
}
const cookieName='sokan_session';
function setCookie(req,res,value,maxAge){const secure=req.secure||req.headers['x-forwarded-proto']==='https'||process.env.COOKIE_SECURE==='true';res.setHeader('Set-Cookie',`${cookieName}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure?'; Secure':''}`);}
async function session(req,res,user){const token=randomBytes(32).toString('hex');await db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());await db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token),user.id,Date.now()+lifetime);setCookie(req,res,token,lifetime/1000);}
export async function identity(req,res,next){
 try {
 const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(token&&/^[a-f0-9]{64}$/.test(token))req.user=await db.prepare('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?').get(hash(token),Date.now());
 if(req.user&&!await ownerAllowed(req.user))req.user=null;
 req.sessionToken=token;next();
 }catch(e){next(e);}
}
// Custom header + JSON requirement rejects browser cross-origin form requests; CORS is never enabled.
export function writeGuard(req,res,next){
 if(['GET','HEAD','OPTIONS'].includes(req.method))return next();
 if(req.headers['x-sokan-request']!=='1'||!req.is('application/json')||req.headers['sec-fetch-site']==='cross-site')return res.status(403).json({error:'Same-origin JSON request required'});
 if(!originAllowed(req.headers.origin,req.headers.host))return res.status(403).json({error:'Origin not allowed. Open the canonical Sōkan URL and try again.'});
 next();
}
// Database-backed fixed-window limit shared by all function instances. No raw IP/email is stored.
async function rateLimit(req,res,next){
 try{
  const now=Date.now();const windowMs=15*60*1000;
  // Vercel overwrites x-vercel-forwarded-for at its trusted edge. Do not trust arbitrary X-Forwarded-For.
  const address=process.env.VERCEL?(req.headers['x-vercel-forwarded-for']||req.socket.remoteAddress):req.socket.remoteAddress;
  const key=hash(`${address}:${Math.floor(now/windowMs)}`);
  await db.prepare('DELETE FROM auth_limits WHERE expires_at<?').run(now);
  const result=await db.prepare('INSERT INTO auth_limits VALUES (?,1,?) ON CONFLICT(bucket_key) DO UPDATE SET count=auth_limits.count+1 RETURNING count').get(key,(Math.floor(now/windowMs)+1)*windowMs);
  if(result.count>40){res.setHeader('Retry-After',Math.ceil(((Math.floor(now/windowMs)+1)*windowMs-now)/1000));return res.status(429).json({error:'Too many attempts. Try again later.'});}
  next();
 }catch(e){next(e);}
}
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function authRoutes(app){
 app.get('/api/auth/me',(req,res)=>res.json({user:req.user?{name:req.user.name,email:req.user.email,role:req.user.role}:null,demoEnabled,multiUserEnabled:multiUserEnabled(),signupEnabled:multiUserEnabled()&&process.env.ALLOW_SIGNUP!=='false'}));
 app.post('/api/auth/register',rateLimit,wrap(async(req,res)=>{
  if(!multiUserEnabled()||process.env.ALLOW_SIGNUP==='false')return res.status(403).json({error:'Sōkan is owner-only. Multi-user access is coming soon.'});
  const user=await createAccount({email:req.body?.email,name:req.body?.name,password:req.body?.password});await session(req,res,user);res.status(201).json({ok:true});
 }));
 app.post('/api/auth/login',rateLimit,wrap(async(req,res)=>{
  const {email,password}=req.body||{};
  if(!validEmail(email)||typeof password!=='string'||password.length>256)return res.status(401).json({error:'Invalid email or password'});
  const user=await db.prepare('SELECT * FROM users WHERE email=?').get(email.trim().toLowerCase());
  // Perform the same key derivation even for nonexistent users.
  const valid=await verify(password,user?.password||`${'0'.repeat(32)}:${'0'.repeat(128)}`);
  if(!user||!valid)return res.status(401).json({error:'Invalid email or password'});
  if(!await ownerAllowed(user))return res.status(403).json({error:'Sōkan is owner-only. Multi-user access is coming soon.'});
  await session(req,res,user);await audit(user.id,'session.login');res.json({ok:true});
 }));
 app.post('/api/auth/logout',wrap(async(req,res)=>{if(req.sessionToken)await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(req.sessionToken));setCookie(req,res,'',0);res.json({ok:true});}));
}
export function workspace(req,res,next){if(req.user){req.workspaceId=req.user.workspace_id;return next();}if(demoEnabled&&req.headers['x-sokan-mode']!=='private'){req.workspaceId='demo';return next();}res.status(401).json({error:'Sign in to access your workspace'});}
