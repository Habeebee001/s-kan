// Explicit one-deployment opt-in only; normal builds never consume provider credits.
if(process.env.SOKAN_PROVIDER_SMOKE==='true')await import('./check-provider-connections.mjs');
if(['queue','status','diagnose','rerun'].includes(process.env.SOKAN_PILOT_ACTION))await import('./check-owner-pilot.mjs');
if(process.env.SOKAN_MAILBOX_TEST==='true')await import('./send-owner-mailbox-test.mjs');
if(process.env.SOKAN_MAILBOX_REPLY_CHECK==='true')await import('./check-owner-mailbox-reply.mjs');
if(process.env.SOKAN_SOURCE_ASSESS_PILOT==='true')await import('./assess-owner-pilot-source.mjs');
if(process.env.SOKAN_SOURCE_PROVIDER_DIAGNOSTIC==='true')await import('./diagnose-source-providers.mjs');
if(['corrected-model'].includes(process.env.SOKAN_GROQ_MODEL_CHECK))await import('./check-groq-model.mjs');
if(process.env.SOKAN_SOURCE_ASSESS_REMAINING==='true')await import('./assess-remaining-pilot-sources.mjs');
if(process.env.SOKAN_RELEASE_RESEARCH_PILOT==='true')await import('./run-release-research-pilot.mjs');
if(process.env.SOKAN_RELEASE_FINAL_SOURCE==='true')await import('./assess-release-final-source.mjs');

if(process.env.SOKAN_LOCAL_DISCOVERY_SAMPLE==='true')await import('./run-local-discovery-sample.mjs');
