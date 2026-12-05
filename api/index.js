// Vercel entry: never fall back to ephemeral /tmp SQLite for real accounts.
let application;
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method==='GET'&&new URL(req.url,'https://sokan.invalid').pathname==='/api/deployment'){
  return res.status(200).json({service:'sokan',deployed:true,databaseConfigured:Boolean(process.env.DATABASE_URL||process.env.POSTGRES_URL),liveDiscovery:false,liveSending:false});
 }
 if(!process.env.DATABASE_URL&&!process.env.POSTGRES_URL){
  return res.status(503).json({code:'DATABASE_NOT_CONFIGURED',error:'Sōkan is deployed. Connect a PostgreSQL database to this Vercel project and redeploy to enable accounts and saved workspaces.'});
 }
 try{
  application ||= import('../server/app.js').then(module=>module.app);
  const app=await application;return app(req,res);
 }catch(error){
  console.error('Sōkan initialization failed:',error.code||'DATABASE_UNAVAILABLE');
  return res.status(503).json({code:'DATABASE_UNAVAILABLE',error:'The workspace database is temporarily unavailable. Check the database connection and retry.'});
 }
}
