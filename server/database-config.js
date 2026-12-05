// Return only non-secret readiness metadata. A partial Turso setup must never fall back to another DB.
export function databaseConfiguration(env=process.env){
 const tursoUrl=env.TURSO_DATABASE_URL?.trim();const tursoToken=env.TURSO_AUTH_TOKEN?.trim();
 if(tursoUrl||tursoToken){
  if(!tursoUrl)return {provider:'turso',configured:false,code:'TURSO_URL_MISSING',message:'Add TURSO_DATABASE_URL in this Vercel project and redeploy.'};
  try{const u=new URL(tursoUrl);if(!['libsql:','https:'].includes(u.protocol)||!u.hostname||u.username||u.password||u.search||u.hash||!['','/'].includes(u.pathname))throw Error('Invalid');}
  catch{return {provider:'turso',configured:false,code:'TURSO_URL_INVALID',message:'Set TURSO_DATABASE_URL to the plain libsql:// database URL from Turso, without Markdown or query parameters, then redeploy.'};}
  if(!tursoToken)return {provider:'turso',configured:false,code:'TURSO_TOKEN_MISSING',message:'Turso URL saved. Add TURSO_AUTH_TOKEN as a sensitive environment variable in Vercel and redeploy to enable accounts and saved workspaces.'};
  return {provider:'turso',configured:true};
 }
 if(env.DATABASE_URL?.trim()||env.POSTGRES_URL?.trim())return {provider:'postgres',configured:true};
 return {provider:null,configured:false,code:'DATABASE_NOT_CONFIGURED',message:'Sōkan is deployed. Configure Turso (TURSO_DATABASE_URL and TURSO_AUTH_TOKEN) or PostgreSQL, then redeploy to enable accounts and saved workspaces.'};
}
