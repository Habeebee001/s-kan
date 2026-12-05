import { createAccount } from './auth.js';
import { db } from './store.js';
// Operator-only command. No HTTP route can grant or select this role.
try {
 if(await db.prepare("SELECT id FROM users WHERE role='superadmin'").get())throw Error('A superadmin already exists. Provisioning refused.');
 const {SOKAN_ADMIN_EMAIL:email,SOKAN_ADMIN_NAME:name,SOKAN_ADMIN_PASSWORD:password}=process.env;
 if(!email||!name||!password)throw Error('Set SOKAN_ADMIN_EMAIL, SOKAN_ADMIN_NAME, and SOKAN_ADMIN_PASSWORD through your secure shell or secret manager.');
 await createAccount({email,name,password,role:'superadmin'});
 console.log('Superadmin provisioned. Sign in through the application. No password was logged.');
} catch(e){console.error(e.message);process.exitCode=1;} finally {await db.close();}
