// Explicit one-deployment opt-in only; normal builds never consume provider credits.
if(process.env.SOKAN_PROVIDER_SMOKE==='true')await import('./check-provider-connections.mjs');
if(['queue','status','diagnose','rerun'].includes(process.env.SOKAN_PILOT_ACTION))await import('./check-owner-pilot.mjs');
if(process.env.SOKAN_MAILBOX_TEST==='true')await import('./send-owner-mailbox-test.mjs');
if(process.env.SOKAN_MAILBOX_REPLY_CHECK==='true')await import('./check-owner-mailbox-reply.mjs');
if(process.env.SOKAN_SOURCE_ASSESS_PILOT==='true')await import('./assess-owner-pilot-source.mjs');
if(process.env.SOKAN_SOURCE_PROVIDER_DIAGNOSTIC==='true')await import('./diagnose-source-providers.mjs');
if(['true','models-v2'].includes(process.env.SOKAN_GROQ_MODEL_CHECK))await import('./check-groq-model.mjs');
