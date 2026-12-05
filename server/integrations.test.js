import {test} from 'node:test';
import assert from 'node:assert/strict';
import {integrationStatus,searchWeb,searchFoursquare,extractPublicPage,verifyEmail,suggestDraft,safePublicUrl} from './integrations.js';
const ok=data=>({ok:true,status:200,json:async()=>data});
test('integration readiness never exposes secrets or pretends a key is a working connection',()=>{
 const state=integrationStatus({HUNTER_API_KEY:'sentinel-secret',NYLAS_API_KEY:'other-secret'});
 assert.equal(state.find(s=>s.id==='hunter').state,'configured_unverified');
 assert.equal(state.find(s=>s.id==='nylas').state,'not_implemented');
 assert.equal(state.find(s=>s.id==='brave').state,'missing_configuration');
 assert.ok(!JSON.stringify(state).includes('sentinel-secret'));assert.ok(!JSON.stringify(state).includes('other-secret'));
});
test('all adapters fail without credentials before issuing any request',async()=>{
 const opts={env:{},fetchImpl:()=>{throw Error('Unexpected network call')}};
 for(const call of [()=>searchWeb({query:'business'},opts),()=>searchFoursquare({query:'florist',location:'London'},opts),()=>extractPublicPage({url:'https://public.com'},opts),()=>verifyEmail('hello@business.com',opts),()=>suggestDraft({},opts)])await assert.rejects(call,/not configured/);
});
test('Brave searches use fixed host, bounded results, no secrets in URL and transient output',async()=>{
 const result=await searchWeb({query:'Florist London',country:'GB'},{env:{BRAVE_SEARCH_API_KEY:'private-key'},fetchImpl:async(url,opts)=>{
 assert.equal(new URL(url).origin,'https://api.search.brave.com');assert.ok(!url.includes('private-key'));assert.equal(opts.headers['X-Subscription-Token'],'private-key');assert.equal(opts.redirect,'error');return ok({web:{results:[{title:'Business',url:'https://business.com'},{title:'Bad',url:'javascript:alert(1)'}]}});
 }});assert.equal(result.results.length,1);assert.equal(result.transient,true);
});
test('Foursquare uses current host and dated version, not legacy v3',async()=>{
 const result=await searchFoursquare({query:'Florists',location:'Toronto, Canada'},{env:{FOURSQUARE_API_KEY:'test'},fetchImpl:async(url,opts)=>{assert.equal(new URL(url).origin,'https://places-api.foursquare.com');assert.equal(opts.headers['X-Places-Api-Version'],'2025-06-17');assert.equal(opts.headers.Authorization,'Bearer test');return ok({results:[{fsq_place_id:'test-id',name:'Test business',location:{country:'CA'}}]});}});assert.equal(result.places[0].id,'test-id');assert.equal(result.transient,true);
});
test('public extraction rejects unsafe URLs and requires explicit permission before provider access',async()=>{
 for(const url of ['http://business.com','https://127.0.0.1','https://[::1]','https://a.local','https://user:pass@business.com','https://business.com:444','file:///etc/passwd','https://host.internal'])assert.equal(safePublicUrl(url),false,url);
 const opts={env:{FIRECRAWL_API_KEY:'test'},fetchImpl:()=>{throw Error('Must not fetch')}};
 await assert.rejects(extractPublicPage({url:'https://business.com'},opts),/permission/);
 const result=await extractPublicPage({url:'https://business.com',permissionConfirmed:true},{env:{FIRECRAWL_API_KEY:'test'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.firecrawl.dev/v2/scrape');assert.equal(JSON.parse(opts.body).onlyMainContent,true);return ok({success:true,data:{markdown:'x'.repeat(30000)}});}});assert.equal(result.markdown.length,20000);assert.equal(result.transient,true);
});
test('email verification preserves risky/unknown/pending status and only valid is deliverable',async()=>{
 for(const status of ['valid','invalid','accept_all','unknown','disposable','webmail','unexpected']){
 const v=await verifyEmail('hello@business.com',{env:{HUNTER_API_KEY:'secret'},fetchImpl:async(url,opts)=>{assert.ok(!url.includes('secret'));assert.equal(opts.headers['X-API-KEY'],'secret');return ok({data:{status}});}});assert.equal(v.deliverable,status==='valid');assert.equal(v.status,status==='unexpected'?'unknown':status);
 }
 const pending=await verifyEmail('hello@business.com',{env:{HUNTER_API_KEY:'test'},fetchImpl:async()=>({ok:true,status:202,json:async()=>({})})});assert.equal(pending.status,'pending');assert.equal(pending.deliverable,false);
});
test('provider errors are sanitized and never automatically retried',async()=>{
 let calls=0;await assert.rejects(verifyEmail('hello@business.com',{env:{HUNTER_API_KEY:'secret'},fetchImpl:async()=>{calls++;throw Error('secret echoed by upstream')}}),e=>!e.message.includes('secret')&&e.status===502);assert.equal(calls,1);
 await assert.rejects(verifyEmail('hello@business.com',{env:{HUNTER_API_KEY:'test'},fetchImpl:async()=>({ok:false,status:429})}),e=>e.status===429);
});
test('AI suggestions disable response storage and reject invented evidence, refusals and incomplete output',async()=>{
 const input={businessName:'Test business',evidence:[{id:'source-1',fact:'Public business phone available.'}]};
 const env={OPENAI_API_KEY:'test',OPENAI_MODEL:'configured-model'};
 const response=draft=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(draft)}]}]});
 const draft={subject:'An idea',body:'A brief suggestion.',sourceIds:['source-1']};
 const result=await suggestDraft(input,{env,fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(JSON.parse(opts.body).store,false);return ok(response(draft));}});assert.match(result.status,/human review/);
 for(const data of [response({...draft,sourceIds:['invented']}),{status:'incomplete'},{output:[{content:[{type:'refusal'}]}]}])await assert.rejects(suggestDraft(input,{env,fetchImpl:async()=>ok(data)}),/Nothing saved or sent/);
});
