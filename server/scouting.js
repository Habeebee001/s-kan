import {buildLocalQuery,selectLocalSources} from './discovery-targeting.js';
import {createHash} from 'node:crypto';
import {discoverOpenBusinesses,validateOpenBrief,openReady} from './open-discovery.js';
import {searchTavily} from './integrations.js';
export function scoutingStatus(env=process.env){
 const web=env.SOKAN_SCOUTING_PROVIDER==='tavily';
 return {configured:web?Boolean(env.TAVILY_API_KEY?.trim()):openReady(env),provider:web?'Tavily':'OpenStreetMap / Overpass',requiresKey:web,requiresCreditApproval:web,maxResultsPerLocation:web?5:10,freeTextLocations:true,freeTextNiche:true,maxLocations:3,dailyWorkspaceLimit:5,automaticSchedules:false};
}
export async function discoverBusinesses(input,{env=process.env,fetchImpl=fetch,now=Date.now(),previousSources=[]}={}){
 const brief=validateOpenBrief(input);
 if(env.SOKAN_SCOUTING_PROVIDER!=='tavily')return discoverOpenBusinesses(brief,{env,fetchImpl,now});
 if(!scoutingStatus(env).configured)throw Object.assign(Error('Tavily scouting is not configured. No provider request made.'),{status:503});
 // At most three basic searches, in parallel within the provider timeout.
 // Never feed result text into commands, follow-up fetches or an AI instruction.
 const batches=await Promise.all(brief.locations.map(async location=>{
  try{
   const result=await searchTavily({query:buildLocalQuery({niche:brief.niche,location})},{env,fetchImpl});
   return {location,results:result.results};
  }catch(error){return {location,error:error.status?error.message:'Search unavailable. No automatic retry.'};}
 }));
 const candidates=[],warnings=[];
 for(const batch of batches){
  if(batch.error){warnings.push(`${batch.location}: ${batch.error}`);continue;}
  const {selected,filtered}=selectLocalSources(batch.results,{previousSources:[...previousSources,...candidates.map(c=>c.sourceUrl)]});
  if(Object.values(filtered).some(Boolean))warnings.push(`${batch.location}: filtered ${Object.entries(filtered).map(([reason,count])=>`${count} ${reason}`).join(', ')}. No replacement search made.`);
  for(const r of selected){
   const url=new URL(r.url);url.hash='';
   if(candidates.some(c=>c.sourceUrl===url.href))continue;
   const id='tavily:'+createHash('sha256').update(url.href).digest('hex').slice(0,32);
   candidates.push({id,sourcePlaceId:id,name:r.title||url.hostname,category:brief.niche,location:batch.location,source:'Tavily',sourceUrl:url.href,recordType:'search-source',sourceKind:r.sourceKind,website:'',websiteStatus:'Unknown — search source is not a verified business website',email:'',phone:'',score:0,qualified:false,needsReview:true,activity:'Not verified — search ranking is not trading evidence',reason:'Search source only. May be a directory, article or business page. Verify business identity, niche/location fit, dated trading activity, official website and sourced contact before creating a lead.',fetchedAt:new Date(now).toISOString()});
  }
 }
 if(batches.every(b=>b.error))throw Object.assign(Error(warnings.join(' ')),{status:502});
 return {...brief,provider:'Tavily',targetingVersion:'local-social-v1',candidates,warnings:[...warnings,'Up to five search sources per location; not a qualified business list. No results does not prove website absence. No contact extraction, deliverability check or outreach was performed.'],createdAt:new Date(now).toISOString(),status:warnings.length?'Completed with warnings':'Completed'};
}
