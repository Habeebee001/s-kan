import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, chmodSync, existsSync } from 'node:fs';

// Both backends expose the same asynchronous interface. Never interpolate user values into SQL.
export async function createDatabase({ url, directory='data', postgresClient }={}) {
 const scope=new AsyncLocalStorage();
 let tail=Promise.resolve();
 const exclusive=fn=>{const result=tail.then(fn);tail=result.catch(()=>{});return result;};
 const postgres=Boolean(url||postgresClient);
 let local,pool;
 if(postgresClient)pool=postgresClient;
 else if(url){const {Pool}=await import('pg');pool=new Pool({connectionString:url,max:3,connectionTimeoutMillis:10000,idleTimeoutMillis:20000});pool.on('error',()=>console.error('Database pool connection error'));}
 else {
  const {DatabaseSync}=await import('node:sqlite');
  mkdirSync(directory,{recursive:true,mode:0o700});
  local=new DatabaseSync(`${directory}/sokan.sqlite`);
  for(const suffix of ['', '-wal','-shm']){const path=`${directory}/sokan.sqlite${suffix}`;if(existsSync(path))chmodSync(path,0o600);}
  local.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 }
 const sqlForPostgres=sql=>sql.replace(/\?/g,()=>`$${++sqlForPostgres.index}`);
 const convert=sql=>{sqlForPostgres.index=0;return sqlForPostgres(sql);};
 const execute=async(sql,params=[],kind='run')=>{
  const run=async connection=>{
   if(postgres){if(kind==='exec'&&postgresClient)return connection.exec(sql);const result=await connection.query(convert(sql),params);return kind==='get'?result.rows[0]:kind==='all'?result.rows:result;}
   if(kind==='exec')return connection.exec(sql);
   return connection.prepare(sql)[kind](...params);
  };
  const current=scope.getStore();
  if(current)return run(current);
  if(postgres&&!postgresClient)return run(pool);
  return exclusive(()=>run(local||pool));
 };
 const db={kind:postgres?'postgres':'sqlite',prepare:sql=>({get:(...p)=>execute(sql,p,'get'),all:(...p)=>execute(sql,p,'all'),run:(...p)=>execute(sql,p,'run')}),exec:sql=>execute(sql,[], 'exec'),close:async()=>{await tail;if(postgres)await (pool.end?pool.end():pool.close());else local.close();}};
 db.initialize=async schema=>{
  if(!postgres||postgresClient)return db.exec(schema);
  const client=await pool.connect();
  try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(752410)');await client.query(schema);await client.query('COMMIT');}
  catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 };
 db.transaction=async fn=>{
  if(scope.getStore())throw Error('Nested transactions are not supported');
  const work=async connection=>scope.run(connection,async()=>{
   await execute(postgres?'BEGIN':'BEGIN IMMEDIATE');
   try {
    // One cross-instance pilot write lock prevents JSON workspace lost updates and claim races.
    // Replace with ordered per-entity locks when moving to a normalized, higher-throughput schema.
    if(postgres)await execute('SELECT id FROM sokan_write_lock WHERE id=1 FOR UPDATE',[],'all');
    const result=await fn();await execute('COMMIT');return result;
   } catch(e){await execute('ROLLBACK');throw e;}
  });
  if(!postgres||postgresClient)return exclusive(()=>work(local||pool));
  const client=await pool.connect();try{return await work(client);}finally{client.release();}
 };
 return db;
}
