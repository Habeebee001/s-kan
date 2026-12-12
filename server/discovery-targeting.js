// Deterministic prioritisation only: never evidence of location fit or website absence.
const directories=['carta.menu','spise.menu','menuweb.menu','opentable.com','opentable.co.uk','tripadvisor.com','tripadvisor.co.uk','restaurantguru.com'];
const socialHosts=['facebook.com','instagram.com'];
const hostOf=u=>u.hostname.toLowerCase().replace(/^(www\.|m\.)/,'');
const matches=(host,domain)=>host===domain||host.endsWith('.'+domain);
export function buildLocalQuery({niche,location}){
 // Strip search operators from user text; preserve the full requested geography.
 const plain=s=>s.replace(/[^\p{L}\p{N}\s,.'’&-]/gu,' ').replace(/\b(?:site|inurl|intitle)\s+/gi,' ').replace(/\s+/g,' ').trim();
 return `${plain(niche)} "${plain(location)}" (site:facebook.com OR site:instagram.com) contact`.slice(0,300);
}
export function canonicalSource(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;u.hash='';u.hostname=hostOf(u);for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);u.searchParams.sort();u.pathname=u.pathname.replace(/\/+$/,'')||'/';return u;}catch{return null;}
}
export function selectLocalSources(results,{previousSources=[]}={}){
 const seen=new Set(previousSources.map(canonicalSource).filter(Boolean).map(u=>u.href));
 const families=new Set(),selected=[],filtered={duplicate:0,directory:0,broadPage:0,domainLimit:0,invalid:0};
 for(const r of results){
  const u=canonicalSource(r.url);if(!u){filtered.invalid++;continue;}
  const host=hostOf(u),social=socialHosts.find(d=>matches(host,d));
  if(directories.some(d=>matches(host,d))){filtered.directory++;continue;}
  if(seen.has(u.href)){filtered.duplicate++;continue;}
  const parts=u.pathname.split('/').filter(Boolean);
  if((social&&!parts.length)||/^(search|explore|directory|list|lists|region|regions|restaurants|groups|reel|reels|p|stories|hashtag|share)$/i.test(parts[0])){filtered.broadPage++;continue;}
  const family=social?`${social}:${parts[0].toLowerCase()}`:host;
  if(families.has(family)){filtered.domainLimit++;continue;}
  seen.add(u.href);families.add(family);
  selected.push({...r,url:u.href,sourceKind:social?'Social page — identity unverified':'Other public page — identity unverified'});
 }
 return {selected,filtered};
}
