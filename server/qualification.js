import {createHash} from 'node:crypto';
import {safePublicUrl} from './integrations.js';
const reject=message=>{throw Object.assign(Error(message),{status:409});};
const text=(v,max=2000)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const publicUrl=value=>text(value,2000)&&safePublicUrl(value);
const fresh=(value,days,now)=>{const t=Date.parse(value);return Number.isFinite(t)&&t<=now&&now-t<=days*86400000;};
const fingerprint=lead=>createHash('sha256').update(JSON.stringify([lead.name,lead.email,lead.city,lead.country,lead.category,lead.website||'',lead.websiteStatus||''])).digest('hex');
export function reviewQualification(lead,input,reviewerId,{now=Date.now()}={}){
 if(lead.status==='Do not contact')reject('Suppressed contacts cannot be qualified.');
 if(input.decision==='exclude'){
  if(!publicUrl(input.websiteUrl)||!text(input.notes))reject('An official public HTTPS website and review notes are required.');
  return {decision:'Excluded',websiteUrl:input.websiteUrl,notes:input.notes.trim(),reviewerId,reviewedAt:new Date(now).toISOString()};
 }
 if(!['New','Qualified'].includes(lead.status))reject('Only uncontacted prospects can enter this initial-outreach pilot.');
 if(input.decision!=='qualify')reject('Choose a qualification or exclusion decision.');
 if(lead.website||lead.websiteStatus==='Has website')reject('This pilot targets businesses without websites. Exclude businesses with a website.');
 if(!text(lead.email,254)||!text(lead.name,200))reject('A named business with a public email is required.');
 const activity=input.activity,website=input.website,contact=input.contact;
 if(!publicUrl(activity?.url)||!text(activity?.quote)||!fresh(activity?.date,30,now))reject('Provide a dated trading-activity quote from the last 30 days and its public HTTPS source.');
 if(!Array.isArray(website?.searchUrls)||website.searchUrls.length<2||website.searchUrls.length>3||new Set(website.searchUrls).size!==website.searchUrls.length||website.searchUrls.some(url=>!publicUrl(url))||!text(website?.notes)||!fresh(website?.checkedAt,7,now))reject('Record two or three distinct public HTTPS website-check sources, notes and a check within seven days.');
 if(!publicUrl(contact?.url)||!text(contact?.quote)||!contact.quote.toLowerCase().includes(lead.email.toLowerCase()))reject('Provide a public contact source and a quote containing this business email.');
 if(input.identityAndLocationConfirmed!==true||input.noWebsiteFoundConfirmed!==true||input.recipientEligibilityConfirmed!==true)reject('Confirm identity/location fit, reviewed website absence and recipient eligibility for the intended email channel.');
 return {decision:'Qualified',reviewerId,reviewedAt:new Date(now).toISOString(),expiresAt:new Date(now+7*86400000).toISOString(),fingerprint:fingerprint(lead),activity:{url:activity.url,quote:activity.quote.trim(),date:activity.date},website:{searchUrls:website.searchUrls,notes:website.notes.trim(),checkedAt:website.checkedAt},contact:{url:contact.url,quote:contact.quote.trim()},identityAndLocationConfirmed:true,noWebsiteFoundConfirmed:true,recipientEligibilityConfirmed:true,notice:'Human-reviewed evidence, not an automated guarantee or legal determination. Recheck before sending.'};
}
export function requireQualifiedProspect(lead,{now=Date.now()}={}){
 const q=lead.qualification;
 if(lead.qualified!==true||lead.status!=='Qualified'||q?.decision!=='Qualified'||!q.reviewerId||q.fingerprint!==fingerprint(lead)||!fresh(q.reviewedAt,7,now)||!fresh(q.activity?.date,30,now)||!fresh(q.website?.checkedAt,7,now)||Date.parse(q.expiresAt)<=now||!Number.isFinite(Date.parse(q.expiresAt))||lead.website||lead.websiteStatus==='Has website')reject('A current evidence-backed qualification review is required before prospect sending.');
 return true;
}
