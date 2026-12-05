export function originAllowed(origin,host,env=process.env){
 if(!origin)return true;
 try{
  const actual=new URL(origin);if(!['http:','https:'].includes(actual.protocol))return false;
  if(env.APP_ORIGIN)return actual.origin===new URL(env.APP_ORIGIN).origin;
  const hosts=new Set([host]);
  // Trusted deployment environment only; never accept a client-provided forwarded host.
  if(env.VERCEL)for(const value of [env.VERCEL_URL,env.VERCEL_BRANCH_URL,env.VERCEL_PROJECT_PRODUCTION_URL])if(value)hosts.add(new URL(`https://${value}`).host);
  return hosts.has(actual.host);
 }catch{return false;}
}
