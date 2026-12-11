// Explicit, durable, one-time diagnostics. No prospect sources, inboxes or CRM writes.
import {createHash} from 'node:crypto';
import {db,transaction} from '../server/store.js';
import {extractPublicPage,assessBusinessSource} from '../server/integrations.js';
import {validateSourceAssessment} from '../server/source-assessment.js';
import {consumeBudget} from '../server/provider-routes.js';
if(process.env.SOKAN_SOURCE_PROVIDER_DIAGNOSTIC!=='true'||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.OUTREACH_SENDING_ENABLED==='true')throw Error('Explicit sending-disabled owner diagnostic required.');
const owner=await db.prepare('SELECT workspace_id FROM users WHERE email=?').get(process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase());
if(!owner)throw Error('Owner required.');
const tests=[
 {name:'firecrawl-neutral-extraction',run:async()=>{const page=await extractPublicPage({url:'https://example.com',permissionConfirmed:true});return {usablePage:Boolean(page.markdown.trim())};}},
 {name:'groq-synthetic-assessment',run:async()=>{const page='Synthetic Test Cafe is a fictional restaurant in Synthetic Town. It is not a real prospect.';const result=await assessBusinessSource({markdown:page,niche:'Restaurant',location:'Synthetic Town'});return {validResponse:true,acceptedProposals:validateSourceAssessment(result,page).length};}}
];
for(const diagnostic of tests){
 const id='source-diagnostic-'+createHash('sha256').update(`${owner.workspace_id}:${diagnostic.name}:v1`).digest('hex').slice(0,32);
 let previous;
 await transaction(async()=>{
  previous=await db.prepare('SELECT status,result FROM provider_jobs WHERE id=?').get(id);if(previous)return;
  await consumeBudget(diagnostic.name==='firecrawl-neutral-extraction'?'extraction':'ai-assessment',owner.workspace_id);
  await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(id,owner.workspace_id,'source-provider-diagnostic','{}','Attempting',new Date().toISOString(),Date.now(),null);
 });
 if(previous){console.log('Source provider diagnostic:',JSON.stringify({provider:diagnostic.name,status:previous.status,alreadyAttempted:true,result:JSON.parse(previous.result||'null')}));continue;}
 let result,status;
 try{result=await diagnostic.run();status='Completed';}
 catch(error){status='Failed';result={upstreamStatus:Number.isInteger(error.upstreamStatus)?error.upstreamStatus:null,detail:error.status?error.message:'Provider unavailable or invalid response.'};}
 await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run(status,JSON.stringify(result),id);
 console.log('Source provider diagnostic:',JSON.stringify({provider:diagnostic.name,status,...result}));
}
