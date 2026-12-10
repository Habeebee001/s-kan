import {safePublicUrl} from './integrations.js';
const normalized=value=>String(value||'').replace(/\s+/g,' ').trim();
// Provider claims are accepted only as proposals with literal source support.
// Exact matches establish textual provenance, not that a directory is truthful.
export function validateSourceAssessment(data,markdown,{now=Date.now()}={}){
 if(!data||!Array.isArray(data.businesses)||data.businesses.length>3)throw Error('Invalid business assessment.');
 const text=normalized(markdown),seen=new Set();
 function fact(input,max){
  if(!input||typeof input.value!=='string'||typeof input.quote!=='string')return null;
  const value=normalized(input.value),quote=normalized(input.quote);
  if(!value||value.length>max||quote.length>600||!quote.includes(value)||!text.includes(quote))return null;
  return {value,quote};
 }
 const businesses=[];
 for(const item of data.businesses){
  const name=fact(item?.name,150);if(!name||seen.has(name.value.toLowerCase()))continue;
  seen.add(name.value.toLowerCase());
  const location=fact(item.location,250),email=fact(item.email,254),website=fact(item.website,2000),datedMention=fact(item.datedMention,10);
  const publicEmail=email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)?email:null;
  const officialWebsite=website&&safePublicUrl(website.value)?website:null;
  const date=datedMention&&/^\d{4}-\d{2}-\d{2}$/.test(datedMention.value)&&Number.isFinite(Date.parse(datedMention.value))&&Date.parse(datedMention.value)<=now?datedMention:null;
  businesses.push({name,location,email:publicEmail,website:officialWebsite,datedMention:date,qualified:false,reviewRequired:true,websiteAbsenceVerified:false,activityVerified:false});
 }
 return businesses;
}
