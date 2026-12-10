import {randomUUID} from 'node:crypto';
export const providerReady=()=>Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim());
export function validateBrief(input){
 const niche=typeof input?.niche==='string'?input.niche.trim():'';
 const locations=Array.isArray(input?.locations)?[...new Set(input.locations.map(l=>typeof l==='string'?l.trim():'').filter(Boolean))]:[];
 if(!niche||niche.length>100||!locations.length||locations.length>3||locations.some(l=>l.length>120))throw Object.assign(Error('Type a niche and one to three country or region/country locations.'),{status:400});
 return {niche,locations};
}
export function qualifyPlace(place,{niche,location,now=Date.now()}){
 const latest=(place.reviews||[]).map(r=>Date.parse(r.publishTime)).filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>b-a)[0];
 const recent=Boolean(latest&&now-latest<=90*86400000);
 const open=place.businessStatus==='OPERATIONAL';
 const hasWebsite=Boolean(place.websiteUri);
 const category=place.primaryTypeDisplayName?.text||niche;
 const rating=Number(place.rating)||0,reviews=Number(place.userRatingCount)||0;
 const score=(open?15:0)+(!hasWebsite?25:0)+(recent?30:0)+(reviews>=20?15:reviews>0?5:0)+(rating>=4.3?10:rating>=4?5:0)+(place.internationalPhoneNumber?5:0);
 return {id:place.id||randomUUID(),sourcePlaceId:place.id||'',name:place.displayName?.text||'Unnamed business',category,city:location.split(',')[0].trim(),country:location.split(',').slice(1).join(',').trim()||location,location,address:place.formattedAddress||'',rating,reviews,phone:place.internationalPhoneNumber||'',email:'',websiteStatus:hasWebsite?'Has website':'No website on Maps — unverified',website:place.websiteUri||'',source:'Google Places',sourceUrl:place.googleMapsUri||'',latestReviewAt:latest?new Date(latest).toISOString():null,activity:recent?'Review within 90 days':'Recent activity not established',score,qualified:open&&!hasWebsite&&recent,reason:!open?'Not marked operational.':hasWebsite?'An existing website is listed.':!recent?'No recent review in the returned sample; activity needs further research.':'Operational listing, a review within 90 days, and no website field returned. Independently verify website absence and buyer fit.',fetchedAt:new Date(now).toISOString()};
}
export async function searchBusinesses(input,{apiKey=process.env.GOOGLE_PLACES_API_KEY,fetchImpl=fetch,now=Date.now()}={}){
 const brief=validateBrief(input);
 if(!apiKey?.trim())throw Object.assign(Error('Connect Google Places first. Add GOOGLE_PLACES_API_KEY to Vercel as a Sensitive variable and redeploy. No research requests were made.'),{status:503});
 const candidates=[],warnings=[];
 for(const location of brief.locations){
  try{
   const response=await fetchImpl('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress,places.businessStatus,places.websiteUri,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.googleMapsUri,places.reviews.publishTime,places.primaryTypeDisplayName'},body:JSON.stringify({textQuery:`${brief.niche} in ${location}`,pageSize:10,languageCode:'en'}),signal:AbortSignal.timeout(7000)});
   if(!response.ok)throw Error(response.status===403?'Provider access denied; check key restrictions, billing, and Places API (New) activation.':response.status===429?'Provider quota exceeded.':`Research provider returned HTTP ${response.status}.`);
   const data=await response.json();for(const place of (data.places||[]).slice(0,10)){if(!place.id||!place.displayName?.text)continue;const candidate=qualifyPlace(place,{...brief,location,now});if(!candidates.some(c=>c.id===candidate.id))candidates.push(candidate);}
  }catch(error){warnings.push(`${location}: ${error.name==='TimeoutError'?'Provider timed out.':error.message.startsWith('Provider')||error.message.startsWith('Research provider')?error.message:'Could not reach research provider.'}`);}
 }
 if(warnings.length===brief.locations.length)throw Object.assign(Error(warnings.join(' ')),{status:502});
 return {...brief,candidates,warnings,createdAt:new Date(now).toISOString(),status:warnings.length?'Completed with warnings':'Completed'};
}
