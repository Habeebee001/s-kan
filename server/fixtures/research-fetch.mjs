// Loaded exclusively by the research API integration-test child process with node --import.
// There is no application environment flag or HTTP route that enables this fixture.
const original=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(String(url)==='https://api.firecrawl.dev/v2/scrape')return Response.json({success:true,data:{markdown:'Rose Cafe in Teignbridge. Public contact hello@rose.co.uk. Visit https://rose.co.uk.'}});
 if(String(url)==='https://api.groq.com/openai/v1/chat/completions')return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({businesses:[{name:{value:'Rose Cafe',quote:'Rose Cafe in Teignbridge.'},location:{value:'Teignbridge',quote:'Rose Cafe in Teignbridge.'},email:{value:'hello@rose.co.uk',quote:'Public contact hello@rose.co.uk.'},website:{value:'https://rose.co.uk',quote:'Visit https://rose.co.uk.'}}]})}}]});
 if(String(url)==='https://api.tavily.com/search')return new Response(JSON.stringify({results:[{title:'Synthetic website evidence',url:'https://business.com'}]}),{status:200,headers:{'content-type':'application/json'}});
 if(String(url).startsWith('https://api.emailable.com/v1/verify?'))return new Response(JSON.stringify({state:'deliverable',accept_all:false,disposable:false,mailbox_full:false,no_reply:false}),{status:200,headers:{'content-type':'application/json'}});
 if(String(url).startsWith('https://api.hunter.io/v2/email-verifier?'))return new Response(JSON.stringify({data:{status:'valid'}}),{status:200,headers:{'content-type':'application/json'}});
 if(String(url)==='https://overpass-api.de/api/interpreter'){
  const query=new URLSearchParams(options.body).get('data');
  const id=query.includes('25.2048')?1001:query.includes('43.6532')?1002:1003;
  return new Response(JSON.stringify({elements:[{type:'node',id,tags:{name:'Synthetic Active Florist',shop:'florist',phone:'+1 555 010 9876','addr:street':'Synthetic business address'}}]}),{status:200,headers:{'content-type':'application/json'}});
 }
 return original(url,options);
};
