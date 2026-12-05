import {AsyncLocalStorage} from 'node:async_hooks';
import {setTimeout as delay} from 'node:timers/promises';

// Use the HTTP client in serverless functions; credentials never reach the frontend.
export async function createTursoDatabase({url,authToken,client,transactionClientFactory}={}){
 if(!client){const {createClient}=await import('@libsql/client/http');client=createClient({url,authToken,intMode:'number'});}
 const scope=new AsyncLocalStorage();
 const retryable=e=>/^SQLITE_(BUSY|LOCKED)(_|$)/.test(e.code||'');
 async function retryBeforeWork(fn){
  for(let attempt=0;;attempt++){
   try{return await fn();}catch(e){if(!retryable(e)||attempt>=4)throw e;await delay(30*2**attempt+Math.floor(Math.random()*20));}
  }
 }
 const execute=async(sql,args=[],kind='run')=>{
  const connection=scope.getStore()||client;
  const result=await connection.execute({sql,args});
  return kind==='get'?result.rows[0]:kind==='all'?result.rows:result;
 };
 return {
  kind:'turso',
  prepare:sql=>({get:(...args)=>execute(sql,args,'get'),all:(...args)=>execute(sql,args,'all'),run:(...args)=>execute(sql,args)}),
  exec:sql=>(scope.getStore()||client).executeMultiple(sql),
  initialize:async schema=>{
   // Static application DDL only. A write batch is atomic across all schema statements.
   const statements=schema.split(';').map(s=>s.trim()).filter(Boolean);
   await retryBeforeWork(()=>client.batch(statements,'write'));
  },
  transaction:async fn=>{
   if(scope.getStore())throw Error('Nested transactions are not supported');
   const acquired=await retryBeforeWork(async()=>{
    // Local libSQL test clients can supply a dedicated connection, like a remote HTTP stream.
    const owner=transactionClientFactory?transactionClientFactory():client;
    let pending;
    try{
     pending=await owner.transaction('write');
     // Forces BEGIN IMMEDIATE to complete before any application read. HTTP transactions are lazy.
     await pending.execute('SELECT 1 AS started');return {tx:pending,owner};
    }catch(e){try{await pending?.rollback();}catch{}finally{pending?.close();if(owner!==client)owner.close();}throw e;}
   });
   const {tx,owner}=acquired;
   try{
    const result=await scope.run(tx,fn);
    await tx.commit();return result;
   }catch(e){try{await tx.rollback();}catch{}throw e;}
   finally{tx.close();if(owner!==client)owner.close();}
   // Never retry the callback or commit: a lost network acknowledgment must not duplicate an action.
  },
  close:async()=>client.close()
 };
}
