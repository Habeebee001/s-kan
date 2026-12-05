import {databaseConfiguration} from '../server/database-config.js';
// Vercel entry: never fall back to ephemeral /tmp SQLite for real accounts.
let application;
export default async function handler(req,res){
 const config=databaseConfiguration();
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method==='GET'&&new URL(req.url,'https://sokan.invalid').pathname==='/api/deployment'){
  return res.status(200).json({service:'sokan',deployed:true,databaseConfigured:config.configured,databaseProvider:config.provider,configurationIssue:config.configured?null:config.code,liveDiscovery:process.env.OPEN_DISCOVERY_ENABLED!=='false',liveSending:false});
 }
 if(!config.configured){
  return res.status(503).json({code:config.code,error:config.message});
 }
 try{
  application ||= import('../server/app.js').then(module=>module.app);
  const app=await application;return app(req,res);
 }catch(error){
  console.error('Sōkan initialization failed:',error.code||'DATABASE_UNAVAILABLE');
  return res.status(503).json({code:'DATABASE_UNAVAILABLE',error:'The workspace database is temporarily unavailable. Check the database connection and retry.'});
 }
}
