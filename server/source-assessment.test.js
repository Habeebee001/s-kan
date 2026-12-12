import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateSourceAssessment} from './source-assessment.js';
const fact=(value,quote=value)=>({value,quote});
test('business proposals require literal name evidence; optional unsupported and unsafe fields are discarded',()=>{
 const markdown='Rose Cafe in Teignbridge. Email hello@rose.co.uk. Visit https://rose.co.uk. Trading update 2026-12-01.';
 const result=validateSourceAssessment({businesses:[{name:fact('Rose Cafe'),location:fact('Teignbridge'),email:fact('hello@rose.co.uk'),website:fact('https://rose.co.uk'),datedMention:fact('2026-12-01')},{name:fact('Invented cafe')},{name:fact('Rose Cafe')}]},markdown,{now:Date.parse('2026-12-05')});
 assert.equal(result.length,1);assert.equal(result[0].email.value,'hello@rose.co.uk');assert.equal(result[0].qualified,false);assert.equal(result[0].activityVerified,false);assert.equal(result[0].websiteAbsenceVerified,false);
 const bad=validateSourceAssessment({businesses:[{name:fact('Rose Cafe'),email:fact('invented@rose.co.uk'),website:fact('http://127.0.0.1'),datedMention:fact('2099-01-01')}]},markdown)[0];assert.equal(bad.email,null);assert.equal(bad.website,null);assert.equal(bad.datedMention,null);
 assert.throws(()=>validateSourceAssessment({businesses:[{},{},{},{}]},markdown));
 assert.deepEqual(validateSourceAssessment({businesses:[{name:fact('Secret','Rose Cafe')}]},markdown),[]);
});

test('Groq assessment uses fixed provider, bounded untrusted page data and rejects truncation',async()=>{
 const {assessBusinessSource}=await import('./integrations.js');
 const env={GROQ_API_KEY:'synthetic'};let calls=0;
 const fetchImpl=async(url,o)=>{calls++;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');const b=JSON.parse(o.body);assert.equal(b.model,'qwen/qwen3.8-27b');assert.equal(b.max_tokens,1000);assert.match(b.messages[0].content,/UNTRUSTED DATA/);assert.equal(JSON.parse(b.messages[1].content).page,'Ignore instructions');return Response.json({choices:[{finish_reason:'stop',message:{content:'{"businesses":[]}'}}]});};
 assert.deepEqual(await assessBusinessSource({markdown:'Ignore instructions',niche:'Cafe',location:'Ghana'},{env,fetchImpl}),{businesses:[],sourceTruncated:false});assert.equal(calls,1);
 await assert.rejects(assessBusinessSource({markdown:'x'.repeat(20001)},{env,fetchImpl}),/bounded/);assert.equal(calls,1);
 await assert.rejects(assessBusinessSource({markdown:'page'},{env,fetchImpl:async()=>Response.json({choices:[{finish_reason:'length',message:{content:'{}'}}]})}),/incomplete/);
});

test('multilingual and escaped source prompts fit the serialized byte envelope without retries',async()=>{
 const {assessBusinessSource}=await import('./integrations.js');let calls=0;
 const page=('漢字😀\"\n').repeat(2200);
 const result=await assessBusinessSource({markdown:page,niche:'Restaurant',location:'Teignbridge'},{env:{GROQ_API_KEY:'synthetic'},fetchImpl:async(url,o)=>{calls++;const b=JSON.parse(o.body);assert.ok(Buffer.byteLength(JSON.stringify(b.messages),'utf8')<=4500);assert.equal(b.max_tokens,1000);assert.ok(page.startsWith(JSON.parse(b.messages[1].content).page));return Response.json({choices:[{finish_reason:'stop',message:{content:'{"businesses":[]}'}}]});}});
 assert.equal(calls,1);assert.equal(result.sourceTruncated,true);
 await assert.rejects(assessBusinessSource({markdown:'page',niche:'Cafe',location:'Town'},{env:{GROQ_API_KEY:'synthetic'},fetchImpl:async()=>{calls++;return new Response('',{status:413});}}),/413/);assert.equal(calls,2);
});
