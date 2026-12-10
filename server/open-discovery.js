// Bounded public OpenStreetMap discovery. No paid API key or geocoder is required.
// Public Overpass is best-effort, not infrastructure for unattended bulk prospecting.
import {validateBrief} from './research-provider.js';
export const markets={
 'Dubai, UAE':[25.2048,55.2708],'Abu Dhabi, UAE':[24.4539,54.3773],
 'London, UK':[51.5074,-0.1278],'Manchester, UK':[53.4808,-2.2426],
 'Toronto, Canada':[43.6532,-79.3832],'Vancouver, Canada':[49.2827,-123.1207],
 'Sydney, Australia':[-33.8688,151.2093],'Melbourne, Australia':[-37.8136,144.9631],
 'New York, USA':[40.7128,-74.0060],'Los Angeles, USA':[34.0522,-118.2437],
 'Chicago, USA':[41.8781,-87.6298],'Knoxville, USA':[35.9606,-83.9207],
 'Dublin, Ireland':[53.3498,-6.2603],'Singapore, Singapore':[1.3521,103.8198],
 'Auckland, New Zealand':[-36.8485,174.7633],'Ibadan, Nigeria':[7.3775,3.9470]
};
export const categories={Florists:['shop','florist'],Bakeries:['shop','bakery'],Hairdressers:['shop','hairdresser'],'Beauty salons':['shop','beauty'],'Auto repair':['shop','car_repair'],'Car washes':['amenity','car_wash'],Restaurants:['amenity','restaurant'],Cafes:['amenity','cafe'],Dentists:['amenity','dentist'],Veterinarians:['amenity','veterinary'],Laundries:['shop','laundry'],Tailors:['shop','tailor'],Plumbers:['craft','plumber'],Electricians:['craft','electrician']};
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export const openReady=(env=process.env)=>env.OPEN_DISCOVERY_ENABLED!=='false';
export function validateOpenBrief(input){
 const brief=validateBrief(input);
 if(/[\x00-\x1f]/.test(brief.niche)||brief.locations.some(l=>/[\x00-\x1f]/.test(l)))throw fail('Use plain text for the niche and location.');
 if(brief.locations.some(l=>!l.split(',').some(p=>p.trim())||l.split(',').length>4))throw fail('Enter a country, or up to three administrative regions followed by a country.');
 return brief;
}
// All user text is encoded as a QL string; regex metacharacters are literal.
const quote=value=>JSON.stringify(value);
const literal=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const countryNames={uk:'United Kingdom',usa:'United States',us:'United States',uae:'United Arab Emirates'};
export function buildOpenQuery({niche,location}){
 const lookup=niche.toLowerCase()==='restaurant'?'restaurants':niche.toLowerCase();
 const known=Object.entries(categories).find(([name])=>name.toLowerCase()===lookup);
 const selector=known?`[${quote(known[1][0])}=${quote(known[1][1])}]`:`[~"^(name|shop|craft|amenity|office|healthcare)$"~${quote(niche.split(/\s+/).map(literal).join('[ _]'))},i]`;
 let area='',scope;
 if(Object.hasOwn(markets,location))scope=`(around:2000,${markets[location].join(',')})`;
 else {
  const parts=location.split(',').map(s=>s.trim()).filter(Boolean);
  const country=parts.pop();const canonical=countryNames[country.toLowerCase()]||country;
  area=`area["boundary"="administrative"]["admin_level"="2"][~"^(name|name:en)$"~${quote('^'+literal(canonical)+'$')},i]->.country;`;
  scope='(area.country)';
  if(parts.length){
   // A named region is intersected with the requested country, never searched worldwide.
   for(const [index,region] of parts.reverse().entries()){
    const parent=index===0?'country':`region${index-1}`;
    area+=`rel(area.${parent})["boundary"="administrative"][~"^(name|name:en)$"~${quote('^'+literal(region)+'$')},i];map_to_area->.region${index};`;
    scope=`(area.region${index})`;
   }
  }
 }
 return `[out:json][timeout:8][maxsize:8388608];${area}nwr${scope}${selector}["name"];out tags 10;`;
}
const clean=(s,max=300)=>typeof s==='string'?s.slice(0,max).trim():'';
function link(s){try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
export function normalizeOsm(element,{niche,location,now=Date.now()}){
 const t=element.tags||{};if(!clean(t.name)||!['node','way','relation'].includes(element.type)||!Number.isSafeInteger(element.id))return null;
 if(t.disused==='yes'||t.abandoned==='yes'||t.demolished==='yes'||t.shop==='vacant'||t.end_date||t['disused:shop']||t['abandoned:shop'])return null;
 const rawWebsite=clean(t.website||t['contact:website']);const hasWebsiteTag=Boolean(rawWebsite);const website=link(rawWebsite);const email=clean(t.email||t['contact:email'],254);const phone=clean(t.phone||t['contact:phone'],80);
 const publicEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:'';
 const socials=[t['contact:facebook'],t['contact:instagram'],t.facebook,t.instagram].map(link).filter(Boolean);
 const needsReview=!hasWebsiteTag&&Boolean(phone||publicEmail||socials.length);
 return {id:`osm:${element.type}:${element.id}`,sourcePlaceId:`osm:${element.type}:${element.id}`,name:clean(t.name,150),category:niche,city:location.split(',')[0],country:location.split(',').slice(1).join(',').trim(),location,address:[t['addr:housenumber'],t['addr:street'],t['addr:city']].filter(Boolean).map(s=>clean(s,150)).join(' '),phone,email:publicEmail,socials,website,websiteStatus:hasWebsiteTag?'Has website tag — validate link':'No website in OSM — unverified',source:'OpenStreetMap',sourceUrl:`https://www.openstreetmap.org/${element.type}/${element.id}`,attribution:'© OpenStreetMap contributors',license:'ODbL 1.0',licenseUrl:'https://www.openstreetmap.org/copyright',rating:0,reviews:0,score:0,qualified:false,needsReview,activity:'Not verified — map presence is not recent business activity',openingHours:clean(t.opening_hours),reason:hasWebsiteTag?'A website tag is listed; this is not a no-website opportunity.':needsReview?'No website tag and a public contact path were returned. Check current trading activity, website absence and identity before outreach.':'No website tag, but no usable contact path returned. Further research is needed.',fetchedAt:new Date(now).toISOString()};
}
export async function discoverOpenBusinesses(input,{fetchImpl=fetch,now=Date.now(),env=process.env}={}){
 const brief=validateOpenBrief(input);if(!openReady(env))throw fail('Public discovery is switched off by the operator.',503);
 const endpoints={primary:'https://overpass-api.de/api/interpreter',secondary:'https://overpass.kumi.systems/api/interpreter'};
 const endpoint=endpoints[env.OPEN_DISCOVERY_INSTANCE||'primary'];if(!endpoint)throw fail('Invalid public discovery instance configuration.',503);
 const candidates=[],warnings=[];
 for(const location of brief.locations){
  const query=buildOpenQuery({niche:brief.niche,location});
  try{
   const response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Sokan/0.1 (+https://sokan-lac.vercel.app)','Accept':'application/json'},body:new URLSearchParams({data:query}).toString(),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw fail(response.status===429?'Public discovery is busy or rate limited. Try later.':'Public discovery service is temporarily unavailable.',502);
   const data=await response.json();if(typeof data.error==='string')throw fail(/bann?ed|blocked/i.test(data.error)?'Public map provider has blocked this deployment. Operator action is required; no mirror fallback or automatic retry was attempted.':'Public map provider rejected the request. No partial records were accepted.',503);if(data.remark||!Array.isArray(data.elements))throw fail(/timed out|timeout/i.test(String(data.remark||''))?'Public discovery exceeded its query time budget. Try a smaller administrative region.':'Public discovery returned an incomplete result. No partial records were accepted.',502);
   for(const e of data.elements.slice(0,10)){const c=normalizeOsm(e,{...brief,location,now});if(c&&!candidates.some(x=>x.id===c.id))candidates.push(c);}
  }catch(error){warnings.push(`${location}: ${error.status?error.message:'Public discovery timed out or could not be reached. No sample results substituted.'}`);}
 }
 if(warnings.length===brief.locations.length)throw fail(warnings.join(' '),502);
 return {...brief,provider:'OpenStreetMap / Overpass',candidates,warnings:[...warnings,'Bounded sample: up to 10 records per location, not an exhaustive scrape. Known city centres use a 2 km radius; custom locations use named administrative areas intersected with the country. Use “region, country” or a country alone; ambiguous or unmapped names can return no results. Custom niches match literal map tags and may have limited coverage. Activity, buying intent and website absence remain unverified.'],createdAt:new Date(now).toISOString(),status:warnings.length?'Completed with warnings':'Completed'};
}
