// Private deployment configuration, never a public frontend constant.
const limits={businessName:120,signatureName:80,postalAddress:500,phone:80,portfolioUrl:2000,offer:1200,preparedDemoCta:300,defaultCta:300,pilotLocation:120,pilotNiche:100};
export function ownerProfileFor(user,env=process.env){
 const owner=env.SOKAN_OWNER_EMAIL?.trim().toLowerCase();
 if(!owner||user?.email?.toLowerCase()!==owner)return null;
 try{
  const raw=env.SOKAN_OWNER_PROFILE||'null';
  const value=JSON.parse(raw.startsWith('json:')?raw.slice(5):raw);
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const profile={};
  for(const [key,max] of Object.entries(limits)){
   if(value[key]===undefined)continue;
   if(typeof value[key]!=='string'||value[key].length>max)return null;
   profile[key]=value[key].trim();
  }
  if(profile.portfolioUrl){const u=new URL(profile.portfolioUrl);if(u.protocol!=='https:'||u.username||u.password)return null;}
  return profile;
 }catch{return null;}
}
