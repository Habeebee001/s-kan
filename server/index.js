import {app} from './app.js';
if(process.env.NODE_ENV==='production'){
 const {default:express}=await import('express');
 app.use(express.static('dist'));app.get('*',(_,res)=>res.sendFile('index.html',{root:'dist'}));
}else{
 const {createServer}=await import('vite');
 const vite=await createServer({server:{middlewareMode:true,allowedHosts:true},appType:'spa'});app.use(vite.middlewares);
}
const port=Number(process.env.PORT||3000);app.listen(port,'0.0.0.0',()=>console.log(`Sōkan running on port ${port}`));
