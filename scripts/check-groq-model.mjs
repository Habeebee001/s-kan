// Explicit one-time owner operation: one metadata GET, at most one synthetic inference.
import {createHash} from 'node:crypto';
import {db,transaction} from '../server/store.js';
import {assessBusinessSource} from '../server/integrations.js';
import {validateSourceAssessment} from '../server/source-assessment.js';
import {consumeBudget} from '../server/provider-routes.js';
if(!['true','models-v2'].includes(process.env.SOKAN_GROQ_MODEL_CHECK)||process.env.SOKAN_MULTI_USER_ENABLED==='true'||process.env.OUTREACH_SENDING_ENABLED==='true')throw Error('Explicit sending-disabled owner model check required.');
const owner=await db.prepare('SELECT workspace_id FROM users WHERE email=?').get(process.env.SOKAN_OWNER_EMAIL?.trim().toLowerCase());
if(!owner||!process.env.GROQ_API_KEY?.trim())throw Error('Owner and Groq configuration required.');
const id='groq-model-check-'+createHash('sha256').update(`${owner.workspace_id}:v2`).digest('hex').slice(0,32);
let previous;
await transaction(async()=>{previous=await db.prepare('SELECT status,result FROM provider_jobs WHERE id=?').get(id);if(previous)return;await consumeBudget('ai-assessment',owner.workspace_id);await db.prepare('INSERT INTO provider_jobs VALUES (?,?,?,?,?,?,?,?)').run(id,owner.workspace_id,'groq-model-check','{}','Attempting',new Date().toISOString(),Date.now(),null);});
if(previous){console.log('Groq model check:',JSON.stringify({status:previous.status,alreadyAttempted:true,result:JSON.parse(previous.result||'null')}));}
else{
 let result={},status='Failed';
 try{
  const response=await fetch('https://api.groq.com/openai/v1/models',{headers:{Authorization:`Bearer ${process.env.GROQ_API_KEY.trim()}`},redirect:'error',signal:AbortSignal.timeout(12000)});
  result.metadataStatus=response.status;
  if(!response.ok)throw Error('Model metadata request rejected.');
  const data=await response.json();if(!Array.isArray(data.data))throw Error('Invalid model metadata.');
  const configured=(process.env.GROQ_MODEL||'llama-3.3-70b-versatile').trim();
  const available=data.data.filter(m=>m.active!==false).map(m=>m.id);
  result.configuredAvailable=available.includes(configured);
  result.availableModels=available.filter(id=>typeof id==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/.test(id)).slice(0,60);
  // Explicit text-model allowlist, not an arbitrary audio/vision model.
  const selected=result.configuredAvailable?configured:['llama-3.3-70b-versatile','llama-3.1-8b-instant','qwen/qwen3-32b'].find(id=>available.includes(id))||null;
  result.selectedModel=selected;
  if(!selected){result.failureReason='No supported text model is available.';throw Error('No supported model.');}
  const page='Synthetic Test Cafe is a fictional restaurant in Synthetic Town. Not a real prospect.';
  const assessment=await assessBusinessSource({markdown:page,niche:'Restaurant',location:'Synthetic Town'},{env:{...process.env,GROQ_MODEL:selected}});
  result.validResponse=true;result.acceptedProposals=validateSourceAssessment(assessment,page).length;status='Completed';
 }catch(error){result.upstreamStatus=Number.isInteger(error.upstreamStatus)?error.upstreamStatus:null;result.detail=error.status?error.message:'Model metadata unavailable or invalid. No automatic retry.';}
 await db.prepare('UPDATE provider_jobs SET status=?,result=? WHERE id=?').run(status,JSON.stringify(result),id);
 console.log('Groq model check:',JSON.stringify({status,...result}));
}
