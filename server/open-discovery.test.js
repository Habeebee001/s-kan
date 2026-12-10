import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discoverOpenBusinesses,normalizeOsm,validateOpenBrief,openReady,buildOpenQuery} from './open-discovery.js';
const context={niche:'Florists',location:'London, UK'};
const node={type:'node',id:123,tags:{name:'Synthetic business',shop:'florist','contact:email':'public@business.example',opening_hours:'Mo-Fr 09:00-17:00'}};
test('public discovery is key-free, bounded and never interpolates arbitrary queries',()=>{
 assert.equal(openReady({}),true);assert.equal(openReady({OPEN_DISCOVERY_ENABLED:'false'}),false);
 assert.equal(validateOpenBrief({...context,locations:['London, UK']}).locations.length,1);
 for(const input of [{niche:'',locations:['London, UK']},{niche:'Florists',locations:[',']},{niche:'Florists',locations:['Bad\nplace']},{niche:'Florists',locations:['London, UK','Toronto, Canada','Dubai, UAE','Sydney, Australia']}])assert.throws(()=>validateOpenBrief(input));
});
test('map presence and opening hours never qualify a business as recently active',()=>{
 const c=normalizeOsm(node,context);assert.equal(c.qualified,false);assert.equal(c.needsReview,true);assert.equal(c.score,0);assert.equal(c.email,'public@business.example');assert.match(c.activity,/Not verified/);assert.equal(c.license,'ODbL 1.0');assert.equal(c.sourcePlaceId,'osm:node:123');
 assert.equal(normalizeOsm({...node,tags:{...node.tags,website:'https://business.example'}},context).needsReview,false);
 for(const tags of [{...node.tags,disused:'yes'},{...node.tags,abandoned:'yes'},{...node.tags,'disused:shop':'florist'},{...node.tags,end_date:'2025'}])assert.equal(normalizeOsm({...node,tags},context),null);
});
test('key-free provider uses fixed hosts and limited geographic queries, and preserves attribution',async()=>{
 let calls=0;const r=await discoverOpenBusinesses({niche:'Florists',locations:['London, UK','Dubai, UAE']},{env:{},fetchImpl:async(url,o)=>{calls++;assert.equal(url,'https://overpass-api.de/api/interpreter');assert.equal(o.redirect,'error');const q=new URLSearchParams(o.body).get('data');assert.match(q,/around:2000/);assert.match(q,/out tags 10/);assert.match(o.headers['User-Agent'],/Sokan/);return {ok:true,json:async()=>({elements:[node]})};}});
 assert.equal(calls,2);assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].source,'OpenStreetMap');assert.equal(r.candidates[0].qualified,false);assert.equal(r.warnings.length,1);
});
test('public failure never becomes fabricated data and incomplete results are rejected',async()=>{
 const input={niche:'Florists',locations:['London, UK']};
 for(const response of [{ok:false,status:429},{ok:true,json:async()=>({remark:'runtime error',elements:[node]})}])await assert.rejects(discoverOpenBusinesses(input,{env:{},fetchImpl:async()=>response}),e=>e.status===502);
 await assert.rejects(discoverOpenBusinesses(input,{env:{OPEN_DISCOVERY_ENABLED:'false'},fetchImpl:()=>{throw Error('Must not fetch')}}),/switched off/);
});

test('arbitrary geography and niche are accepted and encoded, not treated as QL',()=>{
 const input={niche:'Roofing contractors',locations:['Oyo, Nigeria','Ghana']};
 assert.deepEqual(validateOpenBrief(input),input);
 const query=buildOpenQuery({niche:input.niche,location:input.locations[0]});
 assert.match(query,/Nigeria/);assert.match(query,/Oyo/);assert.match(query,/area.country/);assert.match(query,/area.region0/);
 assert.match(query,/Roofing\[ _\]contractors/);
 const malicious='shop"];out;["';
 const escaped=buildOpenQuery({niche:malicious,location:'Texas, USA'});
 assert.ok(escaped.includes('United States'));assert.ok(!escaped.includes(`~"${malicious}"`));
 assert.match(buildOpenQuery({niche:'florists',location:'Ghana'}),/"shop"="florist"/);
});

test('custom regions resolve relations inside their parent before searching the smallest area',()=>{
 const query=buildOpenQuery({niche:'Restaurant',location:'Teignbridge, United Kingdom'});
 assert.match(query,/rel\(area.country\)/);assert.match(query,/map_to_area->.region0/);
 assert.match(query,/nwr\(area.region0\)\["amenity"="restaurant"\]/);
 assert.doesNotMatch(query,/nwr\(area.country\)/);
 const nested=buildOpenQuery({niche:'Restaurant',location:'Devon, England, United Kingdom'});
 assert.match(nested,/rel\(area.region0\)/);assert.match(nested,/nwr\(area.region1\)/);assert.ok(nested.indexOf('England')<nested.indexOf('Devon'));
});

test('HTTP 200 provider block is explicit and never triggers another mirror request',async()=>{
 let calls=0;
 await assert.rejects(discoverOpenBusinesses({niche:'Restaurant',locations:['Teignbridge, United Kingdom']},{env:{},fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({error:'Your queries are permanently banned from overpass-api.de.'})};}}),/blocked this deployment/);
 assert.equal(calls,1);
});
