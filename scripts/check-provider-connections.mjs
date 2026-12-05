// Explicit operator command only. Not an npm build hook and never run by CI.
// Costs at most one Tavily basic search and one Firecrawl page extraction.
// No messages, AI inference or Inngest events are sent. No response data is logged.
import {searchTavily,extractPublicPage} from '../server/integrations.js';
async function check(provider,key,fn){
 if(!process.env[key]?.trim()){console.log('SOKAN_CONNECTION_CHECK',JSON.stringify({provider,status:'missing_configuration'}));return;}
 try{await fn();console.log('SOKAN_CONNECTION_CHECK',JSON.stringify({provider,status:'accepted'}));}
 catch(e){console.log('SOKAN_CONNECTION_CHECK',JSON.stringify({provider,status:'failed',httpStatus:Number.isInteger(e.status)?e.status:null}));}
}
async function metadata(url,key){
 const r=await fetch(url,{headers:{Authorization:`Bearer ${process.env[key]}`,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Object.assign(Error('Provider rejected connection'),{status:r.status});
 const data=await r.json();if(!data||typeof data!=='object')throw Error('Invalid metadata');
 // Deliberately discard owner details, mailbox grants, models and credit balances.
}
await check('Tavily','TAVILY_API_KEY',()=>searchTavily({query:'Tavily search API documentation'}));
await check('Firecrawl','FIRECRAWL_API_KEY',()=>extractPublicPage({url:'https://example.com',permissionConfirmed:true}));
await check('Emailable','EMAILABLE_API_KEY',()=>metadata('https://api.emailable.com/v1/account','EMAILABLE_API_KEY'));
await check('Groq','GROQ_API_KEY',()=>metadata('https://api.groq.com/openai/v1/models','GROQ_API_KEY'));
await check('Mistral','MISTRAL_API_KEY',()=>metadata('https://api.mistral.ai/v1/models','MISTRAL_API_KEY'));
await check('Nylas US API','NYLAS_API_KEY',()=>metadata('https://api.us.nylas.com/v3/grants?limit=1','NYLAS_API_KEY'));
console.log('SOKAN_CONNECTION_CHECK',JSON.stringify({provider:'Inngest',status:'not_tested_register_signed_endpoint_in_provider_dashboard'}));
