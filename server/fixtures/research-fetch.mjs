// Loaded exclusively by the research API integration-test child process with node --import.
// There is no application environment flag or HTTP route that enables this fixture.
const original=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(String(url).startsWith('https://api.hunter.io/v2/email-verifier?'))return new Response(JSON.stringify({data:{status:'valid'}}),{status:200,headers:{'content-type':'application/json'}});
 if(url!=='https://places.googleapis.com/v1/places:searchText')return original(url,options);
 const {textQuery}=JSON.parse(options.body);
 return new Response(JSON.stringify({places:[{id:'synthetic-'+textQuery.replace(/\W/g,''),displayName:{text:'Synthetic Active Florist'},formattedAddress:'Synthetic business address',businessStatus:'OPERATIONAL',rating:4.8,userRatingCount:100,internationalPhoneNumber:'+1 555 010 9876',googleMapsUri:'https://maps.google.com/?cid=synthetic',reviews:[{publishTime:new Date(Date.now()-86400000).toISOString()}]}]}),{status:200,headers:{'content-type':'application/json'}});
};
